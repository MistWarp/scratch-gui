import {afterEach, expect, jest, test} from '@jest/globals';
import {local} from '../../../src/modules/storage';
import {
    attachCategoryDisplay, exportCategoryDisplay, getCategoryDisplay, importCategoryDisplay,
    installCategoryButtons, setCategoryDisplay
} from '../../../src/modules/category-display';

afterEach(() => {
    local.remove('tw:addons');
    local.remove('mw:category-display');
});

test.each([[true, true], [false, true], [true, false], [false, false]])(
    'keeps icons %s separate from hidden names %s through migration and backups', (icons, hidden) => {
        local.writeJSON('tw:addons', {
            'block-palette-icons': {enabled: icons},
            'no-category-text': {enabled: hidden, iconScale: 153, iconSpacing: 67}
        });
        const expected = {icons, names: !hidden, scale: 153, spacing: 67};
        expect(getCategoryDisplay()).toEqual(expected);
        const backup = exportCategoryDisplay();
        setCategoryDisplay({icons: !icons, names: hidden, scale: 50, spacing: 10});
        expect(getCategoryDisplay().icons).toBe(!icons);
        importCategoryDisplay(backup);
        expect(getCategoryDisplay()).toEqual(expected);
    }
);

test('partial imports keep valid choices and update only mounted workspaces', () => {
    const element = document.createElement('div');
    const detach = attachCategoryDisplay(element);
    expect(getCategoryDisplay()).toEqual({icons: false, names: true, scale: 100, spacing: 50});
    importCategoryDisplay({'no-category-text': {enabled: true, settings: {iconSpacing: 201, iconScale: 200}}});
    expect(element.hasAttribute('data-category-icons')).toBe(false);
    expect(element.hasAttribute('data-category-compact')).toBe(true);
    expect(element.style.getPropertyValue('--category-size')).toBe('5rem');
    expect(element.style.getPropertyValue('--category-gap')).toBe('0.25rem');
    detach();
    importCategoryDisplay({'block-palette-icons': {enabled: true}});
    expect(element.hasAttribute('data-category-icons')).toBe(false);
    expect(getCategoryDisplay()).toEqual({icons: true, names: false, scale: 200, spacing: 50});
});

test('category controls keep their translated names and keyboard activation', () => {
    const select = jest.fn();
    const category = {
        item_: document.createElement('div'),
        label_: document.createElement('div'),
        parent_: {parent_: {setSelectedItem: select}},
        createDom: jest.fn<() => void>()
    };
    category.label_.textContent = 'Mouvement';
    installCategoryButtons({Category: {prototype: category}});
    category.createDom();
    expect(category.item_.title).toBe('Mouvement');
    expect(category.item_.tabIndex).toBe(0);
    for (const key of ['Enter', ' ', 'Escape']) category.item_.dispatchEvent(new KeyboardEvent('keydown', {key}));
    expect(select).toHaveBeenCalledTimes(2);
});

test('a rejected write keeps the new display for this session until storage recovers', () => {
    const write = jest.spyOn(local, 'writeJSON').mockReturnValueOnce(false);
    const current = getCategoryDisplay();
    setCategoryDisplay({...current, icons: true});
    expect(getCategoryDisplay().icons).toBe(true);
    write.mockRestore();
    setCategoryDisplay(current);
    expect(getCategoryDisplay()).toEqual(current);
});
