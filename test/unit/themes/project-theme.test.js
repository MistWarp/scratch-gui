import {ACCENT_MAP, GUI_MAP, Theme} from '../../../src/lib/themes';
import {CustomTheme, buildProjectTheme} from '../../../src/lib/themes/custom-themes.js';
import {applyThemeFonts, removeThemeFonts} from '../../../src/lib/themes/fonts.js';
import {applyGuiColors, applyWallpaper} from '../../../src/lib/themes/guiHelpers.js';
import themeVariables from '../../../src/components/theme-still/theme-variables.js';
import {isThemeValue} from '../../../src/modules/theme-values';

const REFERENCE = 'url(https://example.com/a.png)';
const textOf = value => JSON.stringify(value);
const custom = data => ({kind: 'custom', data: {name: 'Mine', gui: 'dark', blocks: 'three', ...data}});

const strings = value => (typeof value === 'object' && value ? Object.values(value).flatMap(strings) : [value])
    .filter(item => typeof item === 'string');

describe('project themes', () => {
    test('built-in colors are all allowed values, apart from references to other theme colors', () => {
        const maps = [...Object.values(GUI_MAP), ...Object.values(ACCENT_MAP)];
        const values = maps.flatMap(map => [...strings(map.guiColors), ...strings(map.blockColors)]);
        expect(values.length).toBeGreaterThan(100);
        expect(values.filter(value => !isThemeValue(value) && !/^var\(--[a-z-]+\)$/.test(value))).toEqual([]);
    });

    test('keep every normal accent the same', () => {
        for (const accent of Object.keys(ACCENT_MAP)) {
            const theme = buildProjectTheme(custom({accent}));
            const own = new Theme(accent, 'dark', 'three');
            expect(theme.getGuiColors()).toEqual(own.getGuiColors());
            expect(theme.getBlockColors()).toEqual(own.getBlockColors());
        }
    });

    test('keep a gradient the same through export and import', () => {
        const accent = {
            colors: [{color: '#ff7081', position: 0}, {color: '#b30012', position: 100}], direction: '180'
        };
        const theme = buildProjectTheme(custom({accent}));
        expect(theme.getGuiColors()['menu-bar-background-image'])
            .toBe('linear-gradient(180deg, rgba(255, 112, 129, 0.8) 0%, rgba(179, 0, 18, 0.8) 100%)');
        expect(theme.export().accent).toEqual(accent);
    });

    test('leave out values that are not theme values, wherever they are', () => {
        const accents = [
            {guiColors: {'ui-primary': REFERENCE, 'looks-secondary': '#123456', [REFERENCE]: 'red'},
                blockColors: {text: REFERENCE, workspace: REFERENCE, motion: {primary: REFERENCE}}},
            {colors: [{color: REFERENCE, position: 0}, {color: '#123456', position: 50},
                {color: '#654321', position: REFERENCE}],
            direction: REFERENCE,
            primaryColor: REFERENCE},
            {primaryColor: REFERENCE},
            REFERENCE
        ];
        for (const accent of accents) {
            const theme = buildProjectTheme(custom({
                accent,
                menuBarForeground: REFERENCE,
                colors: {ui: {page: REFERENCE}, blocks: {motion: REFERENCE}},
                menuBarAlign: REFERENCE,
                fonts: {system: [REFERENCE], google: [REFERENCE]},
                wallpaper: {url: 'https://example.com/a.png'}
            }));
            expect(textOf([
                theme.getGuiColors(), theme.getBlockColors(), theme.fonts, theme.wallpaper, theme.menuBarAlign,
                theme.export().accent, themeVariables(theme)
            ])).not.toContain('example.com');
        }
    });

    test('a theme with nothing usable in its accent still applies', () => {
        for (const value of [REFERENCE, 'none']) {
            const names = Object.keys(new Theme('red', 'dark', 'three').getGuiColors());
            const theme = buildProjectTheme(custom({
                accent: {guiColors: Object.fromEntries(names.map(name => [name, value])), blockColors: {text: value}}
            }));
            document.documentElement.removeAttribute('style');
            applyGuiColors(theme);
            const style = document.documentElement.style;
            expect(style.getPropertyValue('--ui-primary')).toBe(value === 'none' ? 'none' : '#111111');
            expect(style.getPropertyValue('--accent-foreground')).not.toBe('');
            expect(style.cssText).not.toContain('example.com');
        }
    });

    test('only set colors that themes have, so leaving the project clears them', () => {
        const theme = buildProjectTheme(custom({accent: {guiColors: {'bg-card': 'red', 'theme-font': 'cursive'}}}));
        document.documentElement.removeAttribute('style');
        applyGuiColors(theme);
        expect(document.documentElement.style.getPropertyValue('--bg-card')).toBe('');
        expect(document.documentElement.style.getPropertyValue('--theme-font')).toBe('');
    });

    test('check themes that did not come from a project too', () => {
        const theme = new CustomTheme('Mine', '', {guiColors: {'ui-primary': REFERENCE}}, 'light', 'three');
        expect(textOf(theme.getGuiColors())).not.toContain('example.com');
        expect(textOf(theme.set('gui', 'dark').getGuiColors())).not.toContain('example.com');
    });

    test('a theme someone chose keeps its web fonts and wallpaper', () => {
        const theme = CustomTheme.import(custom({
            fonts: {system: [], google: ['Orbitron'], history: []}, wallpaper: {url: 'https://example.com/a.png'}
        }).data);
        expect(theme.fonts.google).toEqual(['Orbitron']);
        expect(theme.wallpaper.url).toBe('https://example.com/a.png');
    });

    test('ignore themes that cannot be read', () => {
        expect(buildProjectTheme(null)).toBeNull();
        expect(buildProjectTheme({kind: 'custom', data: {}})).toBeNull();
        expect(buildProjectTheme(custom({accent: {colors: [{color: 'red', position: 0}]}}))).toBeNull();
    });
});

describe('applying theme fonts and wallpapers', () => {
    afterEach(() => {
        removeThemeFonts();
        document.body.innerHTML = '';
    });

    test('leaves out font names that are not plain names', async () => {
        await applyThemeFonts({system: ['x"; } a { color: red', 'Comic Sans MS']});
        const css = document.getElementById('theme-fonts').textContent;
        expect(css).toContain('"Comic Sans MS", Helvetica Neue');
        expect(css).not.toContain('color: red');
    });

    test('keeps a wallpaper address in one piece', () => {
        document.body.innerHTML = '<div class="blocks-wrapper_a"></div>';
        applyWallpaper({url: 'https://example.com/a"b.png'});
        expect(document.querySelector('div').style.backgroundImage).toContain('https://example.com/a%22b.png');
        applyWallpaper({url: ''});
    });
});
