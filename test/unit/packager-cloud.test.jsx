import React from 'react';
import {mount} from 'enzyme';
import {act} from 'react-dom/test-utils';
import PackagerWindow from '../../src/containers/packager.jsx';
import {exportProject} from '../../src/packager/export-project';
import {installProjectMetadata} from '../../src/modules/project-metadata';
import {
    MISTWARP_CLOUD_HOST, NEW_PROJECT_META, TURBOWARP_CLOUD_HOST, installCloudIdentity, keepPackagerSettings,
    keepingCloudIdentity, projectCloudServer
} from '../../src/modules/cloud-server';
import {getRememberedPlatformProjectState} from '../../src/lib/community/publish';

jest.mock('../../src/containers/windowed-modal.jsx', () => ({children}) => <div>{children}</div>);
jest.mock('../../src/packager/packager/large-assets', () => ({}));
jest.mock('virtual:packager-runtime', () => ({buildId: 'test'}), {virtual: true});
jest.mock('../../src/packager/packager/web/cache', () => ({}));
jest.mock('../../src/packager/export-project', () => ({exportProject: jest.fn()}));
jest.mock('../../src/packager/settings/download-url', () => jest.fn());
jest.mock('../../src/lib/community/publish', () => ({getRememberedPlatformProjectState: jest.fn()}));

const makeVM = meta => {
    const handlers = [];
    const vm = {
        runtime: {getTargetForStage: () => ({variables: {a: {name: '☁ score', isCloud: true}}, comments: {}})},
        extensionManager: {getExtensionURLs: () => ({}), isExtensionLoaded: () => false},
        registerProjectMetadata: (key, handler) => handlers.push([key, handler])
    };
    installProjectMetadata(vm);
    installCloudIdentity(vm);
    vm.load = next => {
        for (const [key, handler] of handlers) if (handler.deserialize) handler.deserialize(next[key], next);
    };
    vm.load({...meta});
    return vm;
};

let wrapper;
const open = ({meta = NEW_PROJECT_META, project = null, title = 'Game', vm = makeVM(meta)} = {}) => {
    if (wrapper) wrapper.unmount();
    getRememberedPlatformProjectState.mockReturnValue(project);
    wrapper = mount(<PackagerWindow
        vm={vm}
        projectTitle={title}
        confirm={() => Promise.resolve(true)}
        onClose={() => {}}
    />);
    const advanced = wrapper.find('button').filterWhere(button => button.text() === 'Advanced');
    advanced.simulate('click');
    return wrapper;
};
const sharing = () => wrapper.find('CloudSharing');
const choose = value => {
    const {onChange} = sharing().find('SelectMenu')
        .props();
    act(() => onChange(value));
    wrapper.update();
};
const cloud = () => wrapper.state('options').cloudVariables;
const mine = {id: 'p1', isOwner: true, visibility: 'public'};

beforeEach(() => {
    localStorage.clear();
    global.URL.createObjectURL = () => 'blob:test';
    global.URL.revokeObjectURL = () => {};
    exportProject.mockResolvedValue({filename: 'Game.html', blob: new Blob([''])});
});
afterEach(() => {
    if (wrapper) wrapper.unmount();
    wrapper = null;
});

test('a published project shares values with its page, on the server it already uses', () => {
    open({project: mine});
    expect(cloud()).toMatchObject({cloudHost: MISTWARP_CLOUD_HOST, projectId: 'p1'});
    expect(sharing().text()).toContain('share values with everyone playing on the project page');
    expect(sharing().text()).not.toContain('Did you package this project before?');
    expect(sharing().text()).toContain('connects to cloud.mistwarp.org. Mention this');
    open({project: {...mine, id: 'p2'}, meta: {}});
    expect(cloud()).toMatchObject({cloudHost: TURBOWARP_CLOUD_HOST, projectId: 'p2'});
    expect(sharing().text()).toContain('Those copies used the ID "editor-Game"');
    choose('');
    expect(cloud().projectId).toBe('');
});

