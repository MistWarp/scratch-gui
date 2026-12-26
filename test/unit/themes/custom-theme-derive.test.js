import {CustomTheme, customThemeManager} from '../../../src/lib/themes/custom-themes.js';

const gradient = {
    direction: '90',
    colors: [{color: '#123456', position: 0}, {color: '#abcdef', position: 100}]
};

test('deriving a saved gradient theme deselects it without losing its colors', () => {
    const imported = CustomTheme.import({
        uuid: 'custom-theme-test',
        name: 'Test',
        gui: 'dark',
        blocks: 'three',
        accent: gradient
    });
    customThemeManager.themes.set(imported.uuid, imported);

    const derived = imported.setAppearance({menuBarLayout: {orders: {}, hidden: ['file']}});

    expect(derived.uuid).not.toBe(imported.uuid);
    expect(customThemeManager.getTheme(derived.uuid)).toBeNull();
    expect(derived.getGuiColors()).toEqual(imported.getGuiColors());
});

test('Scratch Theme source identity survives local export and import', () => {
    const imported = CustomTheme.import({
        name: 'Marketplace theme',
        gui: 'light',
        blocks: 'three',
        accent: gradient,
        sourceId: 'remote-1'
    });

    const restored = CustomTheme.import(imported.export());

    expect(restored.sourceId).toBe('remote-1');
    expect(restored.export().sourceId).toBe('remote-1');
});

test('own interface and block colours survive export, import and copying', () => {
    const colors = {ui: {panel: '#203a6b'}, blocks: {motion: '#e63946'}};
    const imported = CustomTheme.import({name: 'Loud', gui: 'dark', blocks: 'three', accent: gradient, colors});
    const copies = [
        CustomTheme.import(imported.export()),
        customThemeManager.describeTheme(imported, 'Copy'),
        imported.setAppearance({})
    ];
    for (const copy of [imported, ...copies]) {
        expect(copy.getGuiColors()['ui-white']).toBe('#203a6b');
        expect(copy.getBlockColors().motion.primary).toBe('#e63946');
    }
});

test('choosing another interface or block style drops the colours made for the old one', () => {
    const colors = {ui: {panel: '#203a6b'}, blocks: {motion: '#e63946'}};
    const imported = CustomTheme.import({name: 'Loud', gui: 'dark', blocks: 'three', accent: gradient, colors});
    expect(imported.set('gui', 'light').colors).toEqual({ui: {}, blocks: colors.blocks});
    expect(imported.set('blocks', 'dark').colors).toEqual({ui: colors.ui, blocks: {}});
});

test('imported colours can only be colours', () => {
    const theme = CustomTheme.import({
        name: 'Bad',
        gui: 'dark',
        blocks: 'three',
        accent: gradient,
        colors: {ui: {panel: 'url(https://evil.example)', unknown: '#ffffff'}, blocks: {motion: 'red;}'}}
    });
    expect(theme.colors).toEqual({ui: {}, blocks: {}});
});

test('own block colours give the workspace a new identity so its blocks are rebuilt', () => {
    const plain = CustomTheme.import({name: 'Plain', gui: 'light', blocks: 'three', accent: gradient});
    const colored = CustomTheme.import({...plain.export(), colors: {blocks: {motion: '#112233'}}});
    const recolored = CustomTheme.import({...plain.export(), colors: {blocks: {motion: '#445566'}}});
    const panelOnly = CustomTheme.import({...plain.export(), colors: {ui: {panel: '#112233'}}});

    expect(colored.getBlocksThemeId()).not.toBe(plain.getBlocksThemeId());
    expect(colored.getBlocksThemeId()).not.toBe(recolored.getBlocksThemeId());
    expect(colored.set('accent', 'red').getBlocksThemeId()).toBe(colored.getBlocksThemeId());
    expect(panelOnly.getBlocksThemeId()).toBe(plain.getBlocksThemeId());
});
