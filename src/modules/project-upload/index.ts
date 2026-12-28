import type {ApiError, PlatformClient, UploadProgress} from '../platform-api';
export {fileSizes, uploadLimitError} from './limits';
export type {AssetLimits} from './limits';

const MAX_INLINE_BYTES = 90_000_000;
const CHUNK_BYTES = 8 * 1024 * 1024;
const PARALLEL_CHUNKS = 4;
const FAST_CHUNK_MS = 20_000;
const KEEPALIVE_MS = 4 * 60 * 1000;
const ARCHIVE_FIELDS = ['project', 'workspace', 'mergeTree'] as const;

type UploadTransport = Pick<PlatformClient, 'request' | 'upload'>;

const payloadBytes = (form: FormData): number => Array.from(form.values()).reduce(
    (total, value) => total + (typeof value === 'string' ? new Blob([value]).size : value.size), 0
);

const retryPart = async <T>(send: () => Promise<T>): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
        try {
            return await send();
        } catch (cause) {
            const error = cause as ApiError;
            const retryable = (error.status ?? 0) >= 500 ||
                ['network', 'timeout', 'upload_stalled', 'upload_processing_timeout'].includes(error.code ?? '');
            if (!retryable || attempt === 2) {
                if (error.code === 'upload_processing_timeout') error.code = 'upload_stalled';
                throw error;
            }
            await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
        }
    }
};

interface StartedPart {
    path: string;
    parallel: boolean;
}

interface UploadPart {
    file: Blob;
    chunks: number;
    start: () => Promise<StartedPart>;
    onComplete: (path: string) => void;
}

const sendChunk = async (
    api: UploadTransport, path: string, file: Blob, index: number, signal: AbortSignal,
    onProgress: (loaded: number) => void
): Promise<void> => {
    const chunk = file.slice(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES);
    const form = new FormData();
    form.append('index', String(index));
    form.append('chunk', chunk, 'chunk.bin');
    await retryPart(() => api.upload(`${path}/chunk`, form, (loaded, total) => {
        onProgress(Math.floor((total > 0 ? Math.min(1, loaded / total) : 0) * chunk.size));
    }, signal));
    onProgress(chunk.size);
};

const sendParts = async (
    api: UploadTransport, parts: UploadPart[], onProgress: (loaded: number) => void
): Promise<void> => {
    const stop = new AbortController();
    const waiting = parts.flatMap(part => Array.from({length: part.chunks}, (_, index) => ({part, index})));
    const unsent = new Map(parts.map(part => [part, part.chunks]));
    const loadedChunks = new Map<(typeof waiting)[number], number>();
    const sendNext = async (): Promise<boolean> => {
        const next = waiting.shift();
        if (!next) return false;
        const {part, index} = next;
        const {path, parallel} = await part.start();
        const startedAt = performance.now();
        await sendChunk(api, path, part.file, index, stop.signal, loaded => {
            if (stop.signal.aborted) return;
            loadedChunks.set(next, loaded);
            onProgress(Array.from(loadedChunks.values()).reduce((sum, bytes) => sum + bytes, 0));
        });
        const sentBytes = Math.min(CHUNK_BYTES, part.file.size - (index * CHUNK_BYTES));
        const fullChunkMs = (performance.now() - startedAt) * CHUNK_BYTES / sentBytes;
        const isFast = parallel && fullChunkMs < FAST_CHUNK_MS;
        const left = (unsent.get(part) ?? 1) - 1;
        unsent.set(part, left);
        if (!left) {
            await retryPart(() => api.request(`${path}/complete`, {method: 'POST', timeoutMs: 120_000}));
            part.onComplete(path);
        }
        return isFast;
    };
    const sendWaiting = async (): Promise<void> => {
        while (waiting.length && !stop.signal.aborted) await sendNext();
    };
    try {
        let isFast = false;
        while (waiting.length && !isFast) isFast = await sendNext();
        await Promise.all(Array.from({length: PARALLEL_CHUNKS}, sendWaiting));
    } catch (error) {
        stop.abort();
        throw error;
    }
};

