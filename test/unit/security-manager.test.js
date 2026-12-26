import {webcrypto} from 'crypto';
import {TextEncoder} from 'util';
import {
    TWSecurityManagerComponent,
    canTrustLoadedProject,
    isLocalProjectUrl,
    isOwnedPlatformProject,
    isPlatformTrustedExtension,
    isTrustedExtension,
    manuallyTrustExtension
} from '../../src/containers/tw-security-manager.jsx';
import {rememberPlatformProject} from '../../src/lib/community/publish.js';
import {projectSession} from '../../src/modules/project-session';
import {
    clearBlockedProjectPrompts,
    unblockProjectPrompts,
    isProjectPromptBlocked
} from '../../src/lib/project-prompt-blocking.js';

Object.defineProperty(global, 'crypto', {value: webcrypto, configurable: true});
Object.defineProperty(global, 'TextEncoder', {value: TextEncoder, configurable: true});

beforeEach(() => {
    clearBlockedProjectPrompts();
});

const trustedVm = vm => {
    projectSession(vm).projectTrusted = true;
    return vm;
};

test('blocked projects cannot reopen extension security prompts', async () => {
    window.history.replaceState(null, '', '/editor');
    rememberPlatformProject(null);
    const component = new TWSecurityManagerComponent({
        vm: {runtime: {projectName: 'Blocked project'}},
        securityManager: {}
    });
    const callback = jest.fn();
    component.state.callback = callback;
    component.handleBlocked();

    expect(callback).toHaveBeenCalledWith(false);
    expect(isProjectPromptBlocked({name: 'Blocked project'})).toBe(true);
    await expect(component.canOpenWindow('https://example.com')).resolves.toBe(false);
    expect(component.state.type).toBe(null);
});

test('unblocking a project takes effect without reloading the editor', () => {
    const component = new TWSecurityManagerComponent({
        vm: {runtime: {projectName: 'Blocked project'}},
        securityManager: {}
    });
    component.state.callback = jest.fn();
    component.handleBlocked();

    expect(component.projectPromptsBlocked()).toBe(true);
    unblockProjectPrompts('name:Blocked project');
    expect(component.projectPromptsBlocked()).toBe(false);
});

test('only official or explicitly trusted extensions run unsandboxed', () => {
    const custom = 'https://example.com/extension.js';
    expect(isTrustedExtension('https://extensions.turbowarp.org/example.js')).toBe(true);
    expect(isTrustedExtension('https://extensions.mistium.com/featured/example.js')).toBe(true);
    expect(isTrustedExtension('https://extensions.mistium.com/unreviewed/example.js')).toBe(true);
    expect(isTrustedExtension('https://rotur.dev/scratch/beam.js')).toBe(true);
    expect(isTrustedExtension('https://rotur.dev/beam.js')).toBe(false);
    expect(isTrustedExtension('https://rotur.dev/scratch/../beam.js')).toBe(false);
    expect(isTrustedExtension('https://extensions.mistium.com.example.com/extension.js')).toBe(false);
    expect(isTrustedExtension(custom)).toBe(false);
    manuallyTrustExtension(custom);
    expect(isTrustedExtension(custom)).toBe(true);
});

test('only the verified owner gets the bypass option', () => {
    window.history.replaceState(null, '', '/editor#mw-project-1');
    rememberPlatformProject({id: 'project-1', isOwner: false});
    expect(isOwnedPlatformProject()).toBe(false);
    rememberPlatformProject({id: 'project-1', isOwner: true});
    expect(isOwnedPlatformProject()).toBe(true);
    window.history.replaceState(null, '', '/editor');
    expect(isOwnedPlatformProject()).toBe(false);
});

