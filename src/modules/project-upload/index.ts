import type {ApiError, PlatformClient, UploadProgress} from '../platform-api';
export {fileSizes, uploadLimitError} from './limits';
export type {AssetLimits} from './limits';

const MAX_INLINE_BYTES = 90_000_000;
const CHUNK_BYTES = 8 * 1024 * 1024;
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

const stagePart = async (
    api: UploadTransport, partPath: string, blob: Blob, chunks: number, onProgress: (loaded: number) => void
): Promise<void> => {
    for (let index = 0; index < chunks; index++) {
        const offset = index * CHUNK_BYTES;
        const chunk = blob.slice(offset, offset + CHUNK_BYTES);
        const form = new FormData();
        form.append('index', String(index));
        form.append('chunk', chunk, 'chunk.bin');
        await retryPart(() => api.upload(`${partPath}/chunk`, form, (loaded, total) => {
            const fraction = total > 0 ? Math.min(1, loaded / total) : 0;
            onProgress(offset + Math.floor(fraction * chunk.size));
        }));
        onProgress(offset + chunk.size);
    }
    await retryPart(() => api.request(`${partPath}/complete`, {method: 'POST', timeoutMs: 120_000}));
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
    let stagedBytes = 0;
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
        for (const {field, file} of stages) {
            const chunks = Math.ceil(file.size / CHUNK_BYTES);
            let token;
            try {
                ({token} = await api.request<{token: string}>(partsPath, {
                    method: 'POST', body: {kind: field, size: file.size, chunks}, timeoutMs: 30_000
                }));
            } catch (error) {
                if (field === 'project' && acceptsInlineOnly(error)) {
                    return await sendProjectUpload<T>(api, uploadPath, form, onProgress);
                }
                throw error;
            }
            const offset = stagedBytes;
            const partPath = `${partsPath}/${encodeURIComponent(token)}`;
            startedPaths.push(partPath);
            await stagePart(api, partPath, file, chunks, loaded => {
                reportProgress(offset + loaded);
            });
            completedPaths.push(partPath);
            stagedBytes += file.size;
            finalForm.delete(field);
            finalForm.append(`${field}Token`, token);
        }
        return await sendProjectUpload<T>(api, uploadPath, finalForm, (loaded, total) => {
            const fraction = total > 0 ? Math.min(1, loaded / total) : 0;
            reportProgress(stagedBytes + Math.floor(fraction * finalBytes));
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
