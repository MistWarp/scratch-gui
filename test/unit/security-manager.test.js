import {webcrypto} from 'crypto';
import {TextDecoder, TextEncoder} from 'util';
import {
    TWSecurityManagerComponent,
    isPlatformTrustedExtension,
    isTrustedExtension,
    manuallyTrustExtension
} from '../../src/containers/tw-security-manager.jsx';
import {loadLinkedExtensions} from '../../src/lib/extension-link.js';
import {hasRotur} from '../../src/lib/rotur/availability.js';
import {hashExtensionUrl, request} from '../../src/lib/community/api.js';
import {rememberPlatformProject} from '../../src/lib/community/publish.js';
import {PROJECT_CODE, extensionAccess} from '../../src/modules/extension-access';
import {
    clearBlockedProjectPrompts,
    unblockProjectPrompts,
    isProjectPromptBlocked
} from '../../src/lib/project-prompt-blocking.js';

jest.mock('../../src/lib/community/api.js', () => ({
    ...jest.requireActual('../../src/lib/community/api.js'), request: jest.fn()
}));

jest.mock('../../src/lib/rotur/availability.js', () => ({hasRotur: jest.fn(() => true)}));

jest.mock('../../src/lib/community/embed-bridge.js', () => ({
    bridgeFetch: jest.fn(), hasBridge: jest.fn(() => false)
}));

Object.defineProperty(global, 'crypto', {value: webcrypto, configurable: true});
Object.defineProperty(global, 'TextEncoder', {value: TextEncoder, configurable: true});
Object.defineProperty(global, 'TextDecoder', {value: TextDecoder, configurable: true});

const CUSTOM = 'https://example.com/custom.js';
const EMBEDDED = 'data:application/javascript,extension%20source';
const EVAL_PLUS = 'https://extensions.mistium.com/featured/EvalPlus.js';
const GALLERY = 'https://extensions.turbowarp.org/Lily/Skins.js';
const WHOLE = {wholeProject: true};

const openPlatformProject = project => {
    window.history.replaceState(null, '', `/editor?platform_project=${project.id}`);
    rememberPlatformProject(project);
};

const install = ({isLoading = false} = {}) => {
    const manager = {};
    const vm = {
        runtime: {projectName: 'Project'},
        on: () => {},
        off: () => {},
        extensionManager: {
            securityManager: manager,
            getExtensionURLs: () => ({}),
            isExtensionLoaded: jest.fn(() => false),
            loadExtensionIdSync: jest.fn(),
            loadExtensionURL: jest.fn(() => Promise.resolve()),
            setProjectCodeAllowed: jest.fn()
        }
    };
    const component = new TWSecurityManagerComponent({vm, securityManager: {}});
    const showModal = jest.fn(async () => false);
    component.acquireModalLock = async () => ({showModal, releaseLock: () => {}});
    component.componentDidMount();
    if (!isLoading) component.handleProjectLoading({stage: 'building'});
    const withheld = () => extensionAccess(vm).withheld()
        .map(({url}) => url);
    return {component, manager, showModal, vm, withheld};
};

beforeEach(() => {
    localStorage.clear();
    clearBlockedProjectPrompts();
    rememberPlatformProject(null);
    window.history.replaceState(null, '', '/editor');
});

describe('blocking prompts', () => {
    const blocked = () => {
        const component = new TWSecurityManagerComponent({
            vm: {runtime: {projectName: 'Blocked project'}},
            securityManager: {}
        });
        component.state.callback = jest.fn();
        component.handleBlocked();
        return component;
    };

    test('a blocked project can not ask again', async () => {
        const component = blocked();
        expect(component.state.callback).toHaveBeenCalledWith(false);
        expect(isProjectPromptBlocked({name: 'Blocked project'})).toBe(true);
        await expect(component.canGeolocate()).resolves.toBe(false);
        expect(component.state.type).toBe(null);
    });

    test('unblocking takes effect without reloading the editor', () => {
        const component = blocked();
        expect(component.projectPromptsBlocked()).toBe(true);
        unblockProjectPrompts('name:Blocked project');
        expect(component.projectPromptsBlocked()).toBe(false);
    });
});

