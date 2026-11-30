import type {ApiError, PlatformClient, UploadProgress} from '../platform-api';

const MAX_INLINE_BYTES = 90_000_000;
const CHUNK_BYTES = 8 * 1024 * 1024;
const ARCHIVE_FIELDS = ['project', 'workspace', 'mergeTree'] as const;

type ArchiveField = typeof ARCHIVE_FIELDS[number];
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
    api: UploadTransport, path: string, kind: ArchiveField, blob: Blob, onProgress: (loaded: number) => void
): Promise<string> => {
    const chunks = Math.ceil(blob.size / CHUNK_BYTES);
    const {token} = await api.request<{token: string}>(path, {
        method: 'POST', body: {kind, size: blob.size, chunks}, timeoutMs: 30_000
    });
    const partPath = `${path}/${encodeURIComponent(token)}`;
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
    return token;
};

export const uploadProjectForm = async <T>(
    api: UploadTransport, projectId: string, form: FormData, onProgress?: UploadProgress
): Promise<T> => {
    const projectPath = `/projects/${encodeURIComponent(projectId)}`;
    const bytes = payloadBytes(form);
    if (bytes < MAX_INLINE_BYTES) return api.upload<T>(`${projectPath}/upload`, form, onProgress);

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
    for (const {field, file} of stages) {
        const offset = stagedBytes;
        const token = await stagePart(api, `${projectPath}/upload-parts`, field, file, loaded => {
            reportProgress(offset + loaded);
        });
        stagedBytes += file.size;
        finalForm.delete(field);
        finalForm.append(`${field}Token`, token);
    }
    return api.upload<T>(`${projectPath}/upload`, finalForm, (loaded, total) => {
        const fraction = total > 0 ? Math.min(1, loaded / total) : 0;
        reportProgress(stagedBytes + Math.floor(fraction * finalBytes));
    });
};
