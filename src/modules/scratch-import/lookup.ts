import {fetchFor, isFramed} from './shell';
import {
    EMBED_MARK,
    IMPORT_PATH,
    type ImportRefusal,
    type ScratchImport,
    isImportRefusal,
    isScratchId,
    readText,
    readUsername
} from './protocol';

const RELAY = 'https://relay.mistwarp.org';
const TIMEOUT_MS = 20000;
const RETRY_AFTER_MS = [2000, 3000, 4000, 6000, 8000, 10000];

type ImportProblem = ImportRefusal | 'unreachable';

interface LookupOptions {
    fetch?: typeof fetch;
    wait?: (milliseconds: number) => Promise<void>;
}

class ScratchImportError extends Error {
    readonly reason: ImportProblem;
    readonly projectId: string;

    constructor (reason: ImportProblem, projectId: string) {
        super(`Could not import Scratch project ${projectId}: ${reason}`);
        this.name = 'ScratchImportError';
        this.reason = reason;
        this.projectId = projectId;
    }
}

const pause = (milliseconds: number): Promise<void> => new Promise(resolve => {
    setTimeout(resolve, milliseconds);
});

const readImport = (value: unknown): ScratchImport | null => {
    const {title, token, author, instructions, credits} = (value ?? {}) as Partial<Record<string, unknown>>;
    if (typeof title !== 'string' || typeof token !== 'string' || token === '') return null;
    return {
        title,
        token,
        author: readUsername(author),
        instructions: readText(instructions),
        credits: readText(credits)
    };
};

const askRelay = async (id: string, request: typeof fetch): Promise<ScratchImport | ImportProblem> => {
    const stopper = new AbortController();
    const timer = setTimeout(() => {
        stopper.abort();
    }, TIMEOUT_MS);
    try {
        const mark = isFramed(globalThis.window) ? `?${EMBED_MARK.join('=')}` : '';
        const response = await request(`${RELAY}${IMPORT_PATH}${id}${mark}`, {signal: stopper.signal});
        if (!response.ok) {
            const reason = await response.text();
            return isImportRefusal(reason) ? reason : 'unreachable';
        }
        return readImport(await response.json()) ?? 'unreachable';
    } catch {
        return 'unreachable';
    } finally {
        clearTimeout(timer);
    }
};

const lookUpScratchProject = async (
    id: string,
    {fetch: request = fetchFor(globalThis.window), wait = pause}: LookupOptions = {}
): Promise<ScratchImport> => {
    if (!isScratchId(id)) throw new ScratchImportError('target', id);
    let answer = await askRelay(id, request);
    for (const delay of RETRY_AFTER_MS) {
        if (answer !== 'busy') break;
        await wait(delay * (0.5 + Math.random()));
        answer = await askRelay(id, request);
    }
    if (typeof answer === 'string') throw new ScratchImportError(answer, id);
    return answer;
};

export {ScratchImportError, lookUpScratchProject};
export type {ImportProblem};
