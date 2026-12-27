import {webcrypto} from 'crypto';
import {TextEncoder} from 'util';
import {TWSecurityManagerComponent} from '../../src/containers/tw-security-manager.jsx';
import {hashExtensionUrl} from '../../src/lib/community/api.js';
import {rememberPlatformProject} from '../../src/lib/community/publish.js';
import {chooseExtension, extensionAccess} from '../../src/modules/extension-access';
import {projectSession} from '../../src/modules/project-session';

Object.defineProperty(global, 'crypto', {value: webcrypto, configurable: true});
Object.defineProperty(global, 'TextEncoder', {value: TextEncoder, configurable: true});

const CUSTOM = 'https://example.com/custom.js';
const EMBEDDED = 'data:application/javascript,extension%20source';
const GALLERY = 'https://extensions.turbowarp.org/Lily/Skins.js';
const WHOLE = {wholeProject: true};

const install = ({isLoading = false, openedFrom = 'unsaved', loaded = {custom: 'iframe', skins: 'unsandboxed'}, ...props} = {}) => {
    const manager = {};
    const modes = {...loaded};
    let interceptor;
    const vm = {
        addLoadProjectInterceptor: next => {
            interceptor = next;
            return () => {};
        },
        runtime: {projectName: 'Project'},
        on: () => {},
        off: () => {},
        extensionManager: {
            getExtensionMode: id => modes[id] || null,
            getExtensionURLs: () => Object.fromEntries(
                Object.entries({custom: CUSTOM, skins: GALLERY}).filter(([id]) => modes[id])
            ),
            isExtensionURLLoaded: () => false,
            removeExtension: id => delete modes[id],
            securityManager: manager,
            setProjectCodeAllowed: jest.fn()
        }
    };
    const component = new TWSecurityManagerComponent({vm, securityManager: {}, ...props});
    projectSession(vm).openedFrom = openedFrom;
    component.componentDidMount();
    if (!isLoading) component.handleProjectLoading({stage: 'building'});
    return {
        choose: url => chooseExtension(vm, url, {canLock: true, isTrusted: false}),
        component,
        load: options => interceptor(null, options, () => component.handleProjectLoading({stage: 'building'})),
        manager,
        modes,
        withheld: () => extensionAccess(vm).withheld()
    };
};

const openPlatformProject = project => {
    window.history.replaceState(null, '', `/editor?platform_project=${project.id}`);
    rememberPlatformProject(project);
};

beforeEach(() => {
    rememberPlatformProject(null);
    window.history.replaceState(null, '', '/editor');
});

test('extensions from anywhere go straight to the locked editor, and reviewed ones load as usual', async () => {
    const {manager, withheld} = install();
    expect(await manager.canLoadExtensionFromProject(CUSTOM, WHOLE)).toBe(false);
    expect(await manager.canLoadExtensionFromProject(EMBEDDED, WHOLE)).toBe(false);
    expect(await manager.canLoadExtensionFromProject(GALLERY, WHOLE)).toBe(true);
    expect(withheld()).toEqual([
        {url: CUSTOM, name: null, fromLink: false}, {url: EMBEDDED, name: null, fromLink: false}
    ]);
});

test('one a link asks for belongs to the first project only', async () => {
    const {component, manager, withheld} = install({isLoading: true});
    const asked = manager.canLoadExtensionFromProject(CUSTOM, {fromLink: true});
    expect(withheld()).toEqual([]);
    component.handleProjectLoading({stage: 'building'});
    expect(await asked).toBe(false);
    expect(withheld()).toEqual([{url: CUSTOM, name: null, fromLink: true}]);
    component.handleProjectLoading({stage: 'building'});
    expect(withheld()).toEqual([]);
    expect(await manager.canLoadExtensionFromProject(CUSTOM, {fromLink: true})).toBe(false);
});

test.each([
    ['unsaved', true], ['starter:maze', true], ['link:https://example.com/a.sb3', true], ['project:104', true],
    ['backup:3', false], ['clone:https://git.rotur.dev/mist/private.git', false], [null, false]
])('a link may add an extension to %s: %s', async (openedFrom, isAllowed) => {
    const {component, manager, withheld} = install({isLoading: true, openedFrom});
    const asked = manager.canLoadExtensionFromProject(CUSTOM, {fromLink: true});
    component.handleProjectLoading({stage: 'building'});
    await asked;
    expect(withheld()).toHaveLength(isAllowed ? 1 : 0);
});

