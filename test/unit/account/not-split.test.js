jest.mock('../../../src/lib/account/origins.js', () => ({
    ACCOUNT_ORIGIN: 'https://mistwarp.org',
    EDITOR_ORIGIN: 'https://editor.mistwarp.org',
    isSplitEditor: () => false,
    isEditorOrigin: () => false
}));

const mockBridge = {
    connect: jest.fn(),
    call: jest.fn(),
    getIdentity: jest.fn(() => ({status: 'idle', user: null})),
    subscribeIdentity: jest.fn(() => () => {})
};
jest.mock('../../../src/lib/account/bridge.js', () => mockBridge);

const identity = require('../../../src/lib/rotur/identity.js');
const {loadSession, storeSession} = require('../../../src/lib/community/api.js');

test('on the account origin nothing uses the account frame', async () => {
    localStorage.setItem('mw:mistwarp-session', 'full-session');
    expect(loadSession()).toBe('full-session');
    await identity.restore().catch(() => null);
    identity.logout();
    storeSession(null);
    expect(mockBridge.connect).not.toHaveBeenCalled();
    expect(mockBridge.call).not.toHaveBeenCalled();
    expect(mockBridge.subscribeIdentity).not.toHaveBeenCalled();
});

test('on the account origin sharing publishes with the full session', async () => {
    storeSession('full-session');
    const calls = [];
    window.fetch = jest.fn((url, options) => {
        calls.push({url, options});
        return Promise.resolve({ok: true, status: 200, json: () => Promise.resolve({ok: true})});
    });

    await identity.shareProject('p1');

    expect(mockBridge.call).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('/v1/projects/p1/publish');
    expect(calls[0].options.method).toBe('POST');
    expect(calls[0].options.headers.Authorization).toBe('Bearer full-session');
    storeSession(null);
});

test('on the account origin replacing history needs no separate approval', async () => {
    await expect(identity.approveHistoryReplacement('p1', 'rev-1')).resolves.toBe('');
    expect(mockBridge.call).not.toHaveBeenCalled();
});
