import JSZip from '@turbowarp/jszip';
import {isStudentSession} from '../rotur/student-flag.js';
import {withProjectOperation} from '../project-operation.js';
import {projectFiles, projectPicture} from '../locked-editor.js';
import {
    createProject, uploadProject, publishProject, updateProject, checkProjectAssets, getProject,
    remixProject, deleteProject, collectExtensionSources, bootstrapProjectHistory, fetchWorkspace
} from './api';
import {createMwp} from '../git/mwp.js';
import {addStoredAssets} from '../git/stored-assets.js';
import {embedRepoIntoSb3Blob, recallHistorySounds} from '../git/browser-git.js';
import {saveBaseFor, saveBaseMatches, withHistoryWorkspace} from '../../modules/project-history';
import {syncConfiguredRemotes} from '../git/sync-remotes.js';
import {enableAfterCloudSave} from '../mw/autosave-settings.js';
import {setSaveFeedback} from '../mw/save-feedback.js';
import {trackDaily} from '../../community/analytics.js';
import {
    adoptImportedProjectHistory,
    ensureProjectHistoryHydrated,
    isProjectHistoryHydrated,
    preloadProjectHistory,
    setRemoteProjectHistory
} from '../git/project-history.js';
import {fileSizes, uploadLimitError} from '../../modules/project-upload';
import {
    keepPackagerSettings, keepProjectCloudServer, projectCloudServer, withoutCloudId
} from '../../modules/cloud-server';
import {projectSession} from '../../modules/project-session';
import {session} from '../../modules/storage';
import {reportActionableError} from '../error-reporter.js';
import {compressProjectSounds, makePortable} from '../saved-sounds.js';

const ZIP_COMPRESSABLE = ['.json', '.svg', '.wav', '.ttf', '.otf'];

// Only ship project.json plus assets the server does not already have;
// assets are content-addressed server-side so everything else is reused.
const zipProjectFiles = (files, include) => {
    const zip = new JSZip();
    for (const [name, data] of Object.entries(files)) {
        if (!include(name)) continue;
        zip.file(name, data, {
            compression: ZIP_COMPRESSABLE.some(ext => name.endsWith(ext)) ? 'DEFLATE' : 'STORE'
        });
    }
    return zip.generateAsync({type: 'blob', mimeType: 'application/x.scratch.sb3'});
};

const missingAssetsFinder = id => async names => (await checkProjectAssets(id, names)).missing;

const buildSparseSb3 = async (files, platformId) => {
    const names = Object.keys(files).filter(name => name !== 'project.json');
    const {missing, limits} = await checkProjectAssets(platformId, names);
    const tooLarge = uploadLimitError(files['project.json'], fileSizes(files), missing, limits);
    if (tooLarge) throw tooLarge;
    const missingSet = new Set(missing);
    return zipProjectFiles(files, name => name === 'project.json' || missingSet.has(name));
};

const PLATFORM_ID_KEY = 'mw:mistwarp-current-project';
const SCRATCH_ORIGIN_KEY = 'mw:mistwarp-scratch-origin';

const getRememberedPlatformProjectState = () => {
    const stored = session.readString(PLATFORM_ID_KEY);
    if (!stored) return null;
    try {
        const project = JSON.parse(stored);
        return project && typeof project === 'object' ? project : {id: String(project)};
    } catch (e) {
        return {id: stored};
    }
};

const announceProject = (isSameProject, previousId = null, isUndone = false) => window.dispatchEvent(new CustomEvent(
    'mw:platform-project-changed', {detail: isSameProject ? {isUndone, previousId} : null}
));

