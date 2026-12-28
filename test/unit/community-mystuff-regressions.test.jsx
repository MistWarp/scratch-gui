import JSZip from '@turbowarp/jszip';

const mockRequest = jest.fn();
const mockLoadSession = jest.fn();

jest.mock('../../src/lib/community/api.js', () => {
    const actual = jest.requireActual('../../src/lib/community/api.js');
    return {
        ...actual,
        loadSession: (...args) => mockLoadSession(...args),
        request: (...args) => mockRequest(...args)
    };
});

jest.mock('../../src/lib/themes/custom-themes.js', () => ({
    customThemeManager: {
        themes: new Map(),
        loadCustomThemes: jest.fn()
    }
}));

import {
    getUsernameOverride,
    onRoturLogin,
    onRoturLogout,
    subscribeCloudSync
} from '../../src/lib/rotur/cloud-sync.js';

const flushMicrotasks = async () => {
    for (let i = 0; i < 6; i++) {
        await Promise.resolve();
    }
};

describe('cloud-sync account switch and logout isolation', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        localStorage.clear();
        mockLoadSession.mockReturnValue('tok_account_a');
    });

    test('aborts in-flight pullFromCloud when switching accounts before /me/settings resolves', async () => {
        let resolveSettings;
        mockRequest.mockImplementation(path => {
            if (path === '/me/settings') {
                return new Promise(resolve => {
                    resolveSettings = resolve;
                });
            }
            return Promise.resolve({});
        });
        const events = [];
        const unsubscribe = subscribeCloudSync(() => events.push('applied'));

        const pullPromise = onRoturLogin();
        await flushMicrotasks();

        mockLoadSession.mockReturnValue('tok_account_b');
        onRoturLogout();

        resolveSettings({
            settings: {
                theme: {accent: 'purple'},
                customThemes: [{uuid: 'theme-a', name: 'Account A Theme'}],
                settings: {
                    username: 'accountAOverride',
                    notificationPreferences: {comments: false}
                }
            }
        });
        const result = await pullPromise;
        unsubscribe();

        expect(result).toEqual({applied: false});
        expect(localStorage.getItem('tw:theme')).toBeNull();
        expect(localStorage.getItem('tw:custom-themes')).toBeNull();
        expect(getUsernameOverride()).toBeNull();
        expect(localStorage.getItem('mw:notification-preferences')).toBeNull();
        expect(events).toEqual([]);
        expect(mockRequest.mock.calls.filter(([, opts]) => opts && opts.method === 'PUT')).toHaveLength(0);
    });

    test('dispatches cloud-sync applied event when pullFromCloud succeeds for active session', async () => {
        mockRequest.mockResolvedValue({
            settings: {
                settings: {
                    username: 'syncedName',
                    notificationPreferences: {comments: true}
                }
            }
        });
        const events = [];
        const unsubscribe = subscribeCloudSync(() => events.push('applied'));

        const result = await onRoturLogin();
        unsubscribe();

        expect(result).toEqual({applied: true});
        expect(getUsernameOverride()).toBe('syncedName');
        expect(events).toEqual(['applied']);
    });
});

describe('prepareSparseProjectUpload cold fast-path and unhandled rejection safety', () => {
    const buildSb3 = async ({assets = {}, extensionURLs = {}} = {}) => {
        const zip = new JSZip();
        const costumes = Object.keys(assets).map((name, i) => ({
            name: `c${i}`,
            dataFormat: name.split('.').pop(),
            assetId: name.split('.')[0],
            md5ext: name
        }));
        zip.file('project.json', JSON.stringify({
            targets: [{isStage: true, name: 'Stage', costumes, sounds: []}],
            extensionURLs
        }));
        for (const [name, data] of Object.entries(assets)) {
            zip.file(name, data, {compression: 'STORE'});
        }
        return zip.generateAsync({type: 'blob'});
    };

    test('short-circuits re-zipping on cold upload when all assets are missing and reports stages', async () => {
        const assetName = '0123456789abcdef0123456789abcdef.png';
        const sb3 = await buildSb3({assets: {[assetName]: new Uint8Array(2048)}});
        const origFetch = global.fetch;
        global.fetch = jest.fn(async url => {
            if (String(url).includes('/assets/check')) {
                return {
                    ok: true,
                    status: 200,
                    headers: {get: () => 'application/json'},
                    json: async () => ({
                        ok: true,
                        missing: [assetName],
                        limits: {assetBytes: 50_000_000, projectBytes: 500_000_000}
                    }),
                    text: async () => JSON.stringify({
                        ok: true,
                        missing: [assetName],
                        limits: {assetBytes: 50_000_000, projectBytes: 500_000_000}
                    })
                };
            }
            throw new Error(`unexpected fetch ${url}`);
        });

        try {
            const actualApi = jest.requireActual('../../src/lib/community/api.js');
            const stages = [];
            const prepared = await actualApi.prepareSparseProjectUpload('proj_cold', sb3, {
                withExtensions: true,
                onStage: stage => stages.push(stage)
            });
            expect(prepared.blob).toBe(sb3);
            expect(prepared.extensions).toEqual({});
            expect(prepared.sizeBytes).toBeGreaterThan(2048);
            expect(stages).toEqual(['reading', 'checking']);
        } finally {
            global.fetch = origFetch;
        }
    });

    test('does not emit unhandledRejection when tooLarge throws while extension fetch fails', async () => {
        const assetName = 'abcdef0123456789abcdef0123456789.png';
        const sb3 = await buildSb3({
            assets: {[assetName]: new Uint8Array(4096)},
            extensionURLs: {ext1: 'https://example.invalid/ext.js'}
        });
        const unhandled = [];
        const onUnhandled = reason => unhandled.push(reason);
        process.on('unhandledRejection', onUnhandled);
        const origFetch = global.fetch;
        global.fetch = jest.fn(async url => {
            if (String(url).includes('/assets/check')) {
                return {
                    ok: true,
                    status: 200,
                    headers: {get: () => 'application/json'},
                    json: async () => ({
                        ok: true,
                        missing: [assetName],
                        limits: {assetBytes: 1024, projectBytes: 2048}
                    }),
                    text: async () => JSON.stringify({
                        ok: true,
                        missing: [assetName],
                        limits: {assetBytes: 1024, projectBytes: 2048}
                    })
                };
            }
            return Promise.reject(new Error('network down'));
        });

        try {
            const actualApi = jest.requireActual('../../src/lib/community/api.js');
            await expect(actualApi.prepareSparseProjectUpload('proj_big', sb3, {withExtensions: true}))
                .rejects.toMatchObject({code: 'project_too_large'});
            await new Promise(resolve => setTimeout(resolve, 20));
            expect(unhandled).toEqual([]);
        } finally {
            process.removeListener('unhandledRejection', onUnhandled);
            global.fetch = origFetch;
        }
    });
});
