import JSZip from '@turbowarp/jszip';
import md5 from 'js-md5';
import {hasRotur} from './rotur/availability.js';
import {isStudentSession} from './rotur/student-flag.js';
import {isLockedPage} from '../modules/extension-trust';
import {createLockedEditorHost, createLockedGuest, guestSettings} from '../modules/locked-editor';

const COMPRESSED = /\.(?:json|svg|ttf|otf)$/;
const ZIP_DATE = new Date(1591657163000);

const zipFiles = files => {
    const zip = new JSZip();
    for (const [name, data] of Object.entries(files)) {
        zip.file(name, data, {date: ZIP_DATE, compression: COMPRESSED.test(name) ? 'DEFLATE' : 'STORE'});
    }
    return zip;
};

const hosts = new WeakMap();

const lockedEditor = vm => {
    let host = hosts.get(vm);
    if (!host) {
        host = createLockedEditorHost({
            vm,
            md5,
            zip: files => zipFiles(files).generateAsync({type: 'arraybuffer'})
        });
        hosts.set(vm, host);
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

const canLockEditor = () => typeof window !== 'undefined' && window.top === window && !isLockedPage() && hasRotur() &&
    !isStudentSession();

const isLocked = vm => Boolean(knownHost(vm)?.isLocked());

const refreshProject = async vm => {
    await knownHost(vm)?.refresh();
};

const settleProject = async vm => {
    await knownHost(vm)?.settle();
};

const projectFiles = vm => knownHost(vm)?.files() || vm.saveProjectSb3DontZip();

const lockedZip = async (vm, type) => {
    await refreshProject(vm);
    const files = knownHost(vm)?.files();
    if (!files) return vm.saveProjectSb3(type);
    return zipFiles(files).generateAsync({type: type || 'blob', mimeType: 'application/x.scratch.sb3'});
};

const projectZip = (vm, type) => (isLocked(vm) ? lockedZip(vm, type) : vm.saveProjectSb3(type));

const projectZipStream = vm => {
    const files = knownHost(vm)?.files();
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
    canLockEditor,
    isLocked,
    lockedEditor,
    lockedGuest,
    projectAssets,
    projectFiles,
    projectJsonOf,
    projectPicture,
    projectZip,
    projectZipStream,
    refreshProject,
    runInProject,
    settleProject
};