const rememberPlatformProject = (project, {isSameProject = false, resetSaveBase = false} = {}) => {
    try {
        const previous = session.readString(PLATFORM_ID_KEY);
        const previousProject = getRememberedPlatformProjectState();
        if (project) {
            const value = typeof project === 'object' ? project : {id: project, isOwner: true};
            const saved = session.writeJSON(PLATFORM_ID_KEY, {
                id: String(value.id),
                title: value.title,
                owner: value.owner,
                isOwner: value.isOwner,
                canSaveDirectly: value.canSaveDirectly === true,
                shared: !!value.shared,
                visibility: value.visibility,
                canRemix: value.canRemix,
                projectJsonUrl: value.projectJsonUrl,
                trustedExtensions: value.trustedExtensions || [],
                workspaceUrl: value.workspaceUrl,
                edited: value.edited,
                saveBase: !resetSaveBase && String(previousProject?.id) === String(value.id) &&
                    previousProject?.saveBase ?
                    previousProject.saveBase : saveBaseFor(value),
                cloudServer: value.cloudServer || (String(previousProject?.id) === String(value.id) ?
                    previousProject.cloudServer : void 0),
                saveRevision: value.saveRevision,
                gitHead: value.gitHead,
                gitBranch: value.gitBranch,
                remixParent: value.remixParent,
                remixBaseCommit: value.remixBaseCommit
            });
            if (!saved) return;
        } else if (!session.remove(PLATFORM_ID_KEY)) {
            return;
        }
        if (previous !== session.readString(PLATFORM_ID_KEY)) {
            announceProject(isSameProject, previousProject && previousProject.id);
        }
    } catch (e) {
        // ignore
    }
};

const rememberSavedCloudServer = cloudServer => {
    const project = getRememberedPlatformProjectState();
    if (project) session.writeJSON(PLATFORM_ID_KEY, {...project, cloudServer});
};

const snapshotPlatformProject = () => session.readString(PLATFORM_ID_KEY);

const restorePlatformProject = (snapshot, {isSameProject = false} = {}) => {
    const previousId = getRememberedPlatformProjectState()?.id;
    const restored = snapshot === null ?
        session.remove(PLATFORM_ID_KEY) :
        session.writeString(PLATFORM_ID_KEY, snapshot);
    if (restored) announceProject(isSameProject, previousId, true);
};

const getRememberedPlatformProject = () => {
    const project = getRememberedPlatformProjectState();
    return project && project.id;
};

const getMistWarpAction = (project, changed) => {
    if (!project) return 'save';
    if (project.isOwner === false && !project.canSaveDirectly) {
        return changed && project.canRemix !== false ? 'remix' : null;
    }
    return changed ? 'update' : null;
};

const rememberScratchOrigin = scratchId => {
    if (scratchId) {
        session.writeString(SCRATCH_ORIGIN_KEY, String(scratchId));
    } else {
        session.remove(SCRATCH_ORIGIN_KEY);
    }
};

const getScratchOrigin = () => session.readString(SCRATCH_ORIGIN_KEY) || null;

const captureThumbnailDataUri = vm => new Promise(resolve => {
    try {
        const picture = projectPicture(vm);
        if (picture) {
            resolve(picture);
            return;
        }
        const renderer = vm && vm.renderer;
        if (!renderer) {
            resolve(null);
            return;
        }
        if (typeof renderer.requestSnapshot === 'function') {
            renderer.requestSnapshot(dataURI => resolve(dataURI));
            renderer.draw();
            return;
        }
        if (renderer.canvas) {
            renderer.dirty = true;
            renderer.draw();
            resolve(renderer.canvas.toDataURL('image/png'));
            return;
        }
        resolve(null);
    } catch (e) {
        resolve(null);
    }
});

const dataUriToBlob = async dataUri => {
    if (!dataUri) {
        return null;
    }
    try {
        return await (await fetch(dataUri)).blob();
    } catch (e) {
        return null;
    }
};

const captureThumbnail = vm => captureThumbnailDataUri(vm).then(dataUriToBlob);

const THUMB_MAX_BYTES = 1000000;
const THUMB_MAX_WIDTH = 960;
const THUMB_MAX_HEIGHT = 720;

// The server silently ignores thumbnails over 1MB, so shrink before upload.
const prepareThumbnailBlob = async dataUri => {
    const original = await dataUriToBlob(dataUri);
    if (!original) {
        return null;
    }
    if (original.size <= THUMB_MAX_BYTES) {
        return original;
    }
    try {
        const img = await new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = reject;
            image.src = dataUri;
        });
        const scale = Math.min(1, THUMB_MAX_WIDTH / img.width, THUMB_MAX_HEIGHT / img.height);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const encode = (type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));
        const attempts = [['image/png'], ['image/jpeg', 0.85], ['image/jpeg', 0.6]];
        for (const [type, quality] of attempts) {
            const candidate = await encode(type, quality);
            if (candidate && candidate.size <= THUMB_MAX_BYTES) {
                return candidate;
            }
        }
    } catch (e) {
        return null;
    }
    return null;
};

