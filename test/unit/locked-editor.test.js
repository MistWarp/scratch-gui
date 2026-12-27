import JSZip from '@turbowarp/jszip';

import {
    canDownloadProject, lockedEditor, projectAssets, projectFiles, projectJsonOf, projectPicture, projectZip,
    projectZipStream, runInProject
} from '../../src/lib/locked-editor.js';
import {executeShortcut, initialize, dispose} from '../../src/lib/shortcuts/event-router.js';
import {
    installCloudIdentity, keepProjectCloudServer, projectCloudId, withoutCloudId
} from '../../src/modules/cloud-server';
import {installProjectMetadata} from '../../src/modules/project-metadata';
import {getEditorProjectData} from '../../src/packager/editor-project.js';

const bytes = value => Uint8Array.from(new TextEncoder().encode(value));

const makeVM = () => ({
    addLoadProjectInterceptor: jest.fn(),
    assets: [{assetId: 'outer', data: bytes('x')}],
    greenFlag: jest.fn(),
    runtime: {},
    saveProjectSb3: jest.fn(() => Promise.resolve('outer zip')),
    saveProjectSb3DontZip: jest.fn(() => ({'project.json': bytes('outer')})),
    saveProjectSb3Stream: jest.fn(() => 'outer stream'),
    stopAll: jest.fn()
});

const project = {
    targets: [{
        isStage: true,
        variables: {a: ['score', 0], b: ['☁ best', 0, true]},
        comments: {c: {text: 'note'}}
    }],
    extensions: ['music', 'evalplus'],
    extensionURLs: {evalplus: 'https://extensions.mistium.com/featured/EvalPlus.js'}
};

const lock = vm => {
    const editor = lockedEditor(vm);
    const files = {'project.json': bytes(JSON.stringify(project)), [`${'a'.repeat(32)}.png`]: bytes('png')};
    editor.isLocked = () => true;
    editor.refresh = jest.fn(() => Promise.resolve());
    editor.files = () => files;
    editor.picture = () => 'data:image/png;base64,AAAA';
    editor.run = jest.fn(() => true);
    return {editor, files};
};

describe('reading the open project', () => {
    test('an ordinary project comes straight from the editor', async () => {
        const vm = makeVM();
        expect(projectFiles(vm)).toEqual({'project.json': bytes('outer')});
        expect(projectAssets(vm)).toBe(vm.assets);
        expect(projectZipStream(vm)).toBe('outer stream');
        expect(projectJsonOf(vm)).toBeNull();
        expect(projectPicture(vm)).toBeNull();
        await expect(projectZip(vm, 'blob')).resolves.toBe('outer zip');
        expect(runInProject(vm, 'shortcut', 'greenFlag')).toBe(false);
    });

    test('a locked project comes from its latest copy', async () => {
        const vm = makeVM();
        const {editor, files} = lock(vm);
        expect(projectFiles(vm)).toBe(files);
        expect(projectAssets(vm)).toEqual([{assetId: 'a'.repeat(32), dataFormat: 'png', data: bytes('png')}]);
        const zip = await JSZip.loadAsync(await projectZip(vm, 'uint8array'));
        expect(editor.refresh).toHaveBeenCalled();
        expect(Object.keys(zip.files).sort()).toEqual([`${'a'.repeat(32)}.png`, 'project.json']);
        expect(JSON.parse(await zip.file('project.json').async('string'))).toEqual(project);
        expect(vm.saveProjectSb3).not.toHaveBeenCalled();
    });

    test('crash recovery offers the retained project and never an empty outer file', async () => {
        const vm = makeVM();
        const editor = lockedEditor(vm);
        editor.isolate();
        expect(canDownloadProject(vm)).toBe(false);
        const state = editor.getState();
        editor.getState = () => ({...state, phase: 'stopped'});
        expect(canDownloadProject(vm)).toBe(false);
        await expect(projectZip(vm, 'uint8array')).rejects.toThrow();
        const {files} = lock(vm);
        editor.hasCopy = () => true;
        expect(canDownloadProject(vm)).toBe(true);
        const zip = await JSZip.loadAsync(await projectZip(vm, 'uint8array'));
        expect(await zip.file('project.json').async('uint8array')).toEqual(files['project.json']);
        expect(vm.saveProjectSb3).not.toHaveBeenCalled();
    });

    test('the packager reads a locked project from its latest copy', () => {
        const vm = makeVM();
        lock(vm);
        expect(getEditorProjectData(vm, 'Game').project.analysis).toEqual({
            stageVariables: [{name: 'score', isCloud: false}, {name: '☁ best', isCloud: true}],
            stageComments: ['note'],
            extensions: ['https://extensions.mistium.com/featured/EvalPlus.js'],
            usesSteamworks: false,
            usesMusic: true
        });
    });
});

describe('the cloud server of a locked project', () => {
    const open = (meta, framed = meta) => {
        const vm = makeVM();
        const handlers = new Map();
        vm.registerProjectMetadata = (key, handler) => handlers.set(key, handler);
        installProjectMetadata(vm);
        installCloudIdentity(vm);
        handlers.forEach((handler, key) => handler.deserialize?.(meta[key], {...meta}));
        const {files} = lock(vm);
        files['project.json'] = bytes(JSON.stringify({...project, meta: {agent: 'frame', ...framed}}));
        return vm;
    };
    const metaOf = files => JSON.parse(new TextDecoder().decode(files['project.json'])).meta;
    const marked = {cloudServer: 'mistwarp', cloudId: 'a'.repeat(20)};

    test('a project that kept its server and ID is left as it is', () => {
        const vm = open(marked);
        expect(projectFiles(vm)).toBe(lockedEditor(vm).files());
        expect(metaOf(projectFiles(vm))).toEqual({agent: 'frame', ...marked});
    });

    test('publishing leaves the ID out', () => {
        const vm = open(marked);
        const published = withoutCloudId(vm, () => projectFiles(vm));
        expect(metaOf(published)).toEqual({agent: 'frame', cloudServer: 'mistwarp'});
        expect(Object.keys(published)).toEqual(Object.keys(lockedEditor(vm).files()));
    });

    test('code in the project cannot change its server or take another ID', async () => {
        expect(metaOf(projectFiles(open({}, marked)))).toEqual({agent: 'frame'});
        const vm = open(marked, {cloudId: 'b'.repeat(20)});
        const zip = await JSZip.loadAsync(await projectZip(vm, 'uint8array'));
        expect(JSON.parse(await zip.file('project.json').async('string')).meta).toEqual({agent: 'frame', ...marked});
        expect(projectCloudId(vm)).toBe(marked.cloudId);
    });

    test('a saved project keeps the server it was saved with', () => {
        const vm = open(marked);
        keepProjectCloudServer(vm, 'turbowarp');
        expect(metaOf(projectFiles(vm))).toEqual({agent: 'frame'});
    });
});

describe('shortcuts while a project is locked', () => {
    afterEach(() => dispose());

    test('project shortcuts run inside, and saving stays outside', () => {
        const vm = makeVM();
        const {editor} = lock(vm);
        const saveSmart = jest.fn();
        initialize({}, vm, {saveSmart});
        executeShortcut({id: 'greenFlag', actionType: 'vm', action: 'greenFlag'});
        expect(editor.run).toHaveBeenCalledWith('shortcut', 'greenFlag');
        expect(vm.greenFlag).not.toHaveBeenCalled();
        editor.run.mockClear();
        executeShortcut({id: 'save', actionType: 'callback', action: 'saveSmart'});
        expect(saveSmart).toHaveBeenCalled();
        expect(editor.run).not.toHaveBeenCalled();
    });
});
