import {local} from '../storage';

export const BUILD_KINDS = ['code', 'javascript'] as const;
export type BuildKind = typeof BUILD_KINDS[number];

export const BUILD_FILTERS = ['', 'blocks', 'code', 'javascript'] as const;
export type BuildFilter = typeof BUILD_FILTERS[number];

export interface BuiltProject {
    builtWith?: string;
}

const FILTER_KEY = 'mw:blocks-only';

export const buildKindOf = (project: BuiltProject): BuildKind | '' =>
    BUILD_KINDS.find(kind => kind === project.builtWith) ?? '';

export const readBuildFilter = (): BuildFilter => (local.readString(FILTER_KEY) ? 'blocks' : '');

export const writeBuildFilter = (filter: BuildFilter): void => {
    if (filter === 'blocks') local.writeString(FILTER_KEY, '1');
    else local.remove(FILTER_KEY);
};

export const passesBuildFilter = (project: BuiltProject, filter: BuildFilter): boolean => {
    if (!filter) return true;
    return buildKindOf(project) === (filter === 'blocks' ? '' : filter);
};
