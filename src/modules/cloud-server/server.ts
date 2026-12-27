import {
    getLoadedProjectMeta, writeProjectMeta, type ProjectMeta, type ProjectMetadataVM
} from '../project-metadata';

export type CloudServer = 'mistwarp' | 'turbowarp';

export const TURBOWARP_CLOUD_HOST = 'wss://clouddata.turbowarp.org';
export const MISTWARP_CLOUD_HOST = 'wss://cloud.mistwarp.org';

const CLOUD_SERVER_KEY = 'cloudServer';
const MARKED_SERVER: CloudServer = 'mistwarp';
const SCRATCH_PROJECT_ID = /^\d+$/;

export const NEW_PROJECT_META: Readonly<ProjectMeta> = {[CLOUD_SERVER_KEY]: MARKED_SERVER};

const isMeta = (value: unknown): value is ProjectMeta => typeof value === 'object' && value !== null;

export const cloudServerOf = (meta: unknown): CloudServer => (
    isMeta(meta) && meta[CLOUD_SERVER_KEY] === MARKED_SERVER ? MARKED_SERVER : 'turbowarp'
);

export const projectCloudServer = (vm: ProjectMetadataVM): CloudServer => cloudServerOf(getLoadedProjectMeta(vm));

export const keepProjectCloudServer = (vm: ProjectMetadataVM, server: CloudServer): void => {
    writeProjectMeta(vm, CLOUD_SERVER_KEY, server === MARKED_SERVER ? server : null);
};

export const metaWithCloudServer = (meta: unknown, server: CloudServer): ProjectMeta => {
    const next = {...(isMeta(meta) ? meta : {})};
    Reflect.deleteProperty(next, CLOUD_SERVER_KEY);
    return server === MARKED_SERVER ? {...next, [CLOUD_SERVER_KEY]: server} : next;
};

export const cloudHostFor = (server: CloudServer, projectId: string | number): string => (
    server === MARKED_SERVER && !SCRATCH_PROJECT_ID.test(String(projectId)) ?
        MISTWARP_CLOUD_HOST :
        TURBOWARP_CLOUD_HOST
);