test('file and loopback project loads can offer the bypass option', () => {
    const fileLoadedVm = {};
    projectSession(fileLoadedVm).canTrustProject = true;
    expect(canTrustLoadedProject(fileLoadedVm)).toBe(true);
    expect(isLocalProjectUrl('http://localhost:8000/project.sb3')).toBe(true);
    expect(isLocalProjectUrl('http://127.0.0.1/project.sb3')).toBe(true);
    expect(isLocalProjectUrl('http://localhost.example.com/project.sb3')).toBe(false);
    expect(isLocalProjectUrl('data:application/json,{}')).toBe(false);
    window.history.replaceState(null, '', '/editor?project_url=http%3A%2F%2Flocalhost%3A8000%2Fproject.sb3');
    expect(canTrustLoadedProject({})).toBe(true);
    window.history.replaceState(null, '', '/editor');
    expect(canTrustLoadedProject({})).toBe(false);
});

test('platform projects trust only hashes approved by the server', async () => {
    window.history.replaceState(null, '', '/editor?platform_project=project-1');
    rememberPlatformProject({
        id: 'project-1',
        trustedExtensions: ['a641c5c6969ea28a3a3053f0a5d6c76a5a1f7017b5c8298d61ba9399fb0cad6f']
    });
    expect(await isPlatformTrustedExtension('https://example.com/trusted.js')).toBe(true);
    expect(isTrustedExtension('https://example.com/trusted.js')).toBe(false);
    expect(isTrustedExtension('https://extensions.turbowarp.org/unreviewed.js')).toBe(true);
    expect(isTrustedExtension('https://extensions.mistium.com/featured/example.js')).toBe(true);
    window.history.replaceState(null, '', '/editor');
    rememberPlatformProject(null);
});

test('only extensions discovered in a platform project use its saved source URL', async () => {
    window.history.replaceState(null, '', '/editor?platform_project=project-1');
    rememberPlatformProject({
        id: 'project-1',
        projectJsonUrl: 'https://storage.example/project.json?k=secret'
    });
    const component = new TWSecurityManagerComponent({
        vm: trustedVm({runtime: {}}),
        securityManager: {}
    });
    component.handleProjectLoading({stage: 'building'});
    projectSession(component.props.vm).projectTrusted = true;

    const pastedText = 'data:application/javascript,extension%20source';
    expect(await component.rewriteExtensionURL(pastedText)).toBe(pastedText);

    const storedExtension = 'https://example.com/stored.js';
    await component.canLoadExtensionFromProject(storedExtension, {wholeProject: true});
    expect(await component.rewriteExtensionURL(storedExtension)).toMatch(
        /^https:\/\/api\.mistwarp\.org\/v1\/projects\/project-1\/extensions\/[a-f0-9]{64}\/source\?k=secret$/
    );

    const spriteExtension = 'https://example.com/sprite.js';
    component.acquireModalLock = async () => ({showModal: async () => true});
    await component.canLoadExtensionFromProject(spriteExtension, {wholeProject: false});
    expect(await component.rewriteExtensionURL(spriteExtension)).toBe(spriteExtension);

    window.history.replaceState(null, '', '/editor');
    rememberPlatformProject(null);
});

test('trusting a project unsandboxes only its own extensions, not ones added later', async () => {
    const vmSecurityManager = {};
    const vm = trustedVm({
        runtime: {},
        extensionManager: {securityManager: vmSecurityManager},
        on: () => {}
    });
    const component = new TWSecurityManagerComponent({vm, securityManager: {}});
    component.componentDidMount();
    const projectURL = 'data:application/javascript,Scratch.extensions.register({getInfo:()=>({id:"own"})})';
    const pastedURL = 'data:application/javascript,Scratch.extensions.register({getInfo:()=>({id:"pasted"})})';

    expect(await vmSecurityManager.canLoadExtensionFromProject(projectURL, {wholeProject: true})).toBe(true);
    expect(await vmSecurityManager.getSandboxMode(projectURL)).toBe('unsandboxed');
    expect(await vmSecurityManager.getSandboxMode(pastedURL)).toBe('iframe');

    component.handleProjectLoading({stage: 'building'});
    projectSession(vm).projectTrusted = true;
    expect(await vmSecurityManager.getSandboxMode(projectURL)).toBe('iframe');
});

