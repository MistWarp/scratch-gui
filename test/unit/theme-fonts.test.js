import {applyThemeFonts, removeThemeFonts} from '../../src/lib/themes/fonts.js';

const themeFontSelector = () => {
    const css = document.getElementById('theme-fonts').textContent;
    return css.slice(css.lastIndexOf(';', css.indexOf('{')) + 1, css.indexOf('{')).trim();
};
const matchesThemeFont = element => themeFontSelector().split(/,\s*(?=html\||svg\||\.)/)
    .some(selector => {
        const [, namespace, rest] = /^(?:(html|svg)\|)?([^]*)$/.exec(selector);
        const uri = {html: 'http://www.w3.org/1999/xhtml', svg: 'http://www.w3.org/2000/svg'}[namespace];
        return (!uri || element.namespaceURI === uri) && element.matches(rest);
    });

describe('theme fonts', () => {
    beforeEach(async () => {
        document.body.innerHTML = '';
        await applyThemeFonts({system: ['Comic Sans MS']});
    });

    afterEach(() => {
        removeThemeFonts();
        document.body.innerHTML = '';
    });

    test('apply to editor interface text', () => {
        document.body.innerHTML = '<div><button><span>Costumes</span></button></div>';
        expect(matchesThemeFont(document.querySelector('span'))).toBe(true);
    });

    test('reach block text without matching every other shape in a script', () => {
        document.body.innerHTML = '<svg><g><path></path><text class="blocklyText">say</text>' +
            '<text>frame</text></g></svg>';
        const texts = document.querySelectorAll('text');
        expect(matchesThemeFont(texts[0])).toBe(true);
        expect(matchesThemeFont(texts[1])).toBe(true);
        expect(matchesThemeFont(document.querySelector('path'))).toBe(false);
        expect(matchesThemeFont(document.querySelector('g'))).toBe(false);
    });

    test('leave alone the text that paper measures for costume bounds', () => {
        document.body.innerHTML = '<span style="visibility: hidden; font-family: Sans Serif;">' +
            '<svg><text><tspan>123123123123</tspan></text></svg></span>';
        expect(matchesThemeFont(document.querySelector('span'))).toBe(false);
        expect(matchesThemeFont(document.querySelector('text'))).toBe(false);
        expect(matchesThemeFont(document.querySelector('tspan'))).toBe(false);
    });

    test('apply inside windows that set a font of their own', () => {
        document.body.innerHTML = '<div class="addon-window" style="font-family: Helvetica;">' +
            '<div style="font-family: Arial;"><button>Close</button></div></div>';
        expect(matchesThemeFont(document.querySelector('button'))).toBe(true);
    });

    test('keep the stylesheet in place when the fonts have not changed', async () => {
        const style = document.getElementById('theme-fonts');
        await applyThemeFonts({system: ['Comic Sans MS']});
        expect(document.getElementById('theme-fonts')).toBe(style);
        await applyThemeFonts({system: ['Papyrus']});
        expect(style.isConnected).toBe(false);
        expect(document.querySelectorAll('#theme-fonts')).toHaveLength(1);
        expect(document.getElementById('theme-fonts').textContent).toContain('Papyrus');
    });
});