test('only official or explicitly trusted extensions run unsandboxed', () => {
    const custom = 'https://example.com/extension.js';
    expect(isTrustedExtension('https://extensions.turbowarp.org/example.js')).toBe(true);
    expect(isTrustedExtension('https://extensions.mistium.com/featured/example.js')).toBe(true);
    expect(isTrustedExtension('https://extensions.mistium.com/files/example.js')).toBe(false);
    expect(isTrustedExtension('https://rotur.dev/scratch/beam.js')).toBe(true);
    expect(isTrustedExtension('https://rotur.dev/beam.js')).toBe(false);
    expect(isTrustedExtension('https://rotur.dev/scratch/../beam.js')).toBe(false);
    expect(isTrustedExtension('https://extensions.mistium.com.example.com/extension.js')).toBe(false);
    expect(isTrustedExtension(custom)).toBe(false);
    manuallyTrustExtension(custom);
    expect(isTrustedExtension(custom)).toBe(true);
});

test('platform projects trust only hashes approved by the server', async () => {
    openPlatformProject({
        id: 'project-1',
        trustedExtensions: ['a641c5c6969ea28a3a3053f0a5d6c76a5a1f7017b5c8298d61ba9399fb0cad6f']
    });
    expect(await isPlatformTrustedExtension('https://example.com/trusted.js')).toBe(true);
    expect(isTrustedExtension('https://example.com/trusted.js')).toBe(false);
    expect(isTrustedExtension('https://extensions.turbowarp.org/unreviewed.js')).toBe(true);
    expect(isTrustedExtension('https://extensions.mistium.com/featured/example.js')).toBe(true);
});

test('only extensions discovered in a platform project use its saved source, without its key', async () => {
    global.fetch = jest.fn(() => Promise.resolve({ok: true, text: () => Promise.resolve('saved copy')}));
    openPlatformProject({id: 'project-1', projectJsonUrl: 'https://storage.example/project.json?k=secret'});
    const {manager} = install();
    expect(await manager.rewriteExtensionURL(EMBEDDED)).toBe(EMBEDDED);
    await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    expect(await manager.rewriteExtensionURL(CUSTOM)).toBe('data:application/javascript,saved%20copy');
    expect(global.fetch.mock.calls[0][0]).toMatch(
        /^https:\/\/api\.mistwarp\.org\/v1\/projects\/project-1\/extensions\/[a-f0-9]{64}\/source\?k=secret$/
    );
    const spriteExtension = 'https://example.com/sprite.js';
    await manager.canLoadExtensionFromProject(spriteExtension, {wholeProject: false});
    expect(await manager.rewriteExtensionURL(spriteExtension)).toBe(spriteExtension);
    global.fetch.mockRejectedValue(new Error('offline'));
    expect(await manager.rewriteExtensionURL(CUSTOM)).toMatch(/\/projects\/project-1\/extensions\/[a-f0-9]{64}\/source$/);
    delete global.fetch;
});

test('the player inside a project page uses the saved source as code, never as an address with a key', async () => {
    const {origin} = globalThis;
    Object.defineProperty(globalThis, 'origin', {value: 'null', configurable: true});
    global.fetch = jest.fn(() => Promise.resolve({ok: true, text: () => Promise.resolve('saved copy')}));
    try {
        openPlatformProject({id: 'project-1', projectJsonUrl: 'https://storage.example/project.json?k=secret'});
        const {manager} = install();
        await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
        expect(await manager.rewriteExtensionURL(CUSTOM)).toBe('data:application/javascript,saved%20copy');
        global.fetch.mockResolvedValue({ok: false});
        expect(await manager.rewriteExtensionURL(CUSTOM)).toMatch(/\/extensions\/[a-f0-9]{64}\/source$/);
        const added = 'https://example.com/added.js';
        await manager.canLoadExtensionFromProject(added, {});
        expect(await manager.rewriteExtensionURL(added)).toBe(added);
    } finally {
        Object.defineProperty(globalThis, 'origin', {value: origin, configurable: true});
        delete global.fetch;
    }
});

test('a player inside a page asks that page for saved sources', async () => {
    const {bridgeFetch, hasBridge} = jest.requireMock('../../src/lib/community/embed-bridge.js');
    hasBridge.mockReturnValue(true);
    bridgeFetch.mockResolvedValue(new TextEncoder().encode('saved copy').buffer);
    global.fetch = jest.fn();
    openPlatformProject({id: 'project-1', projectJsonUrl: 'https://storage.example/project.json'});
    const {manager} = install();
    await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    expect(await manager.rewriteExtensionURL(CUSTOM)).toBe('data:application/javascript,saved%20copy');
    expect(bridgeFetch).toHaveBeenCalledWith(expect.stringMatching(/\/project-1\/extensions\/[a-f0-9]{64}\/source$/));
    expect(global.fetch).not.toHaveBeenCalled();
    hasBridge.mockReturnValue(false);
    delete global.fetch;
});