test('the extension whose prompt was answered with Load all runs unsandboxed', async () => {
    window.history.replaceState(null, '', '/editor');
    rememberPlatformProject(null);
    const vmSecurityManager = {};
    const vm = {
        runtime: {projectName: 'Trusted project'},
        extensionManager: {securityManager: vmSecurityManager},
        on: () => {}
    };
    const component = new TWSecurityManagerComponent({vm, securityManager: {}});
    component.componentDidMount();
    component.acquireModalLock = async () => ({
        showModal: async () => {
            projectSession(vm).projectTrusted = true;
            return true;
        }
    });
    const url = 'https://example.com/first.js';
    expect(await vmSecurityManager.canLoadExtensionFromProject(url, {wholeProject: true})).toBe(true);
    expect(await vmSecurityManager.getSandboxMode(url)).toBe('unsandboxed');
});

const withSyncState = component => {
    component.setState = update => {
        const next = typeof update === 'function' ? update(component.state) : update;
        component.state = {...component.state, ...next};
    };
    return component;
};

const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

test('trusting the project answers the prompts already waiting behind it', async () => {
    window.history.replaceState(null, '', '/editor');
    rememberPlatformProject(null);
    const vmSecurityManager = {};
    const vm = {
        runtime: {projectName: 'Project with two extensions'},
        extensionManager: {securityManager: vmSecurityManager},
        on: () => {}
    };
    const component = withSyncState(new TWSecurityManagerComponent({vm, securityManager: {}}));
    component.componentDidMount();

    const first = vmSecurityManager.canLoadExtensionFromProject('https://example.com/first.js', {wholeProject: true});
    const second = vmSecurityManager.canLoadExtensionFromProject('https://example.com/second.js', {wholeProject: true});
    const fetch = vmSecurityManager.canFetch('https://api.example.com/data');
    await flushPromises();
    expect(component.state.modalCount).toBe(1);

    component.handleLoadAll();

    await expect(Promise.all([first, second, fetch])).resolves.toEqual([true, true, true]);
    expect(component.state.modalCount).toBe(1);
    expect(await vmSecurityManager.getSandboxMode('https://example.com/second.js')).toBe('unsandboxed');
});

test('allowing one extension still asks about the next', async () => {
    window.history.replaceState(null, '', '/editor');
    rememberPlatformProject(null);
    const vmSecurityManager = {};
    const vm = {
        runtime: {projectName: 'Project with two extensions'},
        extensionManager: {securityManager: vmSecurityManager},
        on: () => {}
    };
    const component = withSyncState(new TWSecurityManagerComponent({vm, securityManager: {}}));
    component.componentDidMount();

    const first = vmSecurityManager.canLoadExtensionFromProject('https://example.com/first.js', {wholeProject: true});
    const second = vmSecurityManager.canLoadExtensionFromProject('https://example.com/second.js', {wholeProject: true});
    await flushPromises();
    component.handleAllowed();
    await expect(first).resolves.toBe(true);
    await flushPromises();
    expect(component.state.modalCount).toBe(2);
    component.handleDenied();
    await expect(second).resolves.toBe(false);
});

test('after Load all, JavaScript-running extensions still prompt and manual trust still applies', async () => {
    window.history.replaceState(null, '', '/editor');
    rememberPlatformProject(null);
    const vmSecurityManager = {};
    const vm = trustedVm({
        runtime: {projectName: 'Trusted project'},
        extensionManager: {securityManager: vmSecurityManager},
        on: () => {}
    });
    const component = new TWSecurityManagerComponent({vm, securityManager: {}});
    component.componentDidMount();
    const showModal = jest.fn(async () => false);
    component.acquireModalLock = async () => ({showModal});

    expect(await vmSecurityManager.canLoadExtensionFromProject('builtin:patching')).toBe(false);
    expect(showModal).toHaveBeenCalled();

    const manualURL = 'https://example.com/manual.js';
    manuallyTrustExtension(manualURL);
    expect(await vmSecurityManager.getSandboxMode(manualURL)).toBe('unsandboxed');
});

