import type {DurableObjectState} from 'cloudflare:workers';
import type {CollabCommit} from '../../src/modules/collab-protocol';
import type {RoomRecord, RoomStore} from './room';

const TEXT_PART = 500 * 1000;
const ASSET_PART = 1536 * 1024;
const MAX_ROOM_ASSET_BYTES = 400 * 1024 * 1024;
const TABLES = ['texts', 'commits', 'assets', 'asset_parts'];

type Storage = DurableObjectState['storage'];

export type StoreResult = 'exists' | 'stored' | 'too-large';

export class SqlStore implements RoomStore {
    constructor (private readonly storage: Storage) {
        const {sql} = storage;
        sql.exec('CREATE TABLE IF NOT EXISTS texts (name TEXT, part INTEGER, body TEXT, PRIMARY KEY (name, part))');
        sql.exec('CREATE TABLE IF NOT EXISTS commits (seq INTEGER, part INTEGER, body TEXT, PRIMARY KEY (seq, part))');
        sql.exec('CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, size INTEGER)');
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
            for (let part = 0; part * TEXT_PART < body.length; part++) {
                this.storage.sql.exec('INSERT OR REPLACE INTO commits VALUES (?, ?, ?)', commit.seq, part,
                    body.slice(part * TEXT_PART, (part + 1) * TEXT_PART));
            }
        });
    }

    clear (): void {
        this.storage.transactionSync(() => {
            for (const table of TABLES) this.storage.sql.exec(`DELETE FROM ${table}`);
        });
    }

    hasAsset (id: string): boolean {
        return this.assetSize(id) !== null;
    }

    async storeAsset (id: string, body: ReadableStream<Uint8Array>, limit: number): Promise<StoreResult> {
        if (this.hasAsset(id)) {
            await body.cancel();
            return 'exists';
        }
        const upload = crypto.randomUUID();
        const [used] = this.storage.sql.exec<{total: number | null}>('SELECT SUM(size) AS total FROM assets').toArray();
        const allowed = Math.min(limit, MAX_ROOM_ASSET_BYTES - (used?.total ?? 0));
        let size = 0;
        let part = 0;
        let filled = 0;
        let buffer = new Uint8Array(ASSET_PART);
        const flush = (): void => {
            this.storage.sql.exec('INSERT INTO asset_parts VALUES (?, ?, ?, ?)', id, upload, part++,
                buffer.slice(0, filled).buffer);
            buffer = new Uint8Array(ASSET_PART);
            filled = 0;
        };
        const discard = (): void => {
            this.storage.sql.exec('DELETE FROM asset_parts WHERE id = ? AND upload = ?', id, upload);
        };
        const reader = body.getReader();
        try {
            for (let next = await reader.read(); !next.done; next = await reader.read()) {
                size += next.value.byteLength;
                if (size > allowed) {
                    await reader.cancel();
                    discard();
                    return 'too-large';
                }
                for (let offset = 0; offset < next.value.byteLength;) {
                    const chunk = next.value.subarray(offset, offset + ASSET_PART - filled);
                    buffer.set(chunk, filled);
                    filled += chunk.byteLength;
                    offset += chunk.byteLength;
                    if (filled === ASSET_PART) flush();
                }
            }
        } catch (error) {
            discard();
            throw error;
        }
        if (filled) flush();
        if (this.hasAsset(id)) {
            discard();
            return 'exists';
        }
        this.storage.transactionSync(() => {
            this.storage.sql.exec('DELETE FROM asset_parts WHERE id = ? AND upload <> ?', id, upload);
            this.storage.sql.exec('INSERT INTO assets VALUES (?, ?)', id, size);
        });
        return 'stored';
    }

    readAsset (id: string): {size: number; body: ReadableStream<Uint8Array>} | null {
        const size = this.assetSize(id);
        if (size === null) return null;
        const {sql} = this.storage;
        let part = 0;
        return {
            size,
            body: new ReadableStream<Uint8Array>({
                pull (controller) {
                    const [row] = sql.exec<{body: ArrayBuffer}>(
                        'SELECT body FROM asset_parts WHERE id = ? AND part = ?', id, part++).toArray();
                    if (row) controller.enqueue(new Uint8Array(row.body));
                    else controller.close();
                }
            })
        };
    }

    private assetSize (id: string): number | null {
        const [row] = this.storage.sql.exec<{size: number}>('SELECT size FROM assets WHERE id = ?', id).toArray();
        return row ? row.size : null;
    }

    private readText (name: string): string | null {
        const rows = this.storage.sql.exec<{body: string}>(
            'SELECT body FROM texts WHERE name = ? ORDER BY part', name).toArray();
        return rows.length ? rows.map(({body}) => body).join('') : null;
    }

    private writeText (name: string, text: string): void {
        this.storage.transactionSync(() => {
            this.storage.sql.exec('DELETE FROM texts WHERE name = ?', name);
            for (let part = 0; part * TEXT_PART < text.length; part++) {
                this.storage.sql.exec('INSERT INTO texts VALUES (?, ?, ?)', name, part,
                    text.slice(part * TEXT_PART, (part + 1) * TEXT_PART));
            }
        });
    }
}
