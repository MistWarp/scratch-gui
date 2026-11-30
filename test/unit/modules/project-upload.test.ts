import {afterEach, describe, expect, it, jest} from '@jest/globals';
import type {PlatformClient, RequestOptions, UploadProgress} from '../../../src/modules/platform-api';
import {uploadProjectForm} from '../../../src/modules/project-upload';

const chunkBytes = 8 * 1024 * 1024;
const archive = (size: number): Blob => new Blob([new Uint8Array(size)]);

const transport = () => {
    const starts: unknown[] = [];
    const completed: string[] = [];
    const chunks: {path: string; index: string; bytes: number}[] = [];
    const final = jest.fn<(form: FormData) => void>();
    const onChunk = jest.fn<() => void>();
    const api: Pick<PlatformClient, 'request' | 'upload'> = {
        request: <T>(path: string, options?: RequestOptions) => {
            if (path.endsWith('/complete')) {
                completed.push(path);
                return Promise.resolve({ok: true} as T);
            }
            starts.push(options?.body);
            return Promise.resolve({token: `token${starts.length.toString()}`} as T);
        },
        upload: <T>(path: string, form: FormData, progress?: UploadProgress) => {
            if (path.endsWith('/chunk')) {
                const data = form.get('chunk') as File;
                chunks.push({path, index: form.get('index') as string, bytes: data.size});
                onChunk();
            } else {
                final(form);
            }
            progress?.(10, 10);
            return Promise.resolve({ok: true} as T);
        }
    };
    return {api, starts, completed, chunks, final, onChunk};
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
        await jest.runAllTimersAsync();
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
});
