import type {DurableObjectState} from 'cloudflare:workers';
import type {CollabCommit} from '../../src/modules/collab-protocol';
import type {RoomRecord, RoomStore} from './room';

const TEXT_PART = 500 * 1000;
const ASSET_PART = 1536 * 1024;
const MAX_ROOM_ASSET_BYTES = 400 * 1024 * 1024;
const TIDY_ASSET_BYTES = 250 * 1024 * 1024;
const KEEP_NEW_ASSETS_MS = 5 * 60 * 1000;
const TABLES = ['texts', 'commits', 'stored_files', 'asset_parts'];

type Storage = DurableObjectState['storage'];

const textParts = (text: string): string[] => {
    const parts: string[] = [];
    for (let start = 0; start < text.length;) {
        let end = Math.min(text.length, start + TEXT_PART);
        const last = text.charCodeAt(end - 1);
        if (end < text.length && last >= 0xd800 && last <= 0xdbff) end--;
        parts.push(text.slice(start, end));
        start = end;
    }
    return parts;
};

interface Digest extends WritableStream<Uint8Array> {
    readonly digest: Promise<ArrayBuffer>;
}

declare const crypto: Crypto & {DigestStream: new (algorithm: 'MD5') => Digest};

export type StoreResult = 'exists' | 'stored' | 'too-large';

export class SqlStore implements RoomStore {
    private arriving = 0;
    private cleared = 0;

    constructor (private readonly storage: Storage, private readonly assetsInUse: () => Set<string>) {
        const {sql} = storage;
        sql.exec('CREATE TABLE IF NOT EXISTS texts (name TEXT, part INTEGER, body TEXT, PRIMARY KEY (name, part))');
        sql.exec('CREATE TABLE IF NOT EXISTS commits (seq INTEGER, part INTEGER, body TEXT, PRIMARY KEY (seq, part))');
        sql.exec('CREATE TABLE IF NOT EXISTS stored_files ' +
            '(id TEXT PRIMARY KEY, size INTEGER, upload TEXT, verified INTEGER, stored INTEGER)');
        sql.exec('CREATE TABLE IF NOT EXISTS asset_parts ' +
            '(id TEXT, upload TEXT, part INTEGER, body BLOB, PRIMARY KEY (id, upload, part))');
    }

    read (): ReturnType<RoomStore['read']> {
        const room = this.readText('room');
        const snapshot = this.readText('snapshot');
        const seq = this.readText('seq');
        if (room === null || snapshot === null || seq === null) return null;
        const bodies = new Map<number, string>();
        const rows = this.storage.sql.exec<{seq: number; body: string}>(
            'SELECT seq, body FROM commits ORDER BY seq, part');
        for (const row of rows) bodies.set(row.seq, (bodies.get(row.seq) ?? '') + row.body);
        return {
            room: JSON.parse(room) as RoomRecord,
            seq: Number(seq),
            snapshot,
            commits: Array.from(bodies.values(), body => JSON.parse(body) as CollabCommit)
        };
    }

    writeRoom (room: RoomRecord): void {
        this.writeText('room', JSON.stringify(room));
    }

    writeSnapshot (seq: number, snapshot: string): void {
        this.storage.transactionSync(() => {
            this.writeText('snapshot', snapshot);
            this.writeText('seq', String(seq));
            this.storage.sql.exec('DELETE FROM commits');
        });
    }

    appendCommit (commit: CollabCommit): void {
        const body = JSON.stringify(commit);
        this.storage.transactionSync(() => {
            textParts(body).forEach((text, part) => {
                this.storage.sql.exec('INSERT OR REPLACE INTO commits VALUES (?, ?, ?)', commit.seq, part, text);
            });
        });
    }

    clear (): void {
        this.cleared++;
        this.storage.transactionSync(() => {
            for (const table of TABLES) this.storage.sql.exec(`DELETE FROM ${table}`);
        });
    }

