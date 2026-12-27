const sent = [];

jest.mock('../../src/modules/frame-link', () => ({
    createFrameGuest: () => ({
        request: type => {
            sent.push(['request', type]);
            return Promise.resolve([['score', '5']]);
        },
        send: (type, value) => sent.push([type, value])
    })
}));
jest.mock('../../src/modules/locked-editor', () => ({
    ...jest.requireActual('../../src/modules/locked-editor'),
    guestSettings: () => ({}),
    isPreviewGuest: () => false
}));
jest.mock('../../src/modules/project-data', () => ({
    keepProjectDatabases: () => Promise.resolve({flush: () => Promise.resolve(), saveNow: () => {}})
}));

const flush = () => new Promise(resolve => setTimeout(resolve, 20));

test('a frame asks for saved data only once the page has a project for it', async () => {
    const {installDatabases} = await import('../../src/playground/locked-storage.js');
    window.localStorage.setItem('early', '1');
    let connect;
    const installing = installDatabases(new Promise(resolve => {
        connect = resolve;
    }));
    await flush();
    expect(sent).toEqual([]);
    connect();
    await installing;
    expect(sent.slice(0, 2)).toEqual([['set', {key: 'early', value: '1'}], ['request', 'load']]);
    expect(window.localStorage.getItem('score')).toBe('5');
});
