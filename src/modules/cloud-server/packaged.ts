import {type ProjectMetadataVM} from '../project-metadata';
import {local} from '../storage';
import {projectCloudId} from './identity';
import {type CloudServer} from './server';

export interface PublishedProject {
    id?: string | null;
    isOwner?: boolean;
    visibility?: string;
}

export interface PackagedCloud {
    site: string | null;
    separate: string;
    isUnlisted: boolean;
    hasOlderCopies: boolean;
    initial: string;
}

const PREFIX = 'packaged-';

export const packagedCloudId = (id: string): string => `${PREFIX}${id}`;

export const packagedCloud = ({server, project, cloudId}: {
    server: CloudServer;
    project: PublishedProject | null;
    cloudId: string;
}): PackagedCloud => {
    const site = project?.id && project.isOwner ? project.id : null;
    const isUnlisted = site !== null && project?.visibility === 'unlisted';
    const separate = packagedCloudId(site ?? cloudId);
    const hasOlderCopies = server === 'turbowarp';
    const unshared = hasOlderCopies ? '' : separate;
    return {
        site,
        separate,
        isUnlisted,
        hasOlderCopies,
        initial: site !== null && !isUnlisted ? site : unshared
    };
};

export const packagerSettingsKey = (id: string): string => `PackagerOptions.${id}`;

export const keepPackagerSettings = (vm: ProjectMetadataVM, publishedId: string): void => {
    const cloudId = projectCloudId(vm);
    const settings = local.readJSON(packagerSettingsKey(`new-${cloudId}`));
    const key = packagerSettingsKey(`project-${publishedId}`);
    if (typeof settings !== 'object' || settings === null || local.readString(key)) return;
    local.writeJSON(key, {...settings, version: 0, earlierCloudId: cloudId});
};
