import type {ProjectFiles} from './protocol';

const PROJECT_JSON = 'project.json';
const ASSET_NAME = /^([0-9a-f]{32})\.[^/\\\p{Cc}]{0,100}$/iu;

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
    for (const name of names) {
        if (name === PROJECT_JSON) continue;
        if (Object.prototype.hasOwnProperty.call(known, name)) {
            accepted[name] = known[name] as Uint8Array;
            continue;
        }
        const bytes = Object.prototype.hasOwnProperty.call(files, name) ? files[name] : null;
        const hash = ASSET_NAME.exec(name)?.[1]?.toLowerCase();
        if (!hash || !(bytes instanceof Uint8Array) || md5(bytes) !== hash) {
            throw new Error(`The file ${name.slice(0, 80)} in this project does not match its name.`);
        }
        accepted[name] = bytes;
    }
    return accepted;
};
