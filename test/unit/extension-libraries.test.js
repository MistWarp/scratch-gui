import {getBrowserGit} from '../../src/lib/api/extension-libraries.js';
import {
    TWSecurityManagerComponent, allowUnsandboxedExtensionCreation
} from '../../src/containers/tw-security-manager.jsx';
import * as browserGit from '../../src/lib/git/browser-git.js';

jest.mock('../../src/lib/git/browser-git.js', () => ({listBranches: jest.fn(), getRemotes: jest.fn()}));

test('an extension made in the editor finds every Git tool when it starts', async () => {
    const component = new TWSecurityManagerComponent({vm: {}, securityManager: {}});
    expect(getBrowserGit().listBranches).toBeUndefined();
    await expect(component.canCreateUnsandboxedExtension()).resolves.toBe(false);
    expect(getBrowserGit().listBranches).toBeUndefined();
    allowUnsandboxedExtensionCreation();
    await expect(component.canCreateUnsandboxedExtension()).resolves.toBe(true);
    expect(getBrowserGit().listBranches).toBe(browserGit.listBranches);
    await expect(component.canCreateUnsandboxedExtension()).resolves.toBe(false);
});