const sendProjectUpload = async <T>(
    api: UploadTransport, path: string, form: FormData, onProgress?: UploadProgress
): Promise<T> => {
    try {
        return await api.upload<T>(path, form, onProgress);
    } catch (cause) {
        const error = cause as ApiError;
        const status = error.status ?? 0;
        if (error.code === 'network' || [502, 503, 504].includes(status) || (status >= 520 && status <= 527)) {
            error.code = 'upload_processing_timeout';
            error.message = 'The server may still be saving your project. Check My Stuff before retrying.';
        }
        throw error;
    }
};

const acceptsInlineOnly = (cause: unknown): boolean => {
    const error = cause as ApiError;
    return error.status === 404 || (error.status === 400 && error.serverMessage === 'invalid upload part');
};

export const uploadProjectForm = async <T>(
    api: UploadTransport, projectId: string, form: FormData, onProgress?: UploadProgress
): Promise<T> => {
    const projectPath = `/projects/${encodeURIComponent(projectId)}`;
    const uploadPath = `${projectPath}/upload`;
    const partsPath = `${projectPath}/upload-parts`;
    const bytes = payloadBytes(form);
    if (bytes < MAX_INLINE_BYTES) return sendProjectUpload<T>(api, uploadPath, form, onProgress);

    const stages = ARCHIVE_FIELDS.flatMap(field => {
        const file = form.get(field);
        return typeof file !== 'string' && file?.size ? [{field, file}] : [];
    });
    const totalStagedBytes = stages.reduce((sum, {file}) => sum + file.size, 0);
    const finalBytes = Math.max(1, bytes - totalStagedBytes);
    const totalBytes = totalStagedBytes + finalBytes;
    let reportedBytes = 0;
    const finalForm = new FormData();
    const reportProgress = (loaded: number): void => {
        reportedBytes = Math.max(reportedBytes, loaded);
        onProgress?.(reportedBytes, totalBytes);
    };
    form.forEach((value, field) => {
        finalForm.append(field, value);
    });
    const startedPaths: string[] = [];
    const completedPaths: string[] = [];
    const keepalive = setInterval(() => {
        for (const path of completedPaths) {
            void api.request(`${path}/complete`, {method: 'POST', timeoutMs: 30_000}).catch(() => undefined);
        }
    }, KEEPALIVE_MS);
    try {
        const parts = stages.map(({field, file}): UploadPart => {
            const chunks = Math.ceil(file.size / CHUNK_BYTES);
            let started: Promise<StartedPart> | undefined;
            const requestPart = async (): Promise<StartedPart> => {
                const {token, parallelChunks} = await api.request<{token: string; parallelChunks?: boolean}>(
                    partsPath, {method: 'POST', body: {kind: field, size: file.size, chunks}, timeoutMs: 30_000}
                );
                const path = `${partsPath}/${encodeURIComponent(token)}`;
                startedPaths.push(path);
                finalForm.delete(field);
                finalForm.append(`${field}Token`, token);
                return {path, parallel: parallelChunks === true};
            };
            const start = (): Promise<StartedPart> => {
                started ??= requestPart();
                return started;
            };
            return {file, chunks, start, onComplete: path => completedPaths.push(path)};
        });
        try {
            await parts[0]?.start();
        } catch (error) {
            if (stages[0]?.field !== 'project' || !acceptsInlineOnly(error)) throw error;
            return await sendProjectUpload<T>(api, uploadPath, form, onProgress);
        }
        await sendParts(api, parts, reportProgress);
        return await sendProjectUpload<T>(api, uploadPath, finalForm, (loaded, total) => {
            const fraction = total > 0 ? Math.min(1, loaded / total) : 0;
            reportProgress(totalStagedBytes + Math.floor(fraction * finalBytes));
        });
    } catch (cause) {
        const error = cause as ApiError;
        if (error.code !== 'upload_processing_timeout') {
            await Promise.all(startedPaths.map(path =>
                api.request(`${path}/discard`, {method: 'POST', timeoutMs: 5_000}).catch(() => undefined)));
        }
        throw error;
    } finally {
        clearInterval(keepalive);
    }
};