    async storeAsset (id: string, body: ReadableStream<Uint8Array>, limit: number): Promise<StoreResult> {
        if (this.asset(id)?.verified) {
            await body.cancel();
            return 'exists';
        }
        this.dropUnused();
        const upload = crypto.randomUUID();
        const {cleared} = this;
        const digest = new crypto.DigestStream('MD5');
        const hasher = digest.getWriter();
        const reader = body.getReader();
        let size = 0;
        let part = 0;
        let filled = 0;
        let kept = false;
        let buffer = new Uint8Array(ASSET_PART);
        const flush = (): void => {
            this.storage.sql.exec('INSERT INTO asset_parts VALUES (?, ?, ?, ?)', id, upload, part++,
                buffer.slice(0, filled).buffer);
            buffer = new Uint8Array(ASSET_PART);
            filled = 0;
        };
        try {
            for (let next = await reader.read(); !next.done; next = await reader.read()) {
                size += next.value.byteLength;
                this.arriving += next.value.byteLength;
                if (size > limit || this.assetBytes() + this.arriving > MAX_ROOM_ASSET_BYTES) {
                    await reader.cancel();
                    return 'too-large';
                }
                await hasher.write(next.value);
                for (let offset = 0; offset < next.value.byteLength;) {
                    const chunk = next.value.subarray(offset, offset + ASSET_PART - filled);
                    buffer.set(chunk, filled);
                    filled += chunk.byteLength;
                    offset += chunk.byteLength;
                    if (filled === ASSET_PART) flush();
                }
            }
            if (filled) flush();
            await hasher.close();
            const md5 = Array.from(new Uint8Array(await digest.digest), byte => byte.toString(16).padStart(2, '0'))
                .join('');
            const verified = id.toLowerCase().startsWith(`${md5}.`);
            const existing = this.asset(id);
            if (this.cleared !== cleared || (existing && (existing.verified || !verified))) return 'exists';
            kept = true;
            this.storage.transactionSync(() => {
                this.storage.sql.exec('DELETE FROM asset_parts WHERE id = ? AND upload = ?', id,
                    existing?.upload ?? '');
                this.storage.sql.exec('INSERT OR REPLACE INTO stored_files VALUES (?, ?, ?, ?, ?)', id, size, upload,
                    verified ? 1 : 0, Date.now());
            });
            return 'stored';
        } finally {
            this.arriving -= size;
            if (!kept) this.storage.sql.exec('DELETE FROM asset_parts WHERE id = ? AND upload = ?', id, upload);
        }
    }

    readAsset (id: string): {size: number; body: ReadableStream<Uint8Array>} | null {
        const asset = this.asset(id);
        if (!asset) return null;
        const {size, upload} = asset;
        const {sql} = this.storage;
        let part = 0;
        return {
            size,
            body: new ReadableStream<Uint8Array>({
                pull (controller) {
                    const [row] = sql.exec<{body: ArrayBuffer}>(
                        'SELECT body FROM asset_parts WHERE id = ? AND upload = ? AND part = ?', id, upload,
                        part++).toArray();
                    if (row) controller.enqueue(new Uint8Array(row.body));
                    else controller.close();
                }
            })
        };
    }

    private asset (id: string): {size: number; upload: string; verified: number} | null {
        const [row] = this.storage.sql.exec<{size: number; upload: string; verified: number}>(
            'SELECT size, upload, verified FROM stored_files WHERE id = ?', id).toArray();
        return row ?? null;
    }

    get isReceiving (): boolean {
        return this.arriving > 0;
    }

    private dropUnused (): void {
        let used = this.assetBytes();
        if (used < TIDY_ASSET_BYTES) return;
        const inUse = this.assetsInUse();
        const old = this.storage.sql.exec<{id: string; size: number}>(
            'SELECT id, size FROM stored_files WHERE stored < ? ORDER BY stored',
            Date.now() - KEEP_NEW_ASSETS_MS).toArray();
        this.storage.transactionSync(() => {
            for (const {id, size} of old) {
                if (used < TIDY_ASSET_BYTES) return;
                if (inUse.has(id)) continue;
                this.storage.sql.exec('DELETE FROM stored_files WHERE id = ?', id);
                this.storage.sql.exec('DELETE FROM asset_parts WHERE id = ?', id);
                used -= size;
            }
        });
    }

    private assetBytes (): number {
        const [used] = this.storage.sql.exec<{total: number | null}>(
            'SELECT SUM(size) AS total FROM stored_files').toArray();
        return used?.total ?? 0;
    }

    private readText (name: string): string | null {
        const rows = this.storage.sql.exec<{body: string}>(
            'SELECT body FROM texts WHERE name = ? ORDER BY part', name).toArray();
        return rows.length ? rows.map(({body}) => body).join('') : null;
    }

    private writeText (name: string, text: string): void {
        this.storage.transactionSync(() => {
            this.storage.sql.exec('DELETE FROM texts WHERE name = ?', name);
            textParts(text).forEach((body, part) => {
                this.storage.sql.exec('INSERT INTO texts VALUES (?, ?, ?)', name, part, body);
            });
        });
    }
}
