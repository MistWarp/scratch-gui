import type {ApiError, PlatformClient, UploadProgress} from '../platform-api';
export {fileSizes, uploadLimitError} from './limits';
export type {AssetLimits} from './limits';

const MAX_INLINE_BYTES = 90_000_000;
const CHUNK_BYTES = 8 * 1024 * 1024;
const PARALLEL_CHUNKS = 4;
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

interface UploadPart {
    path: string;
    file: Blob;
    chunks: number;
    parallel: boolean;
}

const sendChunk = async (
    api: UploadTransport, {path, file}: UploadPart, index: number, onProgress: (loaded: number) => void
): Promise<void> => {
    const chunk = file.slice(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES);
    const form = new FormData();
    form.append('index', String(index));
    form.append('chunk', chunk, 'chunk.bin');
    await retryPart(() => api.upload(`${path}/chunk`, form, (loaded, total) => {
        onProgress(Math.floor((total > 0 ? Math.min(1, loaded / total) : 0) * chunk.size));
    }));
    onProgress(chunk.size);
};

const sendParts = async (
    api: UploadTransport, parts: UploadPart[], onProgress: (loaded: number) => void, onComplete: (path: string) => void
): Promise<void> => {
    const loadedChunks = new Map<string, number>();
    const waiting = parts.flatMap(part => Array.from({length: part.chunks}, (_, index) => ({part, index})));
    const unsent = new Map(parts.map(part => [part, part.chunks]));
    const sendWaiting = async (): Promise<void> => {
        for (let next = waiting.shift(); next; next = waiting.shift()) {
            const {part, index} = next;
            await sendChunk(api, part, index, loaded => {
                loadedChunks.set(`${part.path} ${String(index)}`, loaded);
                onProgress(Array.from(loadedChunks.values()).reduce((sum, bytes) => sum + bytes, 0));
            });
            const left = (unsent.get(part) ?? 1) - 1;
            unsent.set(part, left);
            if (left) continue;
            await retryPart(() => api.request(`${part.path}/complete`, {method: 'POST', timeoutMs: 120_000}));
            onComplete(part.path);
        }
    };
    const workers = parts.every(part => part.parallel) ? PARALLEL_CHUNKS : 1;
    try {
        await Promise.all(Array.from({length: workers}, sendWaiting));
    } finally {
        waiting.length = 0;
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
        const parts: UploadPart[] = [];
        for (const {field, file} of stages) {
            const chunks = Math.ceil(file.size / CHUNK_BYTES);
            let started;
            try {
                started = await api.request<{token: string; parallelChunks?: boolean}>(partsPath, {
                    method: 'POST', body: {kind: field, size: file.size, chunks}, timeoutMs: 30_000
                });
            } catch (error) {
                if (field === 'project' && acceptsInlineOnly(error)) {
                    return await sendProjectUpload<T>(api, uploadPath, form, onProgress);
                }
                throw error;
            }
            const path = `${partsPath}/${encodeURIComponent(started.token)}`;
            startedPaths.push(path);
            parts.push({path, file, chunks, parallel: started.parallelChunks === true});
            finalForm.delete(field);
            finalForm.append(`${field}Token`, started.token);
        }
        await sendParts(api, parts, reportProgress, path => completedPaths.push(path));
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
