import {describe, expect, test} from '@jest/globals';
import {
    fontFamilyList, fontNames, imageAddress, isThemeColor, isThemeValue, readProjectTheme, readThemeAccent
} from '../../../src/modules/theme-values';

const COLORS = [
    '#fff', '#ffff', '#8458b5', '#8458B5cc', 'rgb(1, 2, 3)', 'rgba(0, 0, 0, .3)', 'rgb(1 2 3 / 50%)',
    'hsla(330, 80%, 70%, 1)', 'hsl(120deg 50% 50%)', 'oklab(0.75 0.12 -0.08 / 0.35)', 'oklch(0.7 0.1 120)',
    'white', 'transparent'
];
const NAMES = new Set(['ui-primary', 'ui-white', 'constructor', 'nested']);
const VALUES = [
    ...COLORS, 'none', 'dark', 'invert(100%)', 'grayscale(100%) brightness(1.7)', 'brightness(0) invert(100%)',
    'linear-gradient(90deg, rgba(1, 2, 3, 0.8) 0%, rgba(4, 5, 6, 0.8) 100%)',
    'linear-gradient(to right, #fff, #000 40% 60%, red)',
    'linear-gradient(oklab(0.7 0.1 0.1), oklab(0.8 0.1 0.1) 33.333333333333336%)'
];
const REFUSED = [
    '', ' ', 'var(--ui-primary)', 'url(a.png)', 'url("a.png")', 'image-set("a.png" 1x)', 'env(a)', 'attr(a)',
    '#ff', '#fffff', '#fffffff', '#fff;', '#fff; color: red', '#fff}', 'red blue', 'red, blue', '"red"', '\\72 ed',
    '#fff/**/', '#fff !important', 'rgb(1, 2)', 'rgb(1, 2, 3', 'rgb(1, 2, 3) red', 'rgb(var(--a), 2, 3)',
    'linear-gradient(red)', 'linear-gradient(red, blue', 'linear-gradient(red, blue), linear-gradient(red, blue)',
    'linear-gradient(red, url(a.png))', 'linear-gradient(red, blue)\nred', '#fff\n', 'invert(url(a))', 'a'.repeat(31),
    `linear-gradient(${Array(500).fill('#ffffff')
        .join(', ')})`
];

describe('theme values', () => {
    test('accept the values themes are made of', () => {
        expect(COLORS.filter(value => !isThemeColor(value))).toEqual([]);
        expect(VALUES.filter(value => !isThemeValue(value))).toEqual([]);
    });

    test('refuse everything else', () => {
        expect(REFUSED.filter(isThemeValue)).toEqual([]);
        expect([null, 5, {}, ['red'], {toString: () => 'red'}].filter(isThemeValue)).toEqual([]);
        expect(isThemeColor('linear-gradient(red, blue)')).toBe(false);
    });

    test('answer quickly for long text', () => {
        const started = Date.now();
        const long = [
            `linear-gradient(${'red '.repeat(990)}`, `rgb(${'1'.repeat(3900)}`, `rgb(${' '.repeat(3900)}`,
            `linear-gradient(${'1 '.repeat(1900)}`, `linear-gradient(red${' '.repeat(3900)}`, 'invert(1) '.repeat(390)
        ];
        expect(long.filter(isThemeValue)).toEqual([]);
        expect(Date.now() - started).toBeLessThan(500);
    });

    test('keep plain font names and quote them', () => {
        const names = ['Comic Sans MS', ' Orbitron ', 'Noto Sans 日本語', 'M+ 1p', 'O\'Neil', 'Font (Bold)'];
        expect(fontNames(names)).toEqual(names.map(name => name.trim()));
        expect(fontNames(['a"b', 'a\\b', 'a\nb', 'a;b', 'a{b}', 'a:b', 'a/b', '<a>', '', 5, null, 'a'.repeat(101)]))
            .toEqual([]);
        expect(fontNames('Arial')).toEqual([]);
        expect(fontFamilyList(['Arial', 'a"b'])).toEqual(['"Arial"']);
    });

    test('write image addresses so they stay inside quotes', () => {
        expect(imageAddress(' https://example.com/a.png ')).toBe('https://example.com/a.png');
        expect(imageAddress('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
        expect(imageAddress('https://example.com/a"b\\c\nd\fe')).toBe('https://example.com/a%22b%5Cc%0Ad%0Ce');
        expect(['a.png', '//a/b.png', 'javascript:1', 'data:text/css,a', '', null, {}].map(imageAddress).join(''))
            .toBe('');
    });
});

describe('theme accents', () => {
    test('keep a normal accent as it is', () => {
        const accent = {
            colors: [{color: '#0080ff', position: 8.116319444444445}, {color: '#2c3e50', position: 100}],
            direction: '42',
            primaryColor: '#0080ff'
        };
        expect(readThemeAccent(accent, NAMES)).toEqual(accent);
        expect(readThemeAccent('rotur', NAMES)).toBe('rotur');
        expect(readThemeAccent(null, NAMES)).toBeNull();
    });

    test('keep only allowed names and values', () => {
        const fields = JSON.parse(`{
            "guiColors": {
                "ui-primary": "#fff", "ui-white": "url(a)", "a;b": "red", "theme-font": "red", "constructor": "red", "__proto__": "red",
                "nested": {"a": "red"}
            },
            "blockColors": {
                "text": "#fff", "stackGlowSize": 4, "workspace": "var(--a)", "list": ["red"],
                "motion": {"primary": "red", "secondary": "url(a)", "deep": {"a": "red"}},
                "constructor": {"prototype": "red"}
            },
            "primaryColor": "red", "direction": "1deg", "extra": "red"
        }`) as unknown;
        expect(readThemeAccent(fields, NAMES)).toEqual({
            guiColors: {'ui-primary': '#fff'},
            blockColors: {text: '#fff', stackGlowSize: 4, motion: {primary: 'red'}}
        });
    });

    test('drop gradient stops that are not colors and place stops without a position', () => {
        expect(readThemeAccent({colors: [
            {color: 'red'}, {color: 'url(a)', position: 5}, null, 'red', {color: 'blue', position: 'x'}
        ]}, NAMES)).toEqual({colors: [{color: 'red', position: 0}, {color: 'blue', position: 100}]});
    });
});

describe('project themes', () => {
    test('use fonts and pictures only from the project or the device', () => {
        const theme = readProjectTheme({kind: 'custom',
            data: {
                name: 'Mine',
                gui: 'dark',
                wallpaper: {url: 'https://example.com/a.png', opacity: 0.4, gridVisible: false, history: ['https://a/b']},
                fonts: {google: ['Orbitron'], system: ['Arial', 'a"b'], history: ['Lato']}
            }});
        expect(theme).toEqual({kind: 'custom',
            data: {
                name: 'Mine',
                gui: 'dark',
                wallpaper: {url: '', opacity: 0.4, darkness: 0, gridVisible: false, history: []},
                fonts: {google: [], system: ['Orbitron', 'Arial'], history: []}
            }});
    });

    test('keep a picture stored in the project', () => {
        const url = 'data:image/png;base64,AAAA';
        expect(readProjectTheme({kind: 'standard', data: {wallpaper: {url}}})?.data.wallpaper)
            .toMatchObject({url});
    });

    test('refuse other shapes', () => {
        expect([null, 'custom', {}, {kind: 'custom'}, {kind: 'other', data: {}}, {kind: 'custom', data: []}]
            .map(readProjectTheme)
            .filter(Boolean)).toEqual([]);
    });
});
