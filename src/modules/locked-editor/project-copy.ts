import type {ProjectFiles} from './protocol';

const PROJECT_JSON = 'project.json';
const ASSET_NAME = /^([0-9a-f]{32})\.[^/\\\p{Cc}]{0,100}$/iu;
const MOST_NAMES_PER_FILE = 4;

export const projectBytes = (input: unknown): ArrayBuffer => {
    if (input instanceof ArrayBuffer) return input;
    if (ArrayBuffer.isView(input)) {
        const {buffer, byteOffset, byteLength} = input;
        if (buffer instanceof ArrayBuffer && byteOffset === 0 && byteLength === buffer.byteLength) return buffer;
        return new Uint8Array(buffer, byteOffset, byteLength).slice().buffer;
    }
    const json = typeof input === 'string' ? input : JSON.stringify(input);
    return new TextEncoder().encode(json).buffer;
};

const isProject = (bytes: Uint8Array): boolean => {
    try {
        const project = JSON.parse(new TextDecoder().decode(bytes)) as {targets?: unknown} | null;
        return Array.isArray(project?.targets);
    } catch {
        return false;
    }
};

export interface CollectedProject {
    names: string[];
    files: Record<string, unknown>;
}

export const acceptProject = (
    {names, files}: CollectedProject, known: ProjectFiles, md5: (bytes: Uint8Array) => string
): ProjectFiles => {
    const project = files[PROJECT_JSON];
    if (!(project instanceof Uint8Array) || !isProject(project)) {
        throw new Error('The project could not be read back from the editor.');
    }
    const accepted: ProjectFiles = {[PROJECT_JSON]: project};
    const uses = new Map<string, number>();
    for (const name of names) {
        if (name === PROJECT_JSON || Object.prototype.hasOwnProperty.call(accepted, name)) continue;
        const hash = ASSET_NAME.exec(name)?.[1]?.toLowerCase();
        const used = hash ? (uses.get(hash) ?? 0) + 1 : 1;
        if (used > MOST_NAMES_PER_FILE) throw new Error('This project lists the same file too many times.');
        if (hash) uses.set(hash, used);
        if (Object.prototype.hasOwnProperty.call(known, name)) {
            accepted[name] = known[name] as Uint8Array;
            continue;
        }
        const bytes = Object.prototype.hasOwnProperty.call(files, name) ? files[name] : null;
        if (!hash || !(bytes instanceof Uint8Array) || md5(bytes) !== hash) {
            throw new Error(`The file ${name.slice(0, 80)} in this project does not match its name.`);
        }
        accepted[name] = bytes;
    }
    return accepted;
};
