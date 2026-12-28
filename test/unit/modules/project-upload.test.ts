import {afterEach, describe, expect, it, jest} from '@jest/globals';
import type {PlatformClient, RequestOptions, UploadProgress} from '../../../src/modules/platform-api';
import {uploadProjectForm} from '../../../src/modules/project-upload';

const chunkBytes = 8 * 1024 * 1024;
const archive = (size: number): Blob => new Blob([new Uint8Array(size)]);

type OnChunk = (path: string, progress?: UploadProgress, signal?: AbortSignal) => void | Promise<void>;

const transport = () => {
    const starts: unknown[] = [];
    const completed: string[] = [];
    const discarded: string[] = [];
    const chunks: {path: string; index: string; bytes: number}[] = [];
    const final = jest.fn<(form: FormData) => void>();
    const onChunk = jest.fn<OnChunk>();
    const onStart = jest.fn<() => void>();
    const parallelChunks = {current: false};
    const api: Pick<PlatformClient, 'request' | 'upload'> = {
        request: <T>(path: string, options?: RequestOptions) => {
            if (path.endsWith('/discard')) {
                discarded.push(path);
                return Promise.resolve({ok: true} as T);
            }
            if (path.endsWith('/complete')) {
                completed.push(path);
                return Promise.resolve({ok: true} as T);
            }
            starts.push(options?.body);
            onStart();
            return Promise.resolve({
                token: `token${starts.length.toString()}`, parallelChunks: parallelChunks.current
            } as T);
        },
        upload: async <T>(path: string, form: FormData, progress?: UploadProgress, signal?: AbortSignal) => {
            if (path.endsWith('/chunk')) {
                const data = form.get('chunk') as File;
                chunks.push({path, index: form.get('index') as string, bytes: data.size});
                await onChunk(path, progress, signal);
            } else {
                final(form);
            }
            progress?.(10, 10);
            return {ok: true} as T;
        }
    };
    return {api, starts, completed, discarded, chunks, final, onChunk, onStart, parallelChunks};
};