test('a player inside a page from before an update reads saved sources itself', async () => {
    const {bridgeFetch, hasBridge} = jest.requireMock('../../src/lib/community/embed-bridge.js');
    hasBridge.mockReturnValue(true);
    bridgeFetch.mockRejectedValue(new Error('refused'));
    global.fetch = jest.fn(() => Promise.resolve({ok: true, text: () => Promise.resolve('saved copy')}));
    openPlatformProject({id: 'project-1', projectJsonUrl: 'https://storage.example/project.json?k=secret'});
    const {manager} = install();
    await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
    expect(await manager.rewriteExtensionURL(CUSTOM)).toBe('data:application/javascript,saved%20copy');
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/source\?k=secret$/);
    hasBridge.mockReturnValue(false);
    delete global.fetch;
});

describe('opening a project in the editor', () => {
    test('where the editor cannot be locked, its extensions keep their sandbox', async () => {
        hasRotur.mockReturnValue(false);
        const {manager, showModal, withheld} = install();
        for (const url of [CUSTOM, EMBEDDED]) {
            expect(await manager.canLoadExtensionFromProject(url, WHOLE)).toBe(true);
            expect(await manager.getSandboxMode(url)).toBe('iframe');
        }
        expect(await manager.canLoadExtensionFromProject(GALLERY, WHOLE)).toBe(true);
        expect(await manager.getSandboxMode(GALLERY)).toBe('unsandboxed');
        expect(withheld()).toEqual([]);
        expect(showModal).not.toHaveBeenCalled();
        hasRotur.mockReturnValue(true);
    });

    test('extensions that run its own code stay off', async () => {
        const {manager, showModal, withheld} = install();
        const urls = [PROJECT_CODE, 'https://extensions.mistium.com/featured/Eval%50lus.js?1',
            'https://extensions.mistium.com/featured/Python.js',
            'https://extensions.mistium.com/featured/HTMLInputs.js'];
        for (const url of urls) {
            expect(await manager.canLoadExtensionFromProject(url, WHOLE)).toBe(false);
            expect(await manager.getSandboxMode(url)).toBe('iframe');
        }
        expect(withheld()).toEqual(urls);
        expect(showModal).not.toHaveBeenCalled();
    });

    test('a store extension that runs project code is held back, and so is one that cannot be checked', async () => {
        const {manager, withheld} = install();
        const address = version => `https://api.mistwarp.org/v1/extensions/run-js/${version}/run-js.js`;
        request.mockRejectedValueOnce(new Error('offline'));
        expect(await manager.canLoadExtensionFromProject(address('1'), WHOLE)).toBe(false);
        request.mockResolvedValue({
            extension: {name: 'Run JS'},
            versions: [
                {version: '3', permissions: []}, {version: '2', permissions: ['runs-code']}, {version: '1', permissions: []}
            ]
        });
        expect(await manager.canLoadExtensionFromProject(address('3'), WHOLE)).toBe(true);
        expect(await manager.canKeepExtension(address('3'), WHOLE)).toBe(true);
        expect(await manager.getSandboxMode(address('3'))).toBe('unsandboxed');
        expect(await manager.canLoadExtensionFromProject(address('2'), WHOLE)).toBe(false);
        expect(await manager.getSandboxMode(address('2'))).toBe('iframe');
        expect(withheld()).toEqual([address('1'), address('2')]);
        request.mockReset();
    });

    test('the server approving one of those does not turn it on', async () => {
        openPlatformProject({id: 'p1', trustedExtensions: [await hashExtensionUrl(EVAL_PLUS)]});
        const {manager} = install();
        expect(await manager.canLoadExtensionFromProject(EVAL_PLUS, WHOLE)).toBe(false);
        expect(await manager.getSandboxMode(EVAL_PLUS)).toBe('iframe');
    });

    test('an approved extension gets full access only as the copy that was approved', async () => {
        openPlatformProject({
            id: 'p1',
            projectJsonUrl: 'https://storage.example/project.json',
            trustedExtensions: [await hashExtensionUrl(CUSTOM), await hashExtensionUrl(EMBEDDED)]
        });
        const {manager} = install();
        expect(await manager.getSandboxMode(EMBEDDED)).toBe('unsandboxed');
        expect(await manager.getSandboxMode(CUSTOM)).toBe('iframe');
        await manager.canLoadExtensionFromProject(CUSTOM, WHOLE);
        expect(await manager.getSandboxMode(CUSTOM)).toBe('unsandboxed');
        expect(await manager.getSandboxMode(CUSTOM, {pinned: false})).toBe('iframe');
    });

    test('adding a code-running extension yourself just works', async () => {
        const {manager} = install();
        expect(await manager.getSandboxMode(EVAL_PLUS)).toBe('unsandboxed');
    });

    test('an extension keeps full access only if this project may have it', async () => {
        const {component, manager} = install();
        manuallyTrustExtension(CUSTOM);
        expect(await manager.canKeepExtension(CUSTOM, WHOLE)).toBe(true);
        expect(await manager.canKeepExtension(GALLERY, WHOLE)).toBe(true);
        expect(await manager.canKeepExtension(EVAL_PLUS, WHOLE)).toBe(false);
        expect(await manager.canKeepExtension(EVAL_PLUS, {wholeProject: false})).toBe(false);
        component.handleProjectLoading({stage: 'building'});
        expect(await manager.canKeepExtension(CUSTOM, WHOLE)).toBe(false);
        expect(await manager.canKeepExtension(CUSTOM, {wholeProject: false})).toBe(true);
    });
});

