import {extensionFreeGate, isIsolationRequest, playerPath, playerSandbox} from '../../src/modules/player-frame';

const account = 'https://mistwarp.org';
const player = 'https://play.mistwarp.org';

test('only extension-free players on the main site use the player origin', () => {
    expect(playerPath({account, player, current: account}, false)).toBe(`${player}/embed`);
    expect(playerPath({account, player, current: account}, true)).toBe('/embed.html');
    expect(playerPath({account, player, current: 'https://x.scratch-gui.pages.dev'}, false)).toBe('/embed.html');
    expect(playerPath({account, player: account, current: account}, false)).toBe('/embed.html');
});

test('a frame keeps its origin only on the player origin', () => {
    expect(playerSandbox(`${player}/embed?a=1`, player)).toContain('allow-same-origin');
    for (const src of ['/embed.html?a=1', `${account}/embed`, `${player}.evil.example/embed`]) {
        expect(playerSandbox(src, player)).not.toContain('allow-same-origin');
    }
});

test('projects can show browser dialogs on either player', () => {
    for (const src of [`${player}/embed?a=1`, '/embed.html?a=1']) {
        expect(playerSandbox(src, player).split(' ')).toContain('allow-modals');
    }
});

test('extensions are refused and isolation is asked for once', async () => {
    const request = jest.fn();
    const gate = extensionFreeGate(request);
    await expect(gate.canLoadExtensionFromProject('https://extensions.example/a.js')).resolves.toBe(false);
    await expect(gate.getSandboxMode('https://extensions.example/a.js')).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
});

test('only the player frame can ask for isolation', () => {
    const frame = {contentWindow: {}};
    const data = {type: 'mw:needs-isolation'};
    expect(isIsolationRequest({source: frame.contentWindow, data}, frame)).toBe(true);
    expect(isIsolationRequest({source: {}, data}, frame)).toBe(false);
    expect(isIsolationRequest({source: null, data}, null)).toBe(false);
    expect(isIsolationRequest({source: frame.contentWindow, data: null}, frame)).toBe(false);
});