const loadSaveTarget = async (project, replaceHistory = false) => {
    const {id, saveBase} = project;
    const {project: existing} = await getProject(id, {cache: false});
    if (!saveBaseMatches(saveBase, existing)) {
        throw Object.assign(new Error('This project was saved elsewhere after you opened it. ' +
            'Download your work before reopening the saved project.'), {code: 'head_changed'});
    }
    const prepare = !replaceHistory && existing.needsHistoryBootstrap && existing.isOwner && existing.saveRevision;
    let target = existing;
    if (prepare) {
        const prepared = await bootstrapProjectHistory(id, {expectedRevision: existing.saveRevision});
        target = {
            ...existing,
            needsHistoryBootstrap: false,
            gitHead: prepared.head,
            gitBranch: prepared.branch,
            workspaceUrl: prepared.workspaceUrl,
            saveRevision: prepared.saveRevision,
            edited: prepared.edited,
            remixBaseCommit: prepared.remixBaseCommit
        };
    }
    if (getRememberedPlatformProject() !== id) {
        throw Object.assign(new Error('The open project changed while loading history.'), {code: 'history_changed'});
    }
    rememberPlatformProject(target, {resetSaveBase: Boolean(prepare)});
    setRemoteProjectHistory(target);
    return target;
};

const startProjectHistory = async (vm, initialize) => {
    const current = getRememberedPlatformProjectState();
    if (!current || isProjectHistoryHydrated(vm)) {
        await initialize();
        return;
    }
    const target = await loadSaveTarget(current);
    if (target.workspaceUrl) {
        await ensureProjectHistoryHydrated(vm);
        return;
    }
    if (target.gitHead || target.needsHistoryBootstrap) {
        throw Object.assign(new Error('Saved history is unavailable. Try again before starting a new history.'),
            {code: 'history_unavailable'});
    }
    await initialize();
    adoptImportedProjectHistory(vm, null, target, false);
};

