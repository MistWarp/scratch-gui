export type ThemeImportProblem = 'offline' | 'missing' | 'unreachable' | 'too-large' | 'not-a-theme';

export class ThemeImportError extends Error {
    readonly problem: ThemeImportProblem;

    constructor (problem: ThemeImportProblem) {
        super(`Theme import failed: ${problem}`);
        this.name = 'ThemeImportError';
        this.problem = problem;
    }
}

export const MAX_THEME_BYTES = 2 * 1024 * 1024;
const TIME_LIMIT = 20000;

const isOffline = (): boolean => typeof navigator !== 'undefined' && !navigator.onLine;

const readLimited = async (response: Response): Promise<string> => {
    if (Number(response.headers.get('Content-Length')) > MAX_THEME_BYTES) throw new ThemeImportError('too-large');
    if (!response.body) return '';
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let text = '';
    for (;;) {
        const {done, value} = await reader.read();
        if (done) return text + decoder.decode();
        size += value.byteLength;
        if (size > MAX_THEME_BYTES) throw new ThemeImportError('too-large');
        text += decoder.decode(value, {stream: true});
    }
};

const parseTheme = (text: string): unknown => {
    try {
        return JSON.parse(text);
    } catch {
        throw new ThemeImportError('not-a-theme');
    }
};

export const downloadTheme = async (address: string, signal?: AbortSignal): Promise<unknown> => {
    const limit = new AbortController();
    const stop = () => {
        limit.abort();
    };
    const timer = setTimeout(stop, TIME_LIMIT);
    signal?.addEventListener('abort', stop);
    try {
        const response = await fetch(address, {
            credentials: 'omit',
            redirect: 'error',
            referrerPolicy: 'no-referrer',
            signal: limit.signal
        });
        if (response.status === 404 || response.status === 410) throw new ThemeImportError('missing');
        if (!response.ok) throw new ThemeImportError('unreachable');
        return parseTheme(await readLimited(response));
    } catch (error) {
        if (error instanceof ThemeImportError) throw error;
        throw new ThemeImportError(isOffline() ? 'offline' : 'unreachable');
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', stop);
        stop();
    }
};