describe('turning on what was left off', () => {
    test('JavaScript blocks', async () => {
        const {component, manager, vm, withheld} = install();
        await manager.canLoadExtensionFromProject(PROJECT_CODE, WHOLE);
        await component.handleTurnOn({url: PROJECT_CODE});
        expect(vm.extensionManager.setProjectCodeAllowed).toHaveBeenCalledWith(true);
        expect(vm.extensionManager.loadExtensionIdSync).toHaveBeenCalledWith('patching');
        expect(withheld()).toEqual([]);
    });

    test('an extension that needs the page', async () => {
        const {component, manager, vm, withheld} = install();
        const error = new Error('This extension must run unsandboxed.');
        component.handleExtensionLoadError({extensionID: 'custom', url: CUSTOM, error});
        component.handleExtensionLoadError({
            extensionID: 'gone',
            url: 'https://example.com/gone.js',
            error: new Error('Failed to load extension script')
        });
        await new Promise(resolve => setTimeout(resolve));
        expect(withheld()).toEqual([CUSTOM]);
        await component.handleTurnOn({url: CUSTOM});
        expect(await manager.getSandboxMode(CUSTOM)).toBe('unsandboxed');
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith(CUSTOM);
    });

    test('JavaScript blocks that a link asks for are still offered once the project opens', async () => {
        const {component, vm} = install({isLoading: true});
        await loadLinkedExtensions(['patching', EVAL_PLUS], {
            manager: vm.extensionManager,
            onNeedsFullAccess: url => extensionAccess(vm).withhold({url, fromLink: true}),
            onError: jest.fn()
        });
        component.handleProjectLoading({stage: 'building'});
        expect(extensionAccess(vm).withheld()).toEqual([
            {url: PROJECT_CODE, name: null, fromLink: true},
            {url: EVAL_PLUS, name: 'EvalPlus', fromLink: true}
        ]);
    });

    test('one that will not load stays in the notice', async () => {
        const {component, vm} = install();
        const failed = jest.fn();
        component.props = {...component.props, onExtensionLoadError: failed};
        vm.extensionManager.loadExtensionURL.mockRejectedValue(new Error('offline'));
        const extension = {url: CUSTOM, name: 'custom', fromLink: false};
        extensionAccess(vm).withhold(extension);
        await component.handleTurnOn(extension);
        expect(failed).toHaveBeenCalledTimes(1);
        expect(extensionAccess(vm).withheld()).toEqual([extension]);
    });

    test('JavaScript is off before any project has loaded', () => {
        const {vm} = install();
        expect(vm.extensionManager.setProjectCodeAllowed.mock.calls).toEqual([[false]]);
    });

    test('Patching added to a project whose JavaScript is off says so', () => {
        const {component, vm, withheld} = install();
        component.handleExtensionAdded({id: 'patching'});
        expect(withheld()).toEqual([]);
        vm.extensionManager.projectCodeAllowed = false;
        component.handleExtensionAdded({id: 'pen'});
        expect(withheld()).toEqual([]);
        component.handleExtensionAdded({id: 'patching'});
        expect(withheld()).toEqual([PROJECT_CODE]);
    });

    test('does not cover code added later, or the next project', async () => {
        const {component, manager} = install();
        await component.handleTurnOn({url: PROJECT_CODE});
        await component.handleTurnOn({url: CUSTOM});
        expect(await manager.canLoadExtensionFromProject(PROJECT_CODE)).toBe(false);
        component.handleProjectLoading({stage: 'building'});
        expect(await manager.canLoadExtensionFromProject(PROJECT_CODE, WHOLE)).toBe(false);
        expect(await manager.getSandboxMode(CUSTOM)).toBe('iframe');
    });
});