describe('uploadProjectForm', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    it('sends a small save in one request', async () => {
        const {api, starts, final} = transport();
        const form = new FormData();
        form.append('project', new Blob(['sb3']), 'project.sb3');
        await expect(uploadProjectForm(api, '123', form)).resolves.toEqual({ok: true});
        expect(starts).toEqual([]);
        expect(final).toHaveBeenCalledWith(form);
    });

    it('stages large saves and retries a chunk after a dropped response', async () => {
        jest.useFakeTimers();
        const {api, starts, completed, chunks, final, onChunk} = transport();
        onChunk.mockImplementationOnce(() => {
            throw Object.assign(new Error('Connection dropped'), {code: 'network'});
        });
        const form = new FormData();
        form.append('project', archive(50_000_000));
        form.append('workspace', archive(51_000_000));
        form.append('mergeTree', new Blob(['tree']));
        form.append('thumbnail', new Blob(['thumb']));
        form.append('expectedHead', 'previous-head');
        const progress = jest.fn<UploadProgress>();

        const saved = uploadProjectForm(api, '123', form, progress);
        await jest.advanceTimersByTimeAsync(500);
        await expect(saved).resolves.toEqual({ok: true});

        expect(starts).toEqual([
            {kind: 'project', size: 50_000_000, chunks: 6},
            {kind: 'workspace', size: 51_000_000, chunks: 7},
            {kind: 'mergeTree', size: 4, chunks: 1}
        ]);
        expect(chunks[0]).toEqual(chunks[1]);
        expect(chunks[2]?.index).toBe('1');
        expect(chunks.slice(1).reduce((total, chunk) => total + chunk.bytes, 0)).toBe(101_000_004);
        expect(chunks.every(chunk => chunk.bytes <= chunkBytes)).toBe(true);
        expect(completed).toEqual(['1', '2', '3'].map(i => `/projects/123/upload-parts/token${i}/complete`));
        expect(Array.from(final.mock.calls[0]?.[0].keys() ?? [])).toEqual([
            'thumbnail', 'expectedHead', 'projectToken', 'workspaceToken', 'mergeTreeToken'
        ]);
        expect(final.mock.calls[0]?.[0].get('projectToken')).toBe('token1');
        expect(final.mock.calls[0]?.[0].get('expectedHead')).toBe('previous-head');
        expect(progress.mock.calls.slice(0, -1).every(([loaded, total]) => loaded < total)).toBe(true);
        const last = progress.mock.calls.at(-1);
        expect(last?.[0]).toBe(last?.[1]);
    });

    it('renews already completed parts during a slow workspace upload', async () => {
        jest.useFakeTimers();
        const {api, completed, onChunk} = transport();
        let finishWorkspace: (() => void) | undefined;
        onChunk.mockImplementation(path => {
            if (!path.includes('/token2/')) return;
            return new Promise(resolve => {
                finishWorkspace = resolve;
            });
        });
        const form = new FormData();
        form.append('project', archive(90_000_000));
        form.append('workspace', new Blob(['workspace']));
        const saved = uploadProjectForm(api, '123', form);
        await jest.advanceTimersByTimeAsync(16 * 60 * 1000);
        expect(completed).toEqual(Array<string>(5).fill('/projects/123/upload-parts/token1/complete'));
        finishWorkspace?.();
        await expect(saved).resolves.toEqual({ok: true});
    });

    it('sends several chunks at a time when the server takes them in any order', async () => {
        const {api, chunks, completed, final, onChunk, parallelChunks} = transport();
        parallelChunks.current = true;
        const finish: (() => void)[] = [];
        onChunk.mockImplementation(() => new Promise(resolve => {
            finish.push(resolve);
        }));
        const form = new FormData();
        form.append('project', archive(chunkBytes * 5));
        form.append('workspace', archive(chunkBytes * 7));
        const progress = jest.fn<UploadProgress>();
        const saved = uploadProjectForm(api, '123', form, progress);
        let mostAtOnce = 0;
        for (let sent = 0; sent < 12; sent += finish.splice(0).length) {
            await new Promise(resolve => setTimeout(resolve, 0));
            mostAtOnce = Math.max(mostAtOnce, finish.length);
            expect(final).not.toHaveBeenCalled();
            finish.reverse().forEach(resolve => {
                resolve();
            });
        }
        await expect(saved).resolves.toEqual({ok: true});
        expect(mostAtOnce).toBe(4);
        expect(chunks.map(({path, index}) => `${path} ${index}`).sort()).toEqual([
            ...['0', '1', '2', '3', '4'].map(index => `/projects/123/upload-parts/token1/chunk ${index}`),
            ...['0', '1', '2', '3', '4', '5', '6'].map(index => `/projects/123/upload-parts/token2/chunk ${index}`)
        ]);
        expect(completed).toEqual(['1', '2'].map(i => `/projects/123/upload-parts/token${i}/complete`));
        const loaded = progress.mock.calls.map(([bytes]) => bytes);
        expect(loaded).toEqual([...loaded].sort((a, b) => a - b));
    });

    it('stops sending and gives the space back when a chunk is refused', async () => {
        const {api, chunks, discarded, final, onChunk, parallelChunks} = transport();
        parallelChunks.current = true;
        const refusal = Object.assign(new Error('Refused'), {status: 400});
        onChunk.mockImplementationOnce(() => Promise.reject(refusal));
        const form = new FormData();
        form.append('project', archive(chunkBytes * 12));
        await expect(uploadProjectForm(api, '123', form)).rejects.toBe(refusal);
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(chunks.length).toBeLessThan(12);
        expect(final).not.toHaveBeenCalled();
        expect(discarded).toEqual(['/projects/123/upload-parts/token1/discard']);
    });

    it('starts each archive only when its first chunk is ready to go', async () => {
        const {api, starts, chunks, onStart} = transport();
        const sentBefore: number[] = [];
        onStart.mockImplementation(() => {
            sentBefore.push(chunks.length);
        });
        const form = new FormData();
        form.append('project', archive(chunkBytes * 11));
        form.append('workspace', archive(chunkBytes * 2));
        await expect(uploadProjectForm(api, '123', form)).resolves.toEqual({ok: true});
        expect(starts).toHaveLength(2);
        expect(sentBefore).toEqual([0, 11]);
    });

    it('sends one chunk at a time on a slow connection', async () => {
        jest.useFakeTimers();
        const {api, chunks, onChunk, parallelChunks} = transport();
        parallelChunks.current = true;
        onChunk.mockImplementation(() => new Promise(resolve => {
            setTimeout(resolve, 30_000);
        }));
        const form = new FormData();
        form.append('project', archive(chunkBytes * 12));
        const saved = uploadProjectForm(api, '123', form);
        await jest.advanceTimersByTimeAsync(75_000);
        expect(chunks).toHaveLength(3);
        await jest.advanceTimersByTimeAsync(300_000);
        await expect(saved).resolves.toEqual({ok: true});
    });

    it('does not take a quick small archive for a fast connection', async () => {
        jest.useFakeTimers();
        const {api, chunks, onChunk, parallelChunks} = transport();
        parallelChunks.current = true;
        onChunk.mockImplementation(path => new Promise(resolve => {
            setTimeout(resolve, path.includes('/token1/') ? 10_000 : 100_000);
        }));
        const form = new FormData();
        form.append('project', archive(800_000));
        form.append('workspace', archive(chunkBytes * 12));
        const saved = uploadProjectForm(api, '123', form);
        await jest.advanceTimersByTimeAsync(60_000);
        expect(chunks).toHaveLength(2);
        await jest.advanceTimersByTimeAsync(1_200_000);
        await expect(saved).resolves.toEqual({ok: true});
    });

    it('cancels the other chunks and reports no more progress after a failure', async () => {
        const {api, onChunk, parallelChunks} = transport();
        parallelChunks.current = true;
        const refusal = Object.assign(new Error('Refused'), {status: 400});
        const others: {progress?: UploadProgress; signal?: AbortSignal}[] = [];
        onChunk.mockImplementationOnce(() => undefined);
        onChunk.mockImplementationOnce(async () => {
            await new Promise(resolve => setTimeout(resolve, 5));
            throw refusal;
        });
        onChunk.mockImplementation((_path, progress, signal) => {
            others.push({progress, signal});
            return new Promise(() => undefined);
        });
        const form = new FormData();
        form.append('project', archive(chunkBytes * 12));
        const progress = jest.fn<UploadProgress>();
        await expect(uploadProjectForm(api, '123', form, progress)).rejects.toBe(refusal);
        const reported = progress.mock.calls.length;
        others.forEach(other => other.progress?.(10, 10));
        expect(others.map(({signal}) => signal?.aborted)).toEqual([true, true, true]);
        expect(progress).toHaveBeenCalledTimes(reported);
    });

    it('keeps inline uploads working when the server has no project staging', async () => {
        const {api, final, onStart} = transport();
        onStart.mockImplementationOnce(() => {
            throw Object.assign(new Error('Invalid upload part'), {status: 400, serverMessage: 'invalid upload part'});
        });
        const form = new FormData();
        form.append('project', archive(95_000_000));
        await expect(uploadProjectForm(api, '123', form)).resolves.toEqual({ok: true});
        expect(final).toHaveBeenCalledWith(form);
    });

    it('reports an uncertain final save so callers keep the draft', async () => {
        const {api, final, discarded} = transport();
        final.mockImplementationOnce(() => {
            throw Object.assign(new Error('Gateway timed out'), {status: 524});
        });
        const form = new FormData();
        form.append('project', archive(90_000_000));
        await expect(uploadProjectForm(api, '123', form)).rejects.toMatchObject({code: 'upload_processing_timeout'});
        expect(discarded).toEqual([]);
    });

    it('releases the staged archives before allowing a retry after a definite refusal', async () => {
        const {api, final, discarded} = transport();
        const refusal = Object.assign(new Error('Missing worktree assets'), {
            status: 409, code: 'worktree_assets_unavailable'
        });
        final.mockImplementationOnce(() => {
            throw refusal;
        });
        const form = new FormData();
        form.append('project', archive(90_000_000));
        form.append('workspace', new Blob(['workspace']));
        await expect(uploadProjectForm(api, '123', form)).rejects.toBe(refusal);
        expect(discarded).toEqual([
            '/projects/123/upload-parts/token1/discard', '/projects/123/upload-parts/token2/discard'
        ]);
    });
});
