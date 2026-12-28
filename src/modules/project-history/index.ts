import type {MergeRequest, Preview} from './merge';

export const mergeProjectBranches = async (request: MergeRequest): Promise<Preview> =>
    (await import('./merge')).mergeProjectBranches(request);
export {availableBranchName, validBranchName} from './branch';
export {buildWorktreeDelta} from './worktree';
export {filterCommits, layoutTimeline} from './timeline';

interface SavedProject {
    gitHead?: string;
    edited?: number;
    saveRevision?: string;
}

interface SaveBase {
    head: string;
    edited?: number;
    revision?: string;
}

export const saveBaseFor = (project: SavedProject): SaveBase | null => (
    project.gitHead === undefined && project.edited === undefined && !project.saveRevision ?
        null : {head: project.gitHead ?? '', edited: project.edited, revision: project.saveRevision}
);

export const saveBaseMatches = (base: SaveBase | null | undefined, project: SavedProject): boolean => {
    if (!base) return true;
    if (base.head !== (project.gitHead ?? '')) return false;
    if (base.revision && project.saveRevision) return base.revision === project.saveRevision;
    return base.edited === undefined || base.edited === project.edited;
};

export const historyProblem = (error?: {code?: string; serverMessage?: string; message?: string} | null):
    'changed' | 'diverged' | 'unavailable' | 'storedUnavailable' | null => {
    if (!error) return null;
    if (error.code === 'head_changed' || error.code === 'workspace_base_changed') return 'changed';
    if (error.code === 'history_diverged' ||
        /does not descend from stored HEAD|discards stored branch history|does not preserve recorded fork base/i
            .test(error.serverMessage ?? error.message ?? '')) return 'diverged';
    if (error.code === 'invalid_workspace' &&
        (error.serverMessage ?? error.message) === 'stored history unavailable; retry later') {
        return 'storedUnavailable';
    }
    if (error.code === 'invalid_workspace' || error.code === 'history_unavailable') return 'unavailable';
    return null;
};

let workspaceReady = Promise.resolve();

export const withHistoryWorkspace = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = workspaceReady.then(operation);
    workspaceReady = result.then(() => undefined, () => undefined);
    return result;
};
