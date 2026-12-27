import {webcrypto} from 'crypto';
import {TextEncoder} from 'util';
import {TWSecurityManagerComponent} from '../../src/containers/tw-security-manager.jsx';
import {rememberPlatformProject} from '../../src/lib/community/publish.js';
import {clearBlockedProjectPrompts} from '../../src/lib/project-prompt-blocking.js';

Object.defineProperty(global, 'crypto', {value: webcrypto, configurable: true});
Object.defineProperty(global, 'TextEncoder', {value: TextEncoder, configurable: true});

const STUDENT_KEY = 'mw:classroom-student';
const GALLERY = 'https://extensions.turbowarp.org/Lily/Skins.js';
const MISTIUM = 'https://extensions.mistium.com/featured/Example.js';
const STORE = 'https://api.mistwarp.org/v1/extensions/clock/1.0/clock.js';
const CUSTOM = 'https://example.com/tracker.js';

const installSecurityManager = () => {
    const vm = {
        on: jest.fn(),
        off: jest.fn(),
        runtime: {projectName: 'Class project', on: jest.fn(), off: jest.fn()},
        extensionManager: {securityManager: {}, setProjectCodeAllowed: jest.fn()}
    };
    const component = new TWSecurityManagerComponent({vm, securityManager: {}});
    component.setState = jest.fn();
    component.componentDidMount();
    return {vm, component, manager: vm.extensionManager.securityManager};
};

beforeEach(() => {
    localStorage.clear();
    clearBlockedProjectPrompts();
    rememberPlatformProject(null);
    window.history.replaceState(null, '', '/editor');
});

afterEach(() => {
    localStorage.clear();
});

describe('security manager for class accounts', () => {
    test('denies network, window, embed, location and notification access without a prompt', async () => {
        localStorage.setItem(STUDENT_KEY, '1');
        const {component, manager} = installSecurityManager();
        await expect(manager.canFetch('https://raw.githubusercontent.com/a/b/c.json')).resolves.toBe(false);
        await expect(manager.canFetch('https://example.com/data')).resolves.toBe(false);
        await expect(manager.canOpenWindow('https://example.com')).resolves.toBe(false);
        await expect(manager.canRedirect('https://example.com')).resolves.toBe(false);
        await expect(manager.canEmbed('https://example.com')).resolves.toBe(false);
        await expect(manager.canGeolocate()).resolves.toBe(false);
        await expect(manager.canNotify()).resolves.toBe(false);
        expect(component.setState).not.toHaveBeenCalled();
    });

    test('only gallery extensions load from a project, never custom or JavaScript ones', async () => {
        localStorage.setItem(STUDENT_KEY, '1');
        const {component, manager} = installSecurityManager();
        await expect(manager.canLoadExtensionFromProject(GALLERY)).resolves.toBe(true);
        await expect(manager.canLoadExtensionFromProject(MISTIUM)).resolves.toBe(true);
        await expect(manager.canLoadExtensionFromProject(STORE)).resolves.toBe(false);
        await expect(manager.canLoadExtensionFromProject(CUSTOM)).resolves.toBe(false);
        await expect(manager.canLoadExtensionFromProject('data:text/javascript,1')).resolves.toBe(false);
        await expect(manager.canLoadExtensionFromProject('http://localhost:8000/extension.js')).resolves.toBe(false);
        await expect(manager.canLoadExtensionFromProject('https://extensions.turbowarp.org/EvalPlus.js'))
            .resolves.toBe(false);
        await expect(manager.canLoadExtensionFromProject('builtin:patching')).resolves.toBe(false);
        await expect(manager.canKeepExtension(GALLERY, {wholeProject: true})).resolves.toBe(true);
        await expect(manager.canKeepExtension(CUSTOM, {wholeProject: true})).resolves.toBe(false);
        expect(component.setState).not.toHaveBeenCalled();
    });

    test('refuses to run any custom extension, even one trusted by the project or the user', async () => {
        localStorage.setItem(STUDENT_KEY, '1');
        window.history.replaceState(null, '', '/editor#mw-p1');
        rememberPlatformProject({id: 'p1', trustedExtensions: ['anything']});
        const {manager} = installSecurityManager();
        await expect(manager.getSandboxMode(GALLERY)).resolves.toBe('unsandboxed');
        await expect(manager.getSandboxMode(STORE)).rejects.toThrow('class accounts');
        await expect(manager.getSandboxMode(CUSTOM)).rejects.toThrow('class accounts');
        await expect(manager.getSandboxMode('data:text/javascript,1')).rejects.toThrow('class accounts');
    });

    test('everyone else keeps the normal checks', async () => {
        const {manager} = installSecurityManager();
        await expect(manager.canLoadExtensionFromProject(CUSTOM)).resolves.toBe(false);
        await expect(manager.getSandboxMode(CUSTOM)).resolves.toBe('iframe');
        await expect(manager.canFetch('https://example.com')).resolves.toBe(true);
    });
});
