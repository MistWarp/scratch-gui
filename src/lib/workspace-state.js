import {
    rememberPlatformProject, rememberScratchOrigin, restorePlatformProject, snapshotPlatformProject
} from './community/publish.js';
import {adoptImportedProjectHistory} from './git/project-history.js';
import {detachProjectSession, projectSession} from '../modules/project-session';

const detachWorkspace = vm => {
    rememberPlatformProject(null);
    rememberScratchOrigin(null);
    adoptImportedProjectHistory(vm, null, null);
    detachProjectSession(vm);
    const url = new URL(window.location.href);
    url.hash = '';
    const sourceKeys = [
        'clone', 'project_url', 'platform_project', 'mw_assets', 'mw_assets_mirror', 'mw_sounds', 'mw_te',
        'starter', 'restore'
    ];
    for (const key of sourceKeys) {
        url.searchParams.delete(key);
    }
    window.history.replaceState(null, '', url);
};

const withForeignProject = async (vm, load) => {
    const session = projectSession(vm);
    const {openedFrom} = session;
    const platformProject = snapshotPlatformProject();
    session.openedFrom = null;
    rememberPlatformProject(null);
    try {
        return await load();
    } catch (error) {
        session.openedFrom = openedFrom;
        restorePlatformProject(platformProject);
        throw error;
    }
};

export {detachWorkspace, withForeignProject};
