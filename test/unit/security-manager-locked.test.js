import {webcrypto} from 'crypto';
import {TextEncoder} from 'util';
import {TWSecurityManagerComponent} from '../../src/containers/tw-security-manager.jsx';
import {hashExtensionUrl} from '../../src/lib/community/api.js';
import {rememberPlatformProject} from '../../src/lib/community/publish.js';
import {extensionAccess} from '../../src/modules/extension-access';

Object.defineProperty(global, 'crypto', {value: webcrypto, configurable: true});
Object.defineProperty(global, 'TextEncoder', {value: TextEncoder, configurable: true});

const CUSTOM = 'https://example.com/custom.js';
const EMBEDDED = 'data:application/javascript,extension%20source';
const GALLERY = 'https://extensions.turbowarp.org/Lily/Skins.js';
const WHOLE = {wholeProject: true};

const install = (props = {}) => {
    const manager = {};
    const vm = {
        runtime: {projectName: 'Project'},
        on: () => {},
        off: () => {},
        extensionManager: {
            getExtensionMode: id => ({custom: 'iframe', skins: 'unsandboxed'})[id] || null,
            getExtensionURLs: () => ({custom: CUSTOM, skins: GALLERY}),
            securityManager: manager,
            setProjectCodeAllowed: jest.fn()
        }
    };
    const component = new TWSecurityManagerComponent({vm, securityManager: {}, ...props});
    component.componentDidMount();
    component.handleProjectLoading({stage: 'building'});
    return {component, manager, withheld: () => extensionAccess(vm).withheld()};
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

test('one a link asks for stays when the project opens after it', async () => {
    const {component, manager, withheld} = install();
    await manager.canLoadExtensionFromProject(CUSTOM, {fromLink: true});
    component.handleProjectLoading({stage: 'building'});
    expect(withheld()).toEqual([{url: CUSTOM, name: null, fromLink: true}]);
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

test('the project page keeps the sandbox, and going into the editor moves what ran in it', async () => {
    const {component, manager, withheld} = install({isPlayerOnly: true});
    expect(await manager.canLoadExtensionFromProject(CUSTOM, WHOLE)).toBe(true);
    expect(await manager.getSandboxMode(CUSTOM)).toBe('iframe');
    const before = component.props;
    component.props = {...before, isPlayerOnly: false};
    component.componentDidUpdate(before);
    await new Promise(resolve => setTimeout(resolve));
    expect(withheld()).toEqual([{url: CUSTOM, name: 'custom', fromLink: false}]);
});