test('a link cannot add an extension to a saved project that does not use it, whatever the address says', async () => {
    rememberPlatformProject({id: 'p1', projectJsonUrl: 'https://storage.example/project.json'});
    const onLinkLeftOut = jest.fn();
    const {component, manager, withheld} = install({isLoading: true, onLinkLeftOut});
    const show = () => {
        const before = component.props;
        component.props = {...before, isShowingProject: true};
        component.componentDidUpdate(before);
    };
    const asked = manager.canLoadExtensionFromProject(CUSTOM, {fromLink: true});
    component.handleProjectLoading({stage: 'building'});
    expect(await asked).toBe(false);
    expect(withheld()).toEqual([]);
    expect(onLinkLeftOut).not.toHaveBeenCalled();
    show();
    expect(onLinkLeftOut).toHaveBeenCalledTimes(1);

    expect(await manager.canLoadExtensionFromProject(GALLERY, {fromLink: true})).toBe(true);
    await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    await manager.canLoadExtensionFromProject(CUSTOM, {fromLink: true});
    expect(withheld()).toMatchObject([{url: CUSTOM, fromLink: false}]);
    expect(onLinkLeftOut).toHaveBeenCalledTimes(1);
});

test('a file opened over a saved project never gets that project\'s address', async () => {
    openPlatformProject({id: 'p1', projectJsonUrl: 'https://storage.example/project.json?k=key'});
    const {load, manager, withheld} = install();
    load({mwPreserveProjectSource: true});
    await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    expect(withheld()).toEqual([{url: CUSTOM, name: null, fromLink: false}]);
    load({mwPreserveProjectSource: true, mwSameProject: true});
    await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    expect(withheld()[0].source).toBeUndefined();
    load({skipGitImport: true});
    await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    expect(withheld()[0].source).toContain('/projects/p1/extensions/');
});

test('a project on MistWarp keeps using the saved copy of its extension', async () => {
    openPlatformProject({id: 'p1', projectJsonUrl: 'https://storage.example/project.json?k=key'});
    const {manager, withheld} = install();
    await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    expect(withheld()[0].source).toBe(
        `https://api.mistwarp.org/v1/projects/p1/extensions/${await hashExtensionUrl(CUSTOM)}/source?k=key`
    );
});

test('an extension the server approved still loads in the page', async () => {
    openPlatformProject({
        id: 'p1',
        projectJsonUrl: 'https://storage.example/project.json',
        trustedExtensions: [await hashExtensionUrl(CUSTOM)]
    });
    const {manager, withheld} = install();
    expect(await manager.canLoadExtensionFromProject(CUSTOM, WHOLE)).toBe(true);
    expect(withheld()).toEqual([]);
});

test('a project that was replaced while it loaded holds nothing back', async () => {
    const {component, manager, withheld} = install();
    const asked = manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    component.handleProjectLoading({stage: 'building'});
    expect(await asked).toBe(false);
    expect(withheld()).toEqual([]);
});

test('an extension just added is kept when the project returns before the editor read it', async () => {
    const {choose, load, manager, withheld} = install({loaded: {}});
    await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    choose(EMBEDDED);
    load({mwKeepsNewExtensions: true, mwPreserveProjectSource: true, mwSameProject: true});
    expect(withheld()).toMatchObject([{url: EMBEDDED, isNew: true}]);
    load({mwPreserveProjectSource: true, mwSameProject: true});
    expect(withheld()).toEqual([]);
});

test('a live session on the saved project keeps using its saved copies', async () => {
    openPlatformProject({id: 'p1', projectJsonUrl: 'https://storage.example/project.json'});
    const {load, manager, withheld} = install({loaded: {}});
    load({mwPreserveProjectSource: true, mwSavedProject: 'p2'});
    await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    expect(withheld()[0].source).toBeUndefined();
    load({mwPreserveProjectSource: true, mwSavedProject: 'p1'});
    await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    expect(withheld()[0].source).toContain('/projects/p1/extensions/');
});

test('the project page keeps the sandbox, and going into the editor moves what ran in it', async () => {
    const {component, manager, modes, withheld} = install({isPlayerOnly: true});
    expect(await manager.canLoadExtensionFromProject(CUSTOM, WHOLE)).toBe(true);
    expect(await manager.getSandboxMode(CUSTOM)).toBe('iframe');
    const before = component.props;
    component.props = {...before, isPlayerOnly: false};
    component.componentDidUpdate(before);
    await new Promise(resolve => setTimeout(resolve));
    expect(withheld()).toEqual([{url: CUSTOM, name: 'custom', fromLink: false}]);
    component.handleProjectLoading({stage: 'building'});
    expect(modes).toEqual({skins: 'unsandboxed'});
});

test('one that finishes loading in the sandbox after going into the editor moves too', async () => {
    const {component, modes, withheld} = install({loaded: {}});
    component.handleExtensionAdded({id: 'custom'});
    modes.custom = 'iframe';
    await new Promise(resolve => setTimeout(resolve));
    expect(withheld()).toEqual([{url: CUSTOM, name: 'custom', fromLink: false}]);
});

test('code can not leave the sandbox for the signed-in page', async () => {
    const {component, manager} = install();
    component.acquireModalLock = jest.fn();
    expect(await manager.canRunUnsandboxedFromFile('a.js', 'code')).toBe(false);
    expect(component.acquireModalLock).not.toHaveBeenCalled();
});
