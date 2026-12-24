const PARALLEL_UPLOADS = 4;
const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 15 * 1000;
const STALLED_MS = 3 * 60 * 1000;
const LAST_ATTEMPTS = 8;

export type AssetSource = (id: string) => Uint8Array | null;
export type AssetProgress = (loaded: number, total: number) => void;

export interface AssetOptions {
    url: string;
    authorization: () => string | null;
    local: AssetSource;
    onTooLarge: (id: string) => void;
}

export class AssetTransfer {
    private readonly cache = new Map<string, Uint8Array>();
    private readonly downloads = new Map<string, Promise<Uint8Array>>();
    private readonly uploads = new Map<string, Uint8Array>();
    private readonly uploaded = new Set<string>();
    private readonly wakeups = new Map<string, Set<() => void>>();
    private active = 0;
    private lastArrival = 0;
    private closed = false;
    private stopped = false;
    private credential: string | null = null;

    constructor (private readonly options: AssetOptions) {}

    read (id: string): Uint8Array | null {
        return this.cache.get(id) ?? this.options.local(id);
    }

    release (id: string): void {
        if (this.options.local(id)) this.cache.delete(id);
    }

    provide (id: string, bytes: Uint8Array): void {
        if (this.uploaded.has(id) || this.uploads.has(id)) return;
        this.uploads.set(id, bytes);
        this.pump();
    }

    announced (id: string): void {
        this.uploaded.add(id);
        this.lastArrival = Date.now();
        for (const wakeup of this.wakeups.get(id) ?? []) wakeup();
    }

    wanted (id: string): void {
        const bytes = this.read(id);
        if (!bytes) return;
        this.uploaded.delete(id);
        this.provide(id, bytes);
    }

    startOver (): void {
        this.uploaded.clear();
    }

    download (id: string): Promise<Uint8Array> {
        const local = this.read(id);
        if (local) return Promise.resolve(local);
        let download = this.downloads.get(id);
        if (!download) {
            download = this.fetchUntilFound(id).finally(() => {
                this.downloads.delete(id);
            });
            this.downloads.set(id, download);
        }
        return download;
    }

    async downloadAll (ids: string[], onProgress?: AssetProgress): Promise<Map<string, Uint8Array>> {
        let loaded = 0;
        this.lastArrival = Date.now();
        const all = Promise.all(Array.from(new Set(ids), async id => {
            const bytes = await this.download(id);
            loaded++;
            this.lastArrival = Date.now();
            onProgress?.(loaded, ids.length);
            return [id, bytes] as const;
        }));
        let check: ReturnType<typeof setInterval> | undefined;
        const stalled = new Promise<never>((_resolve, reject) => {
            check = setInterval(() => {
                if (Date.now() - this.lastArrival >= STALLED_MS) reject(new Error('The project stopped arriving.'));
            }, RETRY_BASE_MS);
        });
        try {
            return new Map(await Promise.race([all, stalled]));
        } finally {
            clearInterval(check);
        }
    }

    finishUploads (): void {
        this.credential = this.options.authorization();
        this.end();
    }

    close (): void {
        this.stopped = true;
        this.uploads.clear();
        this.end();
    }

    private end (): void {
        this.closed = true;
        for (const wakeups of this.wakeups.values()) for (const wakeup of wakeups) wakeup();
        this.cache.clear();
    }

    private pump (): void {
        while (!this.stopped && this.active < PARALLEL_UPLOADS) {
            const next = Array.from(this.uploads).find(([id]) => !this.uploading.has(id));
            if (!next) return;
            const [id, bytes] = next;
            this.active++;
            this.uploading.add(id);
            void this.uploadUntilStored(id, bytes).finally(() => {
                this.active--;
                this.uploading.delete(id);
                this.uploads.delete(id);
                this.pump();
            });
        }
    }

    private readonly uploading = new Set<string>();

    private async uploadUntilStored (id: string, bytes: Uint8Array): Promise<void> {
        for (let attempt = 0; !this.stopped; attempt++) {
            if (this.closed && attempt >= LAST_ATTEMPTS) return;
            const authorization = this.credential ?? this.options.authorization();
            if (authorization) {
                try {
                    const response = await fetch(`${this.options.url}/${id}`, {
                        method: 'PUT',
                        headers: {
                            'Authorization': `Bearer ${authorization}`,
                            'Content-Type': 'application/octet-stream'
                        },
                        body: bytes.slice()
                    });
                    if (response.ok) {
                        this.uploaded.add(id);
                        return;
                    }
                    if (response.status === 413) this.options.onTooLarge(id);
                    if (response.status === 413 || response.status === 403) return;
                    if (response.status === 401 && this.closed) return;
                } catch {
                    this.uploaded.delete(id);
                }
            }
            await this.pause(id, attempt);
        }
    }

    private async fetchUntilFound (id: string): Promise<Uint8Array> {
        for (let attempt = 0; !this.closed; attempt++) {
            const authorization = this.options.authorization();
            if (authorization) {
                try {
                    const response = await fetch(`${this.options.url}/${id}`, {
                        headers: {Authorization: `Bearer ${authorization}`}
                    });
                    if (response.ok) {
                        const bytes = await this.readBody(response);
                        if (bytes.byteLength === Number(response.headers.get('X-Asset-Size') ?? bytes.byteLength)) {
                            this.cache.set(id, bytes);
                            this.uploaded.add(id);
                            return bytes;
                        }
                    }
                    if (response.headers.get('X-Files-Arriving')) this.lastArrival = Date.now();
                } catch {
                    this.uploaded.delete(id);
                }
            }
            await this.pause(id, attempt);
            const local = this.read(id);
            if (local) return local;
        }
        throw new Error('The live session ended');
    }

    private async readBody (response: Response): Promise<Uint8Array> {
        const reader = response.body?.getReader();
        if (!reader) return new Uint8Array(await response.arrayBuffer());
        const parts: Uint8Array[] = [];
        let size = 0;
        for (let next = await reader.read(); !next.done; next = await reader.read()) {
            parts.push(next.value);
            size += next.value.byteLength;
            this.lastArrival = Date.now();
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const part of parts) {
            bytes.set(part, offset);
            offset += part.byteLength;
        }
        return bytes;
    }

    private pause (id: string, attempt: number): Promise<void> {
        return new Promise(resolve => {
            const wakeups = this.wakeups.get(id) ?? new Set();
            this.wakeups.set(id, wakeups);
            const done = (): void => {
                clearTimeout(timer);
                wakeups.delete(done);
                resolve();
            };
            const timer = setTimeout(done, Math.min(RETRY_MAX_MS, RETRY_BASE_MS * (1.6 ** attempt)));
            wakeups.add(done);
        });
    }
}