// Save to MistWarp first, then mirror the new version to any connections the
// user has added. Sharing remains a separate action.
const publishWorkspace = async ({
    vm, title, thumbnailBlob, changeMessage = '', commitChanges = true,
    share = false, updateOnly = false, allowLoss = true, titleForNewOnly = false, onProgress = () => {},
    useSavedHistory = false, onHistoryBackup, shareProject = publishProject, tags = [], aiDisclosure = null,
    approveHistoryReplacement = () => ''
}) => {
    const projectTitle = (title && title.trim()) || 'Untitled';

    let createdNow = false;
    let uploadedProject = false;
    let rollbackCommit = null;
    let awaitingApproval = false;
    let syncLocal = false;
    const previousProject = snapshotPlatformProject();
    let platformProject = getRememberedPlatformProjectState();
    const originalProject = platformProject;
    const wasLiveContributor = platformProject && !platformProject.isOwner && platformProject.canSaveDirectly;
    let platformId = platformProject && platformProject.id;
    const saveBase = platformProject && platformProject.saveBase;
    const importedHistory = vm && projectSession(vm).historyHydration;
    const replaceHistory = Boolean(!useSavedHistory && importedHistory && importedHistory.replaceHistory &&
        importedHistory.projectId === String(platformId));
    if (platformId) {
        platformProject = await loadSaveTarget(platformProject, replaceHistory);
        if (wasLiveContributor && !platformProject.canSaveDirectly) {
            throw new Error('Your live editing access ended. Ask the owner to approve a new session before saving.');
        }
    }

    if (useSavedHistory && (typeof onHistoryBackup !== 'function' || !platformId ||
        !saveBase || !platformProject.gitHead ||
        !(platformProject.isOwner || platformProject.canSaveDirectly) || commitChanges)) {
        throw Object.assign(new Error('The saved branch is unavailable.'), {code: 'history_unavailable'});
    }

    try {
        if (platformId && !platformProject.isOwner && !platformProject.canSaveDirectly) {
            onProgress({phase: 'register', message: 'Creating remix'});
            const remix = await remixProject(platformId, {
                ...(title && title.trim() ? {title: projectTitle} : {}),
                ...(share && aiDisclosure ? {aiDisclosure} : {})
            });
            platformId = remix.id;
            createdNow = true;
            platformProject = (await getProject(platformId, {cache: false})).project;
            setRemoteProjectHistory(platformProject);
        } else if (!platformId) {
            setRemoteProjectHistory(null);
            onProgress({phase: 'register', message: 'Creating project'});
            const scratchOrigin = getScratchOrigin();
            const payload = {title: projectTitle};
            if (scratchOrigin) payload.scratchOrigin = scratchOrigin;
            if (share && tags.length) payload.tags = tags;
            if (share && aiDisclosure) payload.aiDisclosure = aiDisclosure;
            const created = await createProject(payload);
            platformId = created.id;
            createdNow = true;
            platformProject = {
                id: platformId, isOwner: true, shared: false, uploadFeatures: created.uploadFeatures || []
            };
        }

        if (createdNow) rememberPlatformProject(platformProject, {isSameProject: true});
        let replaceApproval = '';
        if (replaceHistory) {
            if (createdNow) adoptImportedProjectHistory(vm, importedHistory.manifest, platformProject);
            onProgress({phase: 'register', message: 'Waiting for your approval'});
            awaitingApproval = true;
            replaceApproval = await approveHistoryReplacement(platformId, platformProject.saveRevision);
            awaitingApproval = false;
        }
        if (!createdNow && !titleForNewOnly && platformProject.isOwner && !updateOnly && title &&
            platformProject.title !== projectTitle) {
            await updateProject(platformId, {title: projectTitle});
            platformProject = {...platformProject, title: projectTitle};
        }

        onProgress({phase: 'package', message: 'Preparing project files'});
        const thumbnailPromise = updateOnly ? Promise.resolve(null) :
            Promise.resolve(thumbnailBlob || captureThumbnail(vm));
        await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
        const savedCloudServer = createdNow ? null : originalProject?.cloudServer;
        if (savedCloudServer) keepProjectCloudServer(vm, savedCloudServer);
        else rememberSavedCloudServer(projectCloudServer(vm));
        await recallHistorySounds(vm);
        const openFiles = withoutCloudId(vm, () => projectFiles(vm));
        const sb3Files = await compressProjectSounds(vm, openFiles, missingAssetsFinder(platformId));
        onProgress({phase: 'package', message: 'Preparing pushed history and extensions'});
        const remixBaseHead = createdNow && platformProject?.remixParent ?
            platformProject.remixBaseCommit || '' : '';
        const remoteHead = replaceHistory ? '' : platformProject.gitHead || remixBaseHead || '';
        const localHistoryComplete = !remoteHead || (!useSavedHistory && isProjectHistoryHydrated(vm));
        const sb3BlobPromise = buildSparseSb3(sb3Files, platformId)
            .catch(error => {
                if (error.code === 'project_too_large') throw error;
                return zipProjectFiles(sb3Files, () => true);
            });
        const extensionSourcesPromise = sb3BlobPromise.then(collectExtensionSources);
        const referenceStoredAssets = !commitChanges && !replaceHistory &&
            (platformProject?.uploadFeatures || []).includes('worktreeAssets');
        const leaveOutStoredAssets = (platformProject?.uploadFeatures || []).includes('historyAssets');
        const savedLogs = localHistoryComplete && remoteHead && importedHistory?.manifest?.head === remoteHead &&
            importedHistory.projectId === String(platformId) ? importedHistory.manifest.graph?.branchLogs : null;
        const baseWorkspaceUrl = platformProject.workspaceUrl;
        const mwpOptions = {
            vm,
            savedHeads: Array.isArray(savedLogs) ? savedLogs.map(entry => entry?.oids?.[0]).filter(Boolean) : [],
            sb3Files,
            replaceHistory,
            projectId: platformId,
            remixParent: platformProject && platformProject.remixParent,
            baseCommit: platformProject && platformProject.remixBaseCommit,
            remoteHead,
            branch: platformProject?.gitBranch || 'main',
            cloud: true,
            completeRefs: localHistoryComplete && (platformProject.uploadFeatures || []).includes('completeRefs'),
            shallow: !localHistoryComplete,
            loadBaseWorkspace: !localHistoryComplete && commitChanges && baseWorkspaceUrl &&
                !platformProject.uploadFeatures?.includes('projectOnlyCommit') ?
                () => fetchWorkspace(baseWorkspaceUrl) : null,
            onRollback: undo => {
                rollbackCommit = undo;
            },
            message: changeMessage.trim() || (createdNow ? 'Initial version' : 'Updated project'),
            commitChanges,
            requireChanges: commitChanges && !createdNow && !replaceHistory,
            allowLoss: allowLoss || createdNow
        };
        const mwpPromise = withHistoryWorkspace(async () => {
            if (useSavedHistory) {
                const backup = await makePortable(await zipProjectFiles(openFiles, () => true));
                const hasLocalHistory = importedHistory?.ready &&
                    importedHistory.projectId === String(mwpOptions.projectId);
                await onHistoryBackup(hasLocalHistory ?
                    await embedRepoIntoSb3Blob(backup, {strict: true}) : backup);
            }
            return createMwp({...mwpOptions, referenceStoredAssets, leaveOutStoredAssets});
        });
        const prepared = await Promise.allSettled([
            thumbnailPromise,
            mwpPromise,
            sb3BlobPromise,
            extensionSourcesPromise
        ]);
        const failed = prepared.find(result => result.status === 'rejected');
        if (failed) throw failed.reason;
        const [thumbnail, preparedMwp, sb3Blob, extensions] = prepared.map(result => result.value);
        let mwp = preparedMwp;
        const uploadId = platformId;
        const expectedHead = platformProject.gitHead || '';
        const expectedEdited = platformProject.edited;
        const expectedRevision = platformProject.saveRevision;
        onProgress({phase: 'upload', message: 'Uploading project'});
        const withStoredAssets = ({blob, leftOut}) => (commitChanges ?
            addStoredAssets(blob, sb3Files, leftOut).then(full => ({...preparedMwp, blob: full})) :
            withHistoryWorkspace(() => createMwp(mwpOptions)));
        const upload = () => uploadProject(uploadId, sb3Blob, thumbnail, (loaded, total) => {
            const percent = total > 0 ? Math.min(100, Math.floor((loaded / total) * 100)) : null;
            onProgress({
                phase: 'upload',
                message: percent !== null && percent >= 100 ? 'Processing on server' :
                    percent === null ? 'Uploading project' : `Uploading ${percent}%`,
                loaded,
                total
            });
        }, {workspace: mwp.blob,
            git: mwp.manifest,
            replaceHistory,
            replaceApproval,
            extensions,
            expectedHead,
            expectedEdited,
            expectedRevision});
        let uploaded;
        try {
            uploaded = await upload();
        } catch (e) {
            const isPartial = referenceStoredAssets || preparedMwp.leftOut?.size;
            if (!isPartial || e.code !== 'worktree_assets_unavailable') throw e;
            mwp = await withStoredAssets(preparedMwp);
            uploaded = await upload();
        }
        uploadedProject = true;
        rollbackCommit = null;
        if (createdNow) keepPackagerSettings(vm, platformProject.id);
        platformProject = {...platformProject,
            saveRevision: uploaded?.project?.saveRevision,
            projectJsonUrl: uploaded?.projectJsonUrl || platformProject.projectJsonUrl,
            ...(uploaded && uploaded.project),
            gitHead: uploaded?.project?.gitHead || mwp.manifest.head,
            gitBranch: uploaded?.project?.gitBranch || mwp.manifest.branch,
            cloudServer: projectCloudServer(vm)
        };
        rememberPlatformProject(platformProject, {resetSaveBase: true});
        projectSession(vm).pendingDiskOverwrite = false;
        if (projectSession(vm).isReplacedByFile) {
            projectSession(vm).isReplacedByFile = false;
            announceProject(true);
        }
        syncLocal = localHistoryComplete && !mwp.shallow && platformProject.gitHead === mwp.manifest.head &&
            (!mwp.manifest.branch || platformProject.gitBranch === mwp.manifest.branch);
        if (syncLocal) {
            adoptImportedProjectHistory(vm, mwp.manifest, platformProject, false);
        } else {
            projectSession(vm).historyHydration = null;
            setRemoteProjectHistory(platformProject);
        }
        if (updateOnly) setSaveFeedback(vm, 'cloud');
        onProgress({phase: 'finish', message: 'Updating pushed history'});
        try {
            await preloadProjectHistory(vm, {force: true});
        } catch (e) {
            console.warn('Could not refresh project history after saving', e);
        }
    } catch (e) {
        if (rollbackCommit) {
            try {
                await withHistoryWorkspace(rollbackCommit);
            } catch (rollbackError) {
                console.warn('Could not undo the pending commit', rollbackError);
            }
        }
        const keepCreated = awaitingApproval || e.code === 'upload_processing_timeout';
        if (createdNow && !uploadedProject && keepCreated) {
            e.createdProjectId = platformId;
        }
        if (createdNow && !uploadedProject && !keepCreated) {
            try {
                await deleteProject(platformId);
            } catch (_) {
                // best-effort cleanup
            }
            restorePlatformProject(previousProject, {isSameProject: true});
            setRemoteProjectHistory(originalProject);
            if (replaceHistory) projectSession(vm).historyHydration = importedHistory;
        }
        throw e;
    }

    if (createdNow) rememberScratchOrigin(null);
    const remoteWarnings = [];
    if (syncLocal) {
        try {
            const remoteSync = await syncConfiguredRemotes({vm, onProgress});
            remoteWarnings.push(...remoteSync.filter(remote => !remote.ok));
        } catch (error) {
            remoteWarnings.push({name: 'Git', ok: false, error: error.message || String(error)});
        }
    }

    let shared = Boolean(platformProject && platformProject.shared);
    let shareRetry = null;
    if (share && createdNow && !shared && platformProject.isOwner && !isStudentSession()) {
        onProgress({phase: 'publish', message: 'Sharing'});
        try {
            await shareProject(platformId);
            shared = true;
        } catch {
            shareRetry = saveBaseFor(platformProject);
        }
    }
    rememberPlatformProject({...platformProject, id: platformId, shared});

    try {
        const withHash = new URL(window.location.href);
        withHash.hash = `mw-${platformId}`;
        withHash.searchParams.delete('starter');
        withHash.searchParams.delete('restore');
        window.history.replaceState(null, '', withHash);
    } catch (e) {
        // ignore
    }

    enableAfterCloudSave();
    setSaveFeedback(vm, 'cloud');
    trackDaily('project_saved', {variant: 'cloud'});

    const vanitySlug = platformProject && typeof platformProject.vanitySlug === 'string' ?
        platformProject.vanitySlug.trim() : '';
    const projectLink = /^[A-Za-z0-9-]{3,40}$/.test(vanitySlug) ?
        `/p/${encodeURIComponent(vanitySlug)}` : `/project/${platformId}`;
    return {id: platformId, url: projectLink, shared, remoteWarnings, ...(shareRetry ? {shareRetry} : {})};
};

