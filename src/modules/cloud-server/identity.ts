import {type ProjectMetadataVM} from '../project-metadata';
import {
    type CloudServer, cloudServerOf, keepProjectCloudServer, metaWithCloudServer, projectCloudServer
} from './server';

const CLOUD_ID_KEY = 'cloudId';
const CLOUD_ID = /^[a-z0-9]{20}$/;
const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';

interface CloudIdentity {
    id: string | null;
    isPublishing: boolean;
    kept: {server: CloudServer; id: string} | null;
}

const identities = new WeakMap<ProjectMetadataVM, CloudIdentity>();

const isCloudId = (value: unknown): value is string => typeof value === 'string' && CLOUD_ID.test(value);

const newCloudId = (): string => {
    let id = '';
    while (id.length < 20) {
        for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
            if (byte < 252 && id.length < 20) id += LETTERS.charAt(byte % LETTERS.length);
        }
    }
    return id;
};

export const projectCloudId = (vm: ProjectMetadataVM): string => {
    const identity = identities.get(vm);
    if (!identity) return newCloudId();
    identity.id ??= newCloudId();
    return identity.id;
};

export const loadCloudIdentity = (vm: ProjectMetadataVM, value: unknown): void => {
    const identity = identities.get(vm);
    if (!identity) return;
    identity.id = identity.kept?.id ?? (isCloudId(value) ? value : null);
    if (identity.kept) keepProjectCloudServer(vm, identity.kept.server);
};

export const installCloudIdentity = (vm: ProjectMetadataVM): void => {
    if (identities.has(vm)) return;
    const identity: CloudIdentity = {id: null, isPublishing: false, kept: null};
    identities.set(vm, identity);
    vm.registerProjectMetadata(CLOUD_ID_KEY, {
        deserialize: value => {
            loadCloudIdentity(vm, value);
        },
        serialize: (_value, meta) => {
            Reflect.deleteProperty(meta, CLOUD_ID_KEY);
            return identity.isPublishing || cloudServerOf(meta) !== 'mistwarp' ? void 0 : projectCloudId(vm);
        }
    });
};

export const withOwnCloudIdentity = (vm: ProjectMetadataVM, projectJson: string): string => {
    const identity = identities.get(vm);
    if (!identity) return projectJson;
    const project = JSON.parse(projectJson) as {meta?: Record<string, unknown>};
    const server = projectCloudServer(vm);
    const id = identity.isPublishing || server !== 'mistwarp' ? void 0 : projectCloudId(vm);
    if (project.meta?.[CLOUD_ID_KEY] === id && cloudServerOf(project.meta) === server) return projectJson;
    project.meta = metaWithCloudServer(project.meta, server);
    Reflect.deleteProperty(project.meta, CLOUD_ID_KEY);
    if (id) project.meta[CLOUD_ID_KEY] = id;
    return JSON.stringify(project);
};

export const withoutCloudId = <T>(vm: ProjectMetadataVM, save: () => T): T => {
    const identity = identities.get(vm);
    if (!identity) return save();
    identity.isPublishing = true;
    try {
        return save();
    } finally {
        identity.isPublishing = false;
    }
};

export const keepingCloudIdentity = async <T>(vm: ProjectMetadataVM, load: () => Promise<T>): Promise<T> => {
    const identity = identities.get(vm);
    if (!identity) return load();
    identity.kept = {server: projectCloudServer(vm), id: projectCloudId(vm)};
    try {
        return await load();
    } finally {
        identity.kept = null;
    }
};

export interface SavedCloud {
    server: CloudServer;
    id: string;
}

export const savedCloudOf = (vm: ProjectMetadataVM): SavedCloud | null => {
    const server = projectCloudServer(vm);
    return server === 'mistwarp' ? {server, id: projectCloudId(vm)} : null;
};

export const metaFromSavedCloud = (saved: unknown): Record<string, unknown> => {
    if (typeof saved !== 'object' || saved === null) return {};
    const {server, id} = saved as Partial<Record<keyof SavedCloud, unknown>>;
    if (server !== 'mistwarp') return {};
    return metaWithCloudServer(isCloudId(id) ? {[CLOUD_ID_KEY]: id} : {}, server);
};

export const withoutSavedCloudId = (projectJson: string): string => {
    if (!projectJson.includes(`"${CLOUD_ID_KEY}"`)) return projectJson;
    const project = JSON.parse(projectJson) as {meta?: Record<string, unknown>};
    if (project.meta) Reflect.deleteProperty(project.meta, CLOUD_ID_KEY);
    return JSON.stringify(project);
};
