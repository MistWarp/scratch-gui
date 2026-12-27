import JSZip from '@turbowarp/jszip';
import md5 from 'js-md5';
import {hasRotur} from './rotur/availability.js';
import {isStudentSession} from './rotur/student-flag.js';
import {loadCloudIdentity, withOwnCloudIdentity} from '../modules/cloud-server';
import {loadProjectMetadata} from '../modules/project-metadata';
import {isLockedPage} from '../modules/extension-trust';
import {
    STAYED_IN_PROJECT, createLockedEditorHost, createLockedGuest, guestSettings, isPreviewGuest,
    prepareNextEditor, resetOptionChanges
} from '../modules/locked-editor';
import {setSearchParams} from './utils/navigation';

const COMPRESSED = /\.(?:json|svg|ttf|otf)$/;
const ZIP_DATE = new Date(1591657163000);

const SOURCE_WAIT = 15000;

const zipFiles = (files, compress = true) => {
    const zip = new JSZip();
    for (const [name, data] of Object.entries(files)) {
        zip.file(name, data, {date: ZIP_DATE, compression: compress && COMPRESSED.test(name) ? 'DEFLATE' : 'STORE'});
    }
    return zip;
};

const withOwnCloud = (vm, files) => {
    const saved = new TextDecoder().decode(files['project.json']);
    const own = withOwnCloudIdentity(vm, saved);
    return own === saved ? files : {...files, 'project.json': new TextEncoder().encode(own)};
};

const readSource = async address => {
    const response = await fetch(address, {credentials: 'omit', signal: AbortSignal.timeout?.(SOURCE_WAIT)});
    return response.ok ? response.text() : null;
};

const hosts = new WeakMap();
const storedOptions = new WeakMap();
const frameOptionsOf = vm => storedOptions.get(vm);
let currentHost = null;

const lockedEditor = vm => {
    let host = hosts.get(vm);
    if (!host) {
        host = createLockedEditorHost({
            vm,
            md5,
            readSource,
            prepareFrame: prepareNextEditor,
            onProjectInfo: ({meta, width, height, theme, options}) => {
                const initial = resetOptionChanges(location);
                if (initial) setSearchParams(initial);
                loadProjectMetadata(vm, meta);
                loadCloudIdentity(vm, meta.cloudId);
                storedOptions.set(vm, {mistwarpTheme: theme});
                vm.setStageSize(width, height);
                vm.setFramerate(options.framerate);
                vm.setInterpolation(options.interpolation);
                vm.setCompilerOptions(options.compilerOptions);
                vm.setRuntimeOptions(options.runtimeOptions);
                vm.emit('UseHighQualityRenderChanged', options.highQualityPen);
            },
            zip: files => zipFiles(withOwnCloud(vm, files), false).generateAsync({type: 'arraybuffer'})
        });
        hosts.set(vm, host);
        currentHost = host;
    }
    return host;
};

const knownHost = vm => (vm && hosts.get(vm)) || null;

let guest;

const lockedGuest = () => {
    if (typeof guest === 'undefined') {
        guest = typeof window !== 'undefined' && guestSettings() ? createLockedGuest() : null;
    }
    return guest;
};

const isExtensionPreview = () => Boolean(lockedGuest()) && isPreviewGuest();

const canLockEditor = () => typeof window !== 'undefined' && window.top === window && !isLockedPage() && hasRotur() &&
    !isStudentSession();

const runsUnsandboxed = () => isLockedPage() || canLockEditor();

const isLocked = vm => Boolean(knownHost(vm)?.isLocked());

const opensInFrame = vm => Boolean(knownHost(vm)?.getState().direct);

const projectIdentity = vm => {
    const host = knownHost(vm);
    return host?.getState().direct ? host.projectIdentity() : vm?.runtime?.getTargetForStage?.();
};

const hasOpenProject = vm => {
    const state = knownHost(vm)?.getState();
    return state?.direct ? state.phase === 'open' || state.phase === 'stopped' : Boolean(vm.runtime?.targets?.length);
};

const canDownloadProject = vm => {
    const host = knownHost(vm);
    if (!host?.getState().direct) return hasOpenProject(vm);
    return host.hasCopy();
};

const backupTime = vm => (opensInFrame(vm) ? knownHost(vm).copyTime() : null);