const shareSavedProject = ({
    vm, saved, aiDisclosure = null, shareProject = publishProject
}) => withProjectOperation(vm, async () => {
    if (!saved?.id || saved.id !== getRememberedPlatformProject() || isStudentSession()) {
        throw new Error('Open your saved project before sharing it.');
    }
    const {project} = await getProject(saved.id, {cache: false});
    if (!project.isOwner || project.id !== saved.id || getRememberedPlatformProject() !== saved.id) {
        throw new Error('Open your saved project before sharing it.');
    }
    if (saved.shareRetry && !saveBaseMatches(saved.shareRetry, project)) {
        throw Object.assign(new Error('The saved project changed. Review the latest copy before sharing.'), {
            code: 'head_changed'
        });
    }
    if (!project.shared) await shareProject(saved.id, aiDisclosure);
    rememberPlatformProject({...project, shared: true});
    return {...saved, shared: true, shareRetry: null};
});

// Save feedback ('uploading' -> 'cloud' | 'cloudFailed') drives the menu bar
// save status for every upload: Ctrl+S, autosave and the save window.
const publishToMistWarp = options => withProjectOperation(options.vm, async () => {
    setSaveFeedback(options.vm, 'uploading');
    try {
        return await publishWorkspace(options);
    } catch (e) {
        setSaveFeedback(options.vm, 'cloudFailed');
        reportActionableError(e, {context: 'save'});
        throw e;
    }
});

export {
    snapshotPlatformProject,
    restorePlatformProject,
    publishToMistWarp,
    shareSavedProject,
    startProjectHistory,
    captureThumbnail,
    captureThumbnailDataUri,
    prepareThumbnailBlob,
    rememberPlatformProject,
    rememberSavedCloudServer,
    getRememberedPlatformProject,
    getRememberedPlatformProjectState,
    getMistWarpAction,
    rememberScratchOrigin,
    getScratchOrigin
};
