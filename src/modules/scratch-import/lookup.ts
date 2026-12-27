import {fetchFor} from './shell';
import {IMPORT_PATH, type ImportRefusal, type ScratchImport, isImportRefusal, isScratchId} from './protocol';

const RELAY = 'https://relay.mistwarp.org';
const TIMEOUT_MS = 20000;
const RETRY_AFTER_MS = [2000, 5000];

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

const isScratchImport = (value: unknown): value is ScratchImport => {
    const {title, token} = (value ?? {}) as Partial<Record<string, unknown>>;
    return typeof title === 'string' && typeof token === 'string' && token !== '';
};

const askRelay = async (id: string, request: typeof fetch): Promise<ScratchImport | ImportProblem> => {
    try {
        const response = await request(`${RELAY}${IMPORT_PATH}${id}`, {signal: AbortSignal.timeout(TIMEOUT_MS)});
        if (!response.ok) {
            const reason = await response.text();
            return isImportRefusal(reason) ? reason : 'unreachable';
        }
        const found: unknown = await response.json();
        return isScratchImport(found) ? found : 'unreachable';
    } catch {
        return 'unreachable';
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
        await wait(delay);
        answer = await askRelay(id, request);
    }
    if (typeof answer === 'string') throw new ScratchImportError(answer, id);
    return answer;
};

export {ScratchImportError, lookUpScratchProject};
export type {ImportProblem};
