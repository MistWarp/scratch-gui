import JSZip from '@turbowarp/jszip';
import md5 from 'js-md5';
import {hasRotur} from './rotur/availability.js';
import {isStudentSession} from './rotur/student-flag.js';
import {withOwnCloudIdentity} from '../modules/cloud-server';
import {isLockedPage} from '../modules/extension-trust';
import {
    STAYED_IN_PROJECT, createLockedEditorHost, createLockedGuest, guestSettings, isPreviewGuest
} from '../modules/locked-editor';

const COMPRESSED = /\.(?:json|svg|ttf|otf)$/;
const ZIP_DATE = new Date(1591657163000);

const SOURCE_WAIT = 15000;

const zipFiles = files => {
    const zip = new JSZip();
    for (const [name, data] of Object.entries(files)) {
        zip.file(name, data, {date: ZIP_DATE, compression: COMPRESSED.test(name) ? 'DEFLATE' : 'STORE'});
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
let currentHost = null;

const lockedEditor = vm => {
    let host = hosts.get(vm);
    if (!host) {
        host = createLockedEditorHost({
            vm,
            md5,
            readSource,
            zip: files => zipFiles(withOwnCloud(vm, files)).generateAsync({type: 'arraybuffer'})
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

const refreshProject = async vm => {
    await knownHost(vm)?.refresh();
};

const settleProject = async vm => {
    await knownHost(vm)?.settle();
};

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

const isStayedInProjectError = error => error?.code === STAYED_IN_PROJECT;

const unappliedInFrame = () => (currentHost?.isLocked() ? currentHost.getState().guest.unapplied : null);

const lockedFiles = vm => {
    const files = knownHost(vm)?.files();
    return files ? withOwnCloud(vm, files) : null;
};

const projectFiles = vm => lockedFiles(vm) || vm.saveProjectSb3DontZip();

const lockedZip = async (vm, type) => {
    await refreshProject(vm);
    const files = lockedFiles(vm);
    if (!files) return vm.saveProjectSb3(type);
    return zipFiles(files).generateAsync({type: type || 'blob', mimeType: 'application/x.scratch.sb3'});
};

const projectZip = (vm, type) => (isLocked(vm) ? lockedZip(vm, type) : vm.saveProjectSb3(type));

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
    canLockEditor,
    isExtensionPreview,
    isLocked,
    isStayedInProjectError,
    keepSizeAnswer,
    lockedEditor,
    lockedGuest,
    onFrameClosed,
    onceRefreshed,
    pauseProject,
    projectAssets,
    projectFiles,
    projectJsonOf,
    projectPicture,
    projectZip,
    projectZipStream,
    refreshProject,
    runInProject,
    runsUnsandboxed,
    settleProject,
    unappliedInFrame
};