test('after Load all, extensions from outside the project load still prompt and stay sandboxed', async () => {
    window.history.replaceState(null, '', '/editor');
    rememberPlatformProject(null);
    const vmSecurityManager = {};
    const vm = trustedVm({
        runtime: {projectName: 'Trusted project'},
        extensionManager: {securityManager: vmSecurityManager},
        on: () => {}
    });
    const component = new TWSecurityManagerComponent({vm, securityManager: {}});
    component.componentDidMount();
    const showModal = jest.fn(async () => false);
    component.acquireModalLock = async () => ({showModal});

    const peerURL = 'https://evil.example/peer.js';
    expect(await vmSecurityManager.canLoadExtensionFromProject(peerURL)).toBe(false);
    expect(showModal).toHaveBeenCalled();
    expect(await vmSecurityManager.getSandboxMode(peerURL)).toBe('iframe');
});

test('an extension from a link that failed in the sandbox can be trusted after asking', async () => {
    window.history.replaceState(null, '', '/editor');
    rememberPlatformProject(null);
    const url = 'https://example.org/needs-the-page.js';
    const component = new TWSecurityManagerComponent({
        vm: {runtime: {projectName: 'Link project'}},
        securityManager: {}
    });
    const shown = [];
    component.acquireModalLock = async () => ({
        showModal: async (type, data) => {
            shown.push({type, data});
            return true;
        },
        releaseLock: () => {}
    });
    expect(isTrustedExtension(url)).toBe(false);
    await expect(component.canRetryUnsandboxed(url)).resolves.toBe(true);
    expect(shown[0].data).toMatchObject({url, host: 'example.org', sandboxFailed: true, unsandboxed: true});
    expect(isTrustedExtension(url)).toBe(true);
    await expect(component.canRetryUnsandboxed('javascript:alert(1)')).resolves.toBe(false);
    await expect(component.canRetryUnsandboxed('http://example.org/x.js')).resolves.toBe(false);
    expect(shown).toHaveLength(1);
});

test('saying no to full access for a link leaves the extension sandboxed', async () => {
    const url = 'https://example.net/declined.js';
    const component = new TWSecurityManagerComponent({
        vm: {runtime: {projectName: 'Link project'}},
        securityManager: {}
    });
    component.acquireModalLock = async () => ({showModal: async () => false, releaseLock: () => {}});
    await expect(component.canRetryUnsandboxed(url)).resolves.toBe(false);
    expect(isTrustedExtension(url)).toBe(false);
});

describe('extensions in a player that has no access to the account', () => {
    const custom = 'https://example.com/custom.js';
    const setOrigin = value => Object.defineProperty(window, 'origin', {configurable: true, writable: true, value});
    const originalOrigin = window.origin;

    const open = () => {
        window.history.replaceState(null, '', '/embed');
        rememberPlatformProject(null);
        const manager = {};
        const vm = {
            runtime: {projectName: 'Project'},
            extensionManager: {securityManager: manager},
            on: () => {}
        };
        const component = new TWSecurityManagerComponent({vm, securityManager: {}});
        const showModal = jest.fn(async () => false);
        component.acquireModalLock = async () => ({showModal, releaseLock: () => {}});
        component.componentDidMount();
        return {manager, showModal};
    };

    afterEach(() => {
        setOrigin(originalOrigin);
        localStorage.clear();
    });

    test('they load with everything they need and no prompt', async () => {
        setOrigin('null');
        const {manager, showModal} = open();
        for (const url of [custom, 'data:text/javascript,1', 'builtin:patching',
            'https://extensions.mistium.com/featured/EvalPlus.js']) {
            expect(await manager.canLoadExtensionFromProject(url, {wholeProject: true})).toBe(true);
            expect(await manager.getSandboxMode(url)).toBe('unsandboxed');
        }
        expect(await manager.canFetch('https://example.com/data')).toBe(true);
        expect(await manager.canEmbed('https://example.com/')).toBe(true);
        expect(await manager.canFetch('file:///etc/passwd')).toBe(false);
        expect(showModal).not.toHaveBeenCalled();
    });

    test('leaving the page and using the device still ask', async () => {
        setOrigin('null');
        const {manager, showModal} = open();
        expect(await manager.canOpenWindow('https://example.com/')).toBe(false);
        expect(await manager.canRedirect('https://example.com/')).toBe(false);
        expect(await manager.canDownload('data:,x', 'x')).toBe(false);
        expect(await manager.canReadClipboard()).toBe(false);
        expect(showModal).toHaveBeenCalledTimes(4);
    });

    test('class accounts keep their limits', async () => {
        setOrigin('null');
        localStorage.setItem('mw:classroom-student', '1');
        const {manager} = open();
        expect(await manager.canLoadExtensionFromProject(custom)).toBe(false);
        expect(await manager.canFetch('https://example.com/data')).toBe(false);
        await expect(manager.getSandboxMode(custom)).rejects.toThrow();
    });

    test('a page with the account still asks about each one', async () => {
        const {manager, showModal} = open();
        for (const url of [custom, 'https://extensions.mistium.com/featured/Eval%50lus.js?1',
            'https://extensions.mistium.com/featured/Python.js',
            'https://extensions.mistium.com/featured/HTMLInputs.js']) {
            expect(await manager.canLoadExtensionFromProject(url)).toBe(false);
        }
        expect(showModal).toHaveBeenCalledTimes(4);
        expect(await manager.getSandboxMode(custom)).toBe('iframe');
    });

    test('full access is never ticked for you', async () => {
        const {manager, showModal} = open();
        showModal.mockImplementationOnce(async (type, data) => {
            data.onChangeUnsandboxed({target: {checked: true}});
            return true;
        });
        await manager.canLoadExtensionFromProject('https://example.com/first.js');
        await manager.canLoadExtensionFromProject('https://example.com/second.js');
        expect(showModal.mock.calls[1][1].unsandboxed).toBe(false);
    });
});