test('new projects with the same title never share an ID or settings', async () => {
    open();
    const first = cloud().projectId;
    expect(first).toMatch(/^packaged-[a-z0-9]{20}$/);
    choose('');
    await wrapper.instance().run(false);
    open();
    expect(cloud().projectId).toMatch(/^packaged-/);
    expect(cloud().projectId).not.toBe(first);
});

test('someone else\'s project gets one ID that stays for the next version', async () => {
    const project = {...mine, id: 'p3', isOwner: false};
    open({project});
    const first = cloud().projectId;
    expect(first).toMatch(/^packaged-[a-z0-9]{20}$/);
    await wrapper.instance().run(false);
    open({project});
    expect(cloud().projectId).toBe(first);
});

test('an ID in settings saved before this change is kept, with its server', () => {
    localStorage.setItem('PackagerOptions.editor-Game', JSON.stringify({
        projectId: 'my-game', framerate: 60, cloudVariables: {cloudHost: 'wss://example.net'}
    }));
    open({project: mine, meta: {}});
    expect(wrapper.state('options')).toMatchObject({projectId: 'my-game', framerate: 60});
    expect(cloud()).toMatchObject({cloudHost: 'wss://example.net', projectId: ''});
    open({project: mine});
    expect(wrapper.state('options').projectId).toBe('editor-Game');
});

test('publishing or unlisting a project changes only what was never chosen', () => {
    const project = {...mine, id: 'p4'};
    open({project});
    wrapper.instance().editOptions(draft => {
        draft.framerate = 60;
    });
    open({project: {...project, visibility: 'unlisted'}});
    expect(cloud().projectId).toBe('packaged-p4');
    expect(wrapper.state('options').framerate).toBe(60);
    choose('p4');
    expect(sharing().text()).toContain('Your project is unlisted');
    open({project: {...project, visibility: 'unlisted'}});
    expect(cloud().projectId).toBe('p4');
});

test('importing another project\'s settings does not import who it shares values with', async () => {
    open({project: mine});
    await wrapper.instance().importSettings({
        text: () => Promise.resolve(JSON.stringify({framerate: 60, cloudVariables: {projectId: 'packaged-other'}}))
    });
    expect(wrapper.state('options').framerate).toBe(60);
    expect(cloud().projectId).toBe('p1');
});

const edit = change => wrapper.instance().editOptions(change);
const importSettings = settings => wrapper.instance().importSettings({
    text: () => Promise.resolve(JSON.stringify(settings))
});

test('renaming a project changes neither its ID nor its other settings', () => {
    for (const project of [null, {...mine, id: 'p5'}]) {
        const vm = makeVM(NEW_PROJECT_META);
        open({project, vm, title: 'Old'});
        const before = cloud().projectId;
        edit(draft => {
            draft.framerate = 60;
        });
        open({project, vm, title: 'New'});
        expect(cloud().projectId).toBe(before);
        expect(wrapper.state('options')).toMatchObject({
            projectId: 'editor-New', framerate: 60, app: {windowTitle: 'New'}
        });
    }
});

test('imported settings bring an ID only when somebody typed it', async () => {
    const project = {...mine, id: 'p6'};
    open({project});
    await importSettings({projectId: 'editor-Other', cloudVariables: {cloudHost: TURBOWARP_CLOUD_HOST}});
    expect(cloud()).toMatchObject({cloudHost: MISTWARP_CLOUD_HOST, projectId: 'p6'});
    open({project});
    expect(cloud()).toMatchObject({cloudHost: MISTWARP_CLOUD_HOST, projectId: 'p6'});
    await importSettings({projectId: 'my-game', cloudVariables: {cloudHost: TURBOWARP_CLOUD_HOST}});
    open({project});
    expect(wrapper.state('options').projectId).toBe('my-game');
    expect(cloud()).toMatchObject({cloudHost: TURBOWARP_CLOUD_HOST, projectId: ''});
});

