import {CustomTheme} from '../../src/lib/themes/custom-themes.js';
import scratchThemeApi, {normalizeTheme, request, shareableTheme} from '../../src/lib/scratch-theme-api.js';

const mockRotur = {account: 'rotur-user-1', token: 'rotur-session'};
jest.mock('../../src/lib/rotur/client.js', () => ({
    ensureScopes: jest.fn(() => Promise.resolve(true)),
    accountKey: () => mockRotur.account,
    getAccessToken: () => Promise.resolve(mockRotur.token)
}));

describe('Scratch Theme API adapter', () => {
    beforeEach(() => {
        mockRotur.account = 'rotur-user-1';
        mockRotur.token = 'rotur-session';
        localStorage.setItem('mw:scratch-theme-session', JSON.stringify({
            token: 'theme-session',
            owner: 'rotur-user-1'
        }));
        window.fetch = jest.fn((url, options) => {
            if (url.endsWith('/api/theme') && options.method === 'POST') {
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    json: () => Promise.resolve({ok: true, uuids: ['published-theme']})
                });
            }
            if (url.endsWith('/api/rate')) {
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    json: () => Promise.resolve({ok: true, likes: 4, dislikes: 0})
                });
            }
            if (url.endsWith('/api/user/likes')) {
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    json: () => Promise.resolve({ok: true, themes: []})
                });
            }
            return Promise.resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve({ok: true})
            });
        });
    });

    afterEach(() => {
        localStorage.removeItem('mw:scratch-theme-session');
    });

    test('publishes MistWarp themes using Scratch Theme bulk upload format', async () => {
        const result = await scratchThemeApi.createTheme({
            name: 'Blue',
            description: 'A blue theme',
            theme: {name: 'Blue', gui: 'light', blocks: 'three'}
        });

        expect(result).toEqual({theme: {id: 'published-theme'}});
        const [url, options] = window.fetch.mock.calls[0];
        expect(url).toBe('https://theme.mistwarp.org/api/theme');
        expect(options.headers.Authorization).toBe('Bearer theme-session');
        expect(JSON.parse(options.body)).toEqual({
            themes: [{
                name: 'Blue',
                description: 'A blue theme',
                platform: 'mistwarp',
                themeJson: {name: 'Blue', gui: 'light', blocks: 'three'}
            }]
        });
    });

    test('keeps device-only wallpapers and history out of shared themes', () => {
        const exported = {
            name: 'Mine',
            wallpaper: {url: 'data:image/png;base64,AAAA', opacity: 0.5, history: ['https://private.example/a.png']},
            fonts: {system: ['Verdana'], google: [], history: ['Secret']}
        };
        expect(shareableTheme(exported)).toEqual({
            wallpaperLeftOut: true,
            theme: {
                name: 'Mine',
                wallpaper: {url: '', opacity: 0.5, history: []},
                fonts: {system: ['Verdana'], google: [], history: []}
            }
        });
        expect(exported.wallpaper.history).toHaveLength(1);
        const web = shareableTheme({wallpaper: {url: 'https://example.com/a.png', history: []}});
        expect(web).toEqual({
            wallpaperLeftOut: false,
            theme: {wallpaper: {url: 'https://example.com/a.png', history: []}}
        });
    });

    test('turns a listed look into a theme with its own colours', () => {
        const {theme} = normalizeTheme({
            uuid: 'one',
            name: 'Loud',
            authorName: 'Mist',
            look: {
                base: 'dark',
                accent: {primary: '#ff3d9a'},
                gradient: {direction: 45, stops: [{color: '#ff3d9a', position: 0}, {color: '#ffb52e', position: 100}]},
                menuBar: {text: '#101010', align: 'center'},
                ui: {panel: '#203a6b'},
                blocks: {style: 'three', colors: {motion: '#e63946'}},
                wallpaper: {url: '', opacity: 0.3, darkness: 0, gridVisible: true},
                fonts: {system: ['Verdana'], google: []}
            }
        });
        const loaded = CustomTheme.import(theme);
        expect(loaded.gui).toBe('dark');
        expect(loaded.menuBarAlign).toBe('center');
        expect(loaded.getGuiColors()['ui-white']).toBe('#203a6b');
        expect(loaded.getBlockColors().motion.primary).toBe('#e63946');
        expect(loaded.export().accent.colors.map(stop => stop.color)).toEqual(['#ff3d9a', '#ffb52e']);
    });

    test('deletes and rates themes through Scratch Theme query and form contracts', async () => {
        await scratchThemeApi.deleteTheme('theme one');
        const rating = await scratchThemeApi.likeTheme('theme one');

        expect(window.fetch.mock.calls[0][0])
            .toBe('https://theme.mistwarp.org/api/theme?uuid=theme%20one');
        expect(window.fetch.mock.calls[0][1].method).toBe('DELETE');
        expect(window.fetch.mock.calls[1][0]).toBe('https://theme.mistwarp.org/api/user/likes');
        expect(window.fetch.mock.calls[2][0]).toBe('https://theme.mistwarp.org/api/rate');
        expect(window.fetch.mock.calls[2][1].body).toBe('uuid=theme+one&rating=like');
        expect(rating).toMatchObject({liked: true, likes: 4});
        expect(window.fetch.mock.calls.every(call => call[0].startsWith('https://theme.mistwarp.org/api/')))
            .toBe(true);
    });

    test('tracks explicit downloads and preserves an existing like toggle', async () => {
        window.fetch.mockImplementation(url => {
            if (url.endsWith('/api/user/likes')) {
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    json: () => Promise.resolve({ok: true, themes: [{uuid: 'theme one'}]})
                });
            }
            if (url.includes('/api/theme/download')) {
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    json: () => Promise.resolve({name: 'Theme one', gui: 'light', blocks: 'three'})
                });
            }
            return Promise.resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve({ok: true, likes: 3, dislikes: 0})
            });
        });

        await scratchThemeApi.downloadTheme('theme one');
        await scratchThemeApi.downloadTheme('theme one', {track: true});
        const rating = await scratchThemeApi.likeTheme('theme one');

        expect(window.fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
        expect(window.fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer theme-session');
        expect(rating).toMatchObject({liked: false, likes: 3});
    });

    test('hydrates detail like state from an existing Scratch Theme session', async () => {
        window.fetch.mockImplementation(url => {
            let data = {ok: true};
            if (url.includes('/api/theme?')) {
                data = {ok: true, theme: {uuid: 'theme-one', name: 'Theme one', authorName: 'Mist'}};
            } else if (url.includes('/api/theme/download')) {
                data = {name: 'Theme one', gui: 'light', blocks: 'three'};
            } else if (url.includes('/api/themes')) {
                data = {ok: true, themes: [{uuid: 'theme-one', authorName: 'Mist'}]};
            } else if (url.includes('/api/user/likes')) {
                data = {ok: true, themes: [{uuid: 'theme-one'}]};
            }
            return Promise.resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve(data)
            });
        });

        const result = await scratchThemeApi.getTheme('theme-one');

        expect(result.theme.liked).toBe(true);
        const likesRequest = window.fetch.mock.calls.find(call => call[0].endsWith('/api/user/likes'));
        expect(likesRequest[1].headers.Authorization).toBe('Bearer theme-session');
    });

    test('does not reuse Scratch Theme authorization after the Rotur identity changes', async () => {
        mockRotur.account = 'someone-else';

        await request('/user/likes', {optionalAuth: true});

        expect(window.fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
        expect(localStorage.getItem('mw:scratch-theme-session')).toBeNull();
    });

    test('clears cached likes when the Rotur session disappears', async () => {
        window.fetch.mockImplementation(url => {
            let data = {ok: true};
            if (url.includes('/api/theme?')) {
                data = {ok: true, theme: {uuid: 'theme-one', name: 'Theme one', authorName: 'Mist'}};
            } else if (url.includes('/api/theme/download')) {
                data = {name: 'Theme one', gui: 'light', blocks: 'three'};
            } else if (url.includes('/api/themes')) {
                data = {ok: true, themes: [{uuid: 'theme-one', authorName: 'Mist'}]};
            } else if (url.includes('/api/user/likes')) {
                data = {ok: true, themes: [{uuid: 'theme-one'}]};
            }
            return Promise.resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve(data)
            });
        });

        expect((await scratchThemeApi.getTheme('theme-one')).theme.liked).toBe(true);
        mockRotur.account = '';
        expect((await scratchThemeApi.getTheme('theme-one')).theme.liked).toBe(false);
        expect(localStorage.getItem('mw:scratch-theme-session')).toBeNull();
    });

    test('discards an expired optional Scratch Theme session', async () => {
        window.fetch.mockResolvedValue({
            ok: false,
            status: 401,
            json: () => Promise.resolve({error: 'Expired session'})
        });

        await expect(request('/user/likes', {optionalAuth: true})).rejects.toThrow('Expired session');
        expect(localStorage.getItem('mw:scratch-theme-session')).toBeNull();
    });

    test('explains a failed Scratch Theme request without status codes', async () => {
        window.fetch.mockResolvedValue({
            ok: false,
            status: 502,
            json: () => Promise.resolve({error: 'Bad Gateway'})
        });

        const error = await request('/themes').catch(caught => caught);
        expect(error.message).toBe('MistWarp is having trouble right now. Try again in a moment.');
        expect(error.status).toBe(502);
        expect(error.message).not.toContain('502');
    });

    test('authorizes Scratch Theme with the Rotur token in a header, never in a URL', async () => {
        localStorage.removeItem('mw:scratch-theme-session');
        mockRotur.token = 'rotur_secret-token';
        window.fetch.mockImplementation(url => Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve(url.includes('/v2/validators') ?
                {validator: '1,abc'} :
                {ok: true, token: 'fresh-theme-session', themes: []})
        }));

        await request('/user/likes', {authenticated: true});

        const [validatorUrl, validatorInit] = window.fetch.mock.calls[0];
        expect(validatorUrl).toBe('https://api.rotur.dev/v2/validators');
        expect(validatorInit.headers.Authorization).toBe('Bearer rotur_secret-token');
        expect(JSON.parse(validatorInit.body)).toEqual({key: 'scratch-theme'});
        expect(window.fetch.mock.calls[1][0]).toBe('https://theme.mistwarp.org/api/auth?key=scratch-theme&v=1%2Cabc');
        expect(window.fetch.mock.calls.some(([url]) => url.includes('rotur_secret-token'))).toBe(false);
        expect(JSON.parse(localStorage.getItem('mw:scratch-theme-session'))).toEqual({
            token: 'fresh-theme-session', owner: 'rotur-user-1'
        });
    });
});