describe('what a running project may do', () => {
    let open;
    beforeEach(() => {
        open = jest.spyOn(window, 'open').mockImplementation(() => null);
    });
    afterEach(() => {
        open.mockRestore();
    });

    test('reaching and showing other sites never asks', async () => {
        const {manager, showModal} = install();
        expect(await manager.canFetch('https://example.com/data')).toBe(true);
        expect(await manager.canFetch('file:///etc/passwd')).toBe(false);
        expect(await manager.canEmbed('https://example.com/')).toBe(true);
        expect(await manager.canEmbed(`blob:${window.location.origin}/1`)).toBe(false);
        expect(await manager.canOpenWindow('https://example.com/')).toBe(true);
        expect(await manager.canNotify()).toBe(true);
        expect(await manager.canDownload('data:,x', 'x')).toBe(true);
        expect(showModal).not.toHaveBeenCalled();
        expect(open).not.toHaveBeenCalled();
    });

    test('it can not take the editor to another site', async () => {
        const {manager} = install();
        expect(await manager.canRedirect('https://example.com/')).toBe(false);
        expect(await manager.canDownload('https://example.com/file.zip', 'file.zip')).toBe(false);
        expect(await manager.canRedirect('javascript:alert(1)')).toBe(false);
        expect(open.mock.calls).toEqual([
            ['https://example.com/', '_blank', 'noreferrer'],
            ['https://example.com/file.zip', '_blank', 'noreferrer']
        ]);
    });

    test('tabs only open right after a click or key press', async () => {
        const {manager} = install();
        Object.defineProperty(navigator, 'userActivation', {value: {isActive: false}, configurable: true});
        try {
            expect(await manager.canOpenWindow('https://example.com/')).toBe(false);
            await manager.canRedirect('https://example.com/');
            await manager.canDownload('https://example.com/file.zip', 'file.zip');
            expect(open).not.toHaveBeenCalled();
            navigator.userActivation.isActive = true;
            expect(await manager.canOpenWindow('https://example.com/')).toBe(true);
            expect(await manager.canOpenWindow('https://example.com/')).toBe(false);
        } finally {
            delete navigator.userActivation;
        }
    });

    test('the microphone, camera and location still ask, and the clipboard does not', async () => {
        const {manager, showModal} = install();
        expect(await manager.canRecordAudio()).toBe(false);
        expect(await manager.canRecordVideo()).toBe(false);
        expect(await manager.canReadClipboard()).toBe(true);
        expect(await manager.canGeolocate()).toBe(false);
        expect(showModal).toHaveBeenCalledTimes(3);
    });

    test.each([
        'https://gitlab.com/cdn-cgi/info',
        'https://gitlab.com//cdn-cgi/info',
        'https://gitlab.com/CDN-CGI/info',
        'https://gitlab.com/%63dn-cgi/info',
        'https://gitlab.com/%2Fcdn-cgi%2Finfo',
        'https://gitlab.com/%63dn-cgi/info/%E0%A4%A'
    ])('%s is refused', async url => {
        await expect(install().manager.canFetch(url)).resolves.toBe(false);
    });

    test.each([
        'https://gitlab.com/cdn-cgi-notes/data.json',
        'https://raw.githubusercontent.com/user/repo/main/cdn-cgi/data.json'
    ])('%s is allowed', async url => {
        await expect(install().manager.canFetch(url)).resolves.toBe(true);
    });
});

describe('extensions in a player that has no access to the account', () => {
    const setOrigin = value => Object.defineProperty(window, 'origin', {configurable: true, writable: true, value});
    const originalOrigin = window.origin;

    beforeEach(() => setOrigin('null'));
    afterEach(() => setOrigin(originalOrigin));

    test('they load with everything they need and no prompt', async () => {
        const {manager, showModal, withheld} = install();
        for (const url of [CUSTOM, 'data:text/javascript,1', PROJECT_CODE, EVAL_PLUS]) {
            expect(await manager.canLoadExtensionFromProject(url, WHOLE)).toBe(true);
            expect(await manager.canKeepExtension(url, WHOLE)).toBe(true);
            expect(await manager.getSandboxMode(url)).toBe('unsandboxed');
        }
        expect(withheld()).toEqual([]);
        expect(showModal).not.toHaveBeenCalled();
    });

    test('class accounts keep their limits', async () => {
        localStorage.setItem('mw:classroom-student', '1');
        const {manager} = install();
        expect(await manager.canLoadExtensionFromProject(CUSTOM)).toBe(false);
        expect(await manager.canFetch('https://example.com/data')).toBe(false);
        await expect(manager.getSandboxMode(CUSTOM)).rejects.toThrow();
    });
});