describe('sites a project may fetch from without asking', () => {
    const open = answer => {
        window.history.replaceState(null, '', '/editor');
        rememberPlatformProject(null);
        const component = new TWSecurityManagerComponent({
            vm: {runtime: {projectName: 'Fetching project'}},
            securityManager: {}
        });
        component.handleProjectLoading({stage: 'building'});
        const showModal = jest.fn(async () => answer);
        component.acquireModalLock = async () => ({showModal, releaseLock: () => {}});
        return {component, showModal};
    };

    test.each([
        'https://raw.githubusercontent.com/user/repo/main/data.json',
        'https://trampoline.turbowarp.org/api/projects/1',
        'https://gitlab.com/user/repo/-/raw/main/data.json',
        'https://someone.itch.io/game',
        'https://gitlab.com/cdn-cgi-notes/data.json',
        'https://raw.githubusercontent.com/user/repo/main/cdn-cgi/data.json'
    ])('%s does not ask', async url => {
        const {component, showModal} = open(false);
        await expect(component.canFetch(url)).resolves.toBe(true);
        expect(showModal).not.toHaveBeenCalled();
    });

    test.each([
        'https://httpbin.org/get',
        'https://api.github.com/users/someone',
        'https://scratchdb.lefty.one/v3/user/info/someone'
    ])('%s asks like any other site', async url => {
        const refused = open(false);
        await expect(refused.component.canFetch(url)).resolves.toBe(false);
        expect(refused.showModal).toHaveBeenCalledTimes(1);

        const allowed = open(true);
        await expect(allowed.component.canFetch(url)).resolves.toBe(true);
        await expect(allowed.component.canFetch(url)).resolves.toBe(true);
        expect(allowed.showModal).toHaveBeenCalledTimes(1);
    });

    test.each([
        'https://gitlab.com/cdn-cgi/info',
        'https://gitlab.com//cdn-cgi/info',
        'https://gitlab.com/CDN-CGI/info',
        'https://gitlab.com/%63dn-cgi/info',
        'https://gitlab.com/%2Fcdn-cgi%2Finfo',
        'https://gitlab.com/%63dn-cgi/info/%E0%A4%A'
    ])('%s is refused on a trusted site', async url => {
        const {component, showModal} = open(true);
        await expect(component.canFetch(url)).resolves.toBe(false);
        expect(showModal).not.toHaveBeenCalled();
    });
});