const backupsSaved = vm => knownHost(vm)?.backupsSaved() || 0;

const backupCopy = vm => {
    const host = knownHost(vm);
    if (!host?.getState().direct || !host.hasCopy()) return null;
    return host.hasLatestCopy() ? 'current' : 'stale';
};

const refreshProject = async vm => {
    await knownHost(vm)?.refresh();
};

const isStayedInProjectError = error => error?.code === STAYED_IN_PROJECT;

const prepareProjectSave = async vm => {
    const host = knownHost(vm);
    if (!host) return false;
    try {
        return (await host.prepareSave()) === 'backup';
    } catch (error) {
        if (isStayedInProjectError(error)) error.name = 'AbortError';
        throw error;
    }
};

const settleProject = async vm => {
    await knownHost(vm)?.settle();
};

const originalBackup = vm => knownHost(vm)?.restoreOriginal();

const pauseProject = vm => knownHost(vm)?.pause() || (() => {});

const keepSizeAnswer = vm => knownHost(vm)?.keepSizeAnswer() || (() => {});

const onceRefreshed = (vm, listener) => {
    const host = knownHost(vm);
    if (host?.getState().phase !== 'open') return;
    const stop = host.onRefreshed(() => {
        stop();
        listener();
    });
};

const onFrameClosed = (vm, listener) => {
    const host = lockedEditor(vm);
    let isOpen = host.getState().phase === 'open';
    return host.subscribe(() => {
        const wasOpen = isOpen;
        isOpen = host.getState().phase === 'open';
        if (wasOpen && !isOpen) listener();
    });
};

const unappliedInFrame = () => (currentHost?.isLocked() ? currentHost.getState().guest.unapplied : null);

const lockedFiles = vm => {
    const files = knownHost(vm)?.files();
    return files ? withOwnCloud(vm, files) : null;
};

const projectFiles = vm => lockedFiles(vm) || vm.saveProjectSb3DontZip();

const zipProjectCopy = (vm, type) => {
    const files = lockedFiles(vm);
    if (!files) return vm.saveProjectSb3(type);
    return zipFiles(files).generateAsync({type: type || 'blob', mimeType: 'application/x.scratch.sb3'});
};

const projectZip = async (vm, type) => {
    if (!isLocked(vm)) return vm.saveProjectSb3(type);
    await refreshProject(vm);
    return zipProjectCopy(vm, type);
};

const downloadProjectZip = async (vm, type) => {
    if (!isLocked(vm)) return vm.saveProjectSb3(type);
    await prepareProjectSave(vm);
    return zipProjectCopy(vm, type);
};

const projectZipStream = vm => {
    const files = lockedFiles(vm);
    if (!files) return vm.saveProjectSb3Stream();
    return zipFiles(files).generateInternalStream({type: 'arraybuffer', mimeType: 'application/x.scratch.sb3'});
};

const projectAssets = vm => {
    const files = knownHost(vm)?.files();
    if (!files) return vm.assets || [];
    return Object.entries(files)
        .filter(([name]) => name !== 'project.json')
        .map(([name, data]) => ({data, assetId: name.split('.')[0], dataFormat: name.split('.').pop()}));
};

const projectJsonOf = vm => {
    const files = knownHost(vm)?.files();
    return files ? JSON.parse(new TextDecoder().decode(files['project.json'])) : null;
};

const projectPicture = vm => knownHost(vm)?.picture() || null;

const runInProject = (vm, command, value) => Boolean(knownHost(vm)?.run(command, value));

export {
    readSource,
    frameOptionsOf,
    hasOpenProject,
    backupCopy,
    backupsSaved,
    backupTime,
    canDownloadProject,
    downloadProjectZip,
    canLockEditor,
    isExtensionPreview,
    isLocked,
    isStayedInProjectError,
    keepSizeAnswer,
    lockedEditor,
    lockedGuest,
    onFrameClosed,
    opensInFrame,
    originalBackup,
    onceRefreshed,
    pauseProject,
    prepareProjectSave,
    projectAssets,
    projectFiles,
    projectIdentity,
    projectJsonOf,
    projectPicture,
    projectZip,
    projectZipStream,
    refreshProject,
    runInProject,
    runsUnsandboxed,
    settleProject,
    unappliedInFrame,
    zipProjectCopy
};