test('a typed ID is used at once, and a reset lasts', () => {
    const project = {...mine, id: 'p7'};
    open({project});
    edit(draft => {
        draft.projectId = 'my-game';
    });
    expect(cloud().projectId).toBe('');
    open({project});
    expect(cloud().projectId).toBe('');
    wrapper.instance().resetOptions(['projectId', 'cloudVariables']);
    expect(cloud().projectId).toBe('p7');
    open({project});
    expect(cloud().projectId).toBe('p7');
});

test('a server chosen before this change keeps the ID used with it', () => {
    localStorage.setItem('PackagerOptions.editor-Server', '{"cloudVariables": {"cloudHost": "wss://example.net"}}');
    open({project: {...mine, id: 'p8'}, meta: {}, title: 'Server'});
    expect(cloud()).toMatchObject({cloudHost: 'wss://example.net', projectId: ''});
});

test('publishing keeps the settings and any server or ID that was chosen', () => {
    const vm = makeVM(NEW_PROJECT_META);
    open({vm});
    const unpublished = cloud().projectId;
    edit(draft => {
        draft.framerate = 60;
    });
    open({vm, project: {...mine, id: 'p9'}});
    expect(wrapper.state('options').framerate).toBe(60);
    expect(cloud().projectId).toBe('p9');
    open({vm});
    edit(draft => {
        draft.cloudVariables.cloudHost = 'wss://example.net';
    });
    open({vm, project: {...mine, id: 'p10'}});
    expect(cloud()).toMatchObject({cloudHost: 'wss://example.net', projectId: unpublished});
    const select = sharing().find('SelectMenu');
    expect(select.prop('value')).toBe(unpublished);
});

test('a choice made for one project is not inherited by another with its title', () => {
    open({meta: {}, title: 'Same'});
    const {model} = sharing().props();
    choose(model.cloud.separate);
    open({meta: {}, title: 'Same', project: {...mine, id: 'p11'}});
    expect(cloud().projectId).toBe('p11');
});

test('loading another version of a project keeps its server and ID', async () => {
    const vm = makeVM(NEW_PROJECT_META);
    open({vm});
    const before = cloud();
    await keepingCloudIdentity(vm, () => {
        vm.load({semver: '3.0.0'});
        expect(projectCloudServer(vm)).toBe('mistwarp');
        return Promise.resolve();
    });
    open({vm});
    expect(cloud()).toEqual(before);
    open({project: {...mine, id: 'p12', cloudServer: 'mistwarp'}, meta: {}});
    expect(cloud()).toMatchObject({cloudHost: MISTWARP_CLOUD_HOST, projectId: 'p12'});
});

test('settings survive publishing even when the packager is opened much later', () => {
    const vm = makeVM(NEW_PROJECT_META);
    open({vm, title: 'Later'});
    const unpublished = cloud().projectId;
    edit(draft => {
        draft.framerate = 60;
        draft.cloudVariables.cloudHost = 'wss://example.net';
    });
    keepPackagerSettings(vm, 'p13');
    const project = {...mine, id: 'p13'};
    for (let time = 0; time < 2; time++) {
        open({project, title: 'Later'});
        expect(wrapper.state('options').framerate).toBe(60);
        expect(cloud()).toMatchObject({cloudHost: 'wss://example.net', projectId: unpublished});
        edit(draft => {
            draft.turbo = true;
        });
    }
});

test('publishing with a typed ID keeps it, and without one starts sharing with the page', () => {
    for (const [id, projectId, expected] of [['p14', 'my-game', ''], ['p15', null, 'p15']]) {
        const vm = makeVM(NEW_PROJECT_META);
        open({vm});
        edit(draft => {
            draft.framerate = 60;
            if (projectId) draft.projectId = projectId;
        });
        keepPackagerSettings(vm, id);
        open({project: {...mine, id}});
        expect(cloud().projectId).toBe(expected);
        expect(wrapper.state('options').projectId).toBe(projectId || 'editor-Game');
    }
});
