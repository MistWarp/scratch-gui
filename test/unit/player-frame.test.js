import {
    extensionFreeGate, isIsolationRequest, isRefusedOutsideRequest, loadsAssetsByAddress, playerPath, playerSandbox
} from '../../src/modules/player-frame';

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
    await expect(gate.canFetch('https://images.example/a.png')).resolves.toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
});

test('a project that sets assets by address is found when it loads', () => {
    const project = format => ({targets: [{blocks: {a: {opcode: 'assets_set', fields: {FORMAT: [format, null]}}}}]});
    const text = JSON.stringify(project('url'), null, 2);
    const bytes = Uint8Array.from(text, character => character.charCodeAt(0));
    for (const input of [project('url'), text, bytes, bytes.buffer]) expect(loadsAssetsByAddress(input)).toBe(true);
    for (const input of [project('text'), '{}', new Uint8Array([80, 75, 3, 4]), null, void 0]) {
        expect(loadsAssetsByAddress(input)).toBe(false);
    }
});

test('only the player frame can ask for isolation', () => {
    const frame = {contentWindow: {}};
    const data = {type: 'mw:needs-isolation'};
    expect(isIsolationRequest({source: frame.contentWindow, data}, frame)).toBe(true);
    expect(isIsolationRequest({source: {}, data}, frame)).toBe(false);
    expect(isIsolationRequest({source: null, data}, null)).toBe(false);
    expect(isIsolationRequest({source: frame.contentWindow, data: null}, frame)).toBe(false);
});

test('only refused connections to other addresses need the isolated player', () => {
    const refused = (blockedURI, effectiveDirective = 'connect-src') => (
        isRefusedOutsideRequest({blockedURI, effectiveDirective}, player)
    );
    expect(['https://images.example/a.png', 'wss://server.example/', 'http://images.example'].every(uri => refused(uri)))
        .toBe(true);
    expect([`${player}/missing.mp3`, 'inline', 'eval', 'data', ''].some(uri => refused(uri))).toBe(false);
    expect(refused('https://images.example/a.png', 'img-src')).toBe(false);
});
