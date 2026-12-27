const IMPORT_PATH = '/v1/scratch/';

const IMPORT_REFUSALS = {
    target: 400,
    origin: 403,
    missing: 404,
    busy: 429,
    scratch: 502,
    off: 503,
    spent: 503
} as const;

type ImportRefusal = keyof typeof IMPORT_REFUSALS;

interface ScratchImport {
    title: string;
    token: string;
}

const isScratchId = (id: string): boolean => /^[1-9]\d{0,11}$/.test(id);

const isImportRefusal = (reason: string): reason is ImportRefusal => Object.hasOwn(IMPORT_REFUSALS, reason);

export {IMPORT_PATH, IMPORT_REFUSALS, isImportRefusal, isScratchId};
export type {ImportRefusal, ScratchImport};
