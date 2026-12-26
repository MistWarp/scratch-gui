import {afterEach, beforeEach, describe, expect, jest, test} from '@jest/globals';
import {ReadableStream} from 'node:stream/web';
import {TextDecoder, TextEncoder} from 'node:util';
import {
    MAX_THEME_BYTES, ThemeImportError, downloadTheme, hasSameLook, readSharedTheme, readThemeLink
} from '../../../src/modules/theme-import';

Object.assign(globalThis, {TextDecoder, TextEncoder});

const DOWNLOAD = 'https://theme.mistwarp.org/api/theme/download?uuid=theme-1&platform=mistwarp&format=theme';

describe('theme links', () => {
    test('trusts the theme site and names its theme', () => {
        expect(readThemeLink(DOWNLOAD)).toEqual({
            address: DOWNLOAD, host: 'theme.mistwarp.org', themeId: 'theme-1', trusted: true
        });
    });

    test('reads a link that was not encoded, and one to the old address', () => {
        expect(readThemeLink('https://theme.mistwarp.org/api/theme/download?uuid=theme-1')?.address).toBe(DOWNLOAD);
        expect(readThemeLink('https://warptheme.mistium.com/api/theme/export?uuid=theme-1')?.address).toBe(DOWNLOAD);
    });

    test('cannot be sent from the theme site to another one', () => {
        for (const site of ['https://theme.mistwarp.org', 'https://warptheme.mistium.com']) {
            for (const path of ['//evil.example/x.json', '/\\evil.example/x.json', '///evil.example/x?uuid=a']) {
                const link = readThemeLink(site + path);
                expect(link?.host).toBe('theme.mistwarp.org');
                expect(new URL(link?.address ?? '').origin).toBe('https://theme.mistwarp.org');
            }
        }
    });

    test('does not trust look-alikes', () => {
        for (const address of [
            'https://theme.mistwarp.org.example.com/api/theme/download?uuid=a',
            'http://theme.mistwarp.org/api/theme/download?uuid=a',
            'https://theme.mistwarp.org:8443/api/theme/download?uuid=a',
            'https://example.com/theme.json'
        ]) {
            expect(readThemeLink(address)).toMatchObject({trusted: false, themeId: ''});
        }
    });

    test('rejects addresses that are not plain web addresses', () => {
        for (const address of [
            '', 'dark', '/theme.json', 'javascript:alert(1)', 'data:application/json,{}', 'file:///etc/passwd',
            'https://theme.mistwarp.org@example.com/theme.json'
        ]) {
            expect(readThemeLink(address)).toBeNull();
        }
    });
});

describe('theme downloads', () => {
    const fetchMock = jest.fn<typeof fetch>();
    const originalFetch = globalThis.fetch;
    const respond = (body: string, {status = 200, length}: {status?: number; length?: string} = {}) => {
        const response = {
            ok: status >= 200 && status < 300,
            status,
            headers: {get: () => length ?? null},
            body: new ReadableStream({
                start: controller => {
                    controller.enqueue(new TextEncoder().encode(body));
                    controller.close();
                }
            })
        };
        fetchMock.mockResolvedValue(response as unknown as Response);
    };
    const problemOf = async () => {
        const error = await downloadTheme(DOWNLOAD).catch((caught: unknown) => caught);
        return error instanceof ThemeImportError ? error.problem : error;
    };

    beforeEach(() => {
        fetchMock.mockReset();
        globalThis.fetch = fetchMock;
    });

    afterEach(() => {
        globalThis.fetch = originalFetch;
        jest.restoreAllMocks();
    });

    test('sends nothing about the person and follows no redirects', async () => {
        respond('{"name":"é"}');
        expect(await downloadTheme(DOWNLOAD)).toEqual({name: 'é'});
        expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
            credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'
        });
    });

    test('says what went wrong', async () => {
        respond('gone', {status: 404});
        expect(await problemOf()).toBe('missing');
        respond('broken', {status: 500});
        expect(await problemOf()).toBe('unreachable');
        respond('<!doctype html>');
        expect(await problemOf()).toBe('not-a-theme');
        fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
        expect(await problemOf()).toBe('unreachable');
        jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        expect(await problemOf()).toBe('offline');
    });

    test('stops at the size limit whether or not the size is declared', async () => {
        respond('{}', {length: String(MAX_THEME_BYTES + 1)});
        expect(await problemOf()).toBe('too-large');
        respond(' '.repeat(MAX_THEME_BYTES + 1));
        expect(await problemOf()).toBe('too-large');
    });
});

describe('shared theme files', () => {
    const theme = {name: 'Nebula', gui: 'midnight', blocks: 'three', author: 'flufi'};

    test('reads an export, a single theme and a stored theme', () => {
        for (const file of [theme, {themes: [theme]}, {inlineCustomTheme: theme}]) {
            expect(readSharedTheme(file)).toMatchObject(theme);
        }
    });

    test('refuses files that are not themes', () => {
        for (const file of [null, 4, 'text', [], {}, {themes: []}, {...theme, name: {}}, {...theme, gui: 1}]) {
            expect(readSharedTheme(file)).toBeNull();
        }
    });

    test('keeps only checked values', () => {
        const read = readSharedTheme({
            ...theme,
            uuid: 'mine',
            sourceId: 'theirs',
            name: ` Neb\nula\u202e ${'x'.repeat(200)}`,
            description: {toString: 'no'},
            menuBarForeground: 'url(https://example.com)',
            wallpaper: {url: 'javascript:alert(1)', opacity: 40, darkness: 'dark', history: ['https://example.com']},
            fonts: {google: ['Inter', 'x"; color: red'], system: 'Arial'},
            appearance: {styles: {'tab-style': 'turbowarp'}, menuBarLayout: 'all', extra: {}}
        });
        expect(read).toMatchObject({
            description: '',
            menuBarForeground: null,
            wallpaper: {url: '', opacity: 1, darkness: 0, gridVisible: true, history: []},
            fonts: {google: ['Inter'], system: [], history: []},
            appearance: {styles: {'tab-style': 'turbowarp'}}
        });
        expect(read?.name).toHaveLength(100);
        expect(read?.name.startsWith('Neb ula x')).toBe(true);
        expect(Object.keys(read ?? {})).not.toEqual(expect.arrayContaining(['uuid']));
        expect(Object.keys(read ?? {})).not.toEqual(expect.arrayContaining(['sourceId']));
    });
});

describe('comparing looks', () => {
    const look = {
        gui: 'dark',
        accent: {primaryColor: '#ffffff', direction: 90},
        wallpaper: {url: '', opacity: 0.3, history: []},
        fonts: {system: [], google: []},
        appearance: {}
    };

    test('ignores names, field order, history and layouts added on this device', () => {
        expect(hasSameLook(look, {
            ...look,
            name: 'Renamed',
            accent: {direction: 90, primaryColor: '#ffffff'},
            wallpaper: {...look.wallpaper, history: ['a']},
            appearance: {styles: {}}
        })).toBe(true);
    });

    test('sees changes', () => {
        expect(hasSameLook(look, {...look, gui: 'light'})).toBe(false);
        expect(hasSameLook(look, {...look, wallpaper: {...look.wallpaper, url: 'https://a.example/b.png'}})).toBe(false);
        expect(hasSameLook({...look, appearance: {styles: {a: 1}}}, look)).toBe(false);
    });
});
