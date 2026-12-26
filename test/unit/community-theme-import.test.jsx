import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter, Route, Routes, useLocation} from 'react-router-dom';

import ThemeImport from '../../src/community/pages/ThemeImport.jsx';
import {customThemeManager} from '../../src/lib/themes/custom-themes.js';
import {applyThemeVisuals, detectTheme} from '../../src/lib/themes/themePersistance.js';
import {downloadTheme, ThemeImportError} from '../../src/modules/theme-import';

jest.mock('../../src/community/UserContext.jsx', () => ({useUser: () => ({user: null, loading: false})}));
jest.mock('../../src/community/components/ThemePreview.jsx', () => ({theme}) => <span data-preview={theme.name} />);
jest.mock('../../src/modules/theme-import', () => ({
    ...jest.requireActual('../../src/modules/theme-import'),
    downloadTheme: jest.fn()
}));

const SITE_LINK = 'https://theme.mistwarp.org/api/theme/download?uuid=theme-1&platform=mistwarp&format=theme';
const file = (changes = {}) => ({themes: [{
    uuid: 'theme-1',
    name: 'Nebula',
    author: 'flufi',
    gui: 'midnight',
    blocks: 'three',
    accent: {colors: [{color: '#8458b5', position: 0}, {color: '#9966ff', position: 100}], direction: 135},
    ...changes
}]});

const Library = () => <span data-library={useLocation().search} />;
const open = async address => {
    let wrapper;
    await act(async () => {
        wrapper = mount(
            <MemoryRouter
                initialEntries={[`/themes/import?${new URLSearchParams({theme: address})}`]}
                future={{v7_startTransition: true, v7_relativeSplatPath: true}}
            >
                <Routes>
                    <Route
                        path="/themes/import"
                        element={<ThemeImport />}
                    />
                    <Route
                        path="/mystuff"
                        element={<Library />}
                    />
                    <Route
                        path="/themes"
                        element={<span />}
                    />
                </Routes>
            </MemoryRouter>
        );
    });
    wrapper.update();
    return wrapper;
};
const button = (wrapper, label) => wrapper.find('button').filterWhere(item => item.text() === label);
const press = async (wrapper, label) => {
    await act(async () => {
        button(wrapper, label).simulate('click');
    });
    wrapper.update();
};
const pageColor = () => document.documentElement.style.getPropertyValue('--looks-secondary');

describe('theme import page', () => {
    beforeEach(() => {
        localStorage.clear();
        customThemeManager.loadCustomThemes(true);
        applyThemeVisuals(detectTheme());
        downloadTheme.mockReset();
        downloadTheme.mockResolvedValue(file());
    });

    test('previews without saving, survives a theme refresh, and gives the old theme back', async () => {
        const own = pageColor();
        const wrapper = await open(SITE_LINK);
        expect(wrapper.text()).toContain('Nebula');
        expect(wrapper.text()).toContain('by flufi');
        const previewed = pageColor();
        expect(previewed).not.toBe(own);
        applyThemeVisuals(detectTheme());
        expect(pageColor()).toBe(previewed);
        expect(customThemeManager.getAllThemes()).toHaveLength(0);
        expect(localStorage.getItem('tw:theme')).toBeNull();
        wrapper.unmount();
        expect(pageColor()).toBe(own);
    });

    test('adds the theme once and opens the library without applying it', async () => {
        const own = pageColor();
        const wrapper = await open(SITE_LINK);
        await press(wrapper, 'Add to library');
        const [saved] = customThemeManager.getAllThemes();
        expect(saved).toMatchObject({name: 'Nebula', author: 'flufi', sourceId: 'theme-1'});
        expect(wrapper.find('[data-library]').prop('data-library')).toBe(`?section=themes&saved=${saved.uuid}`);
        expect(localStorage.getItem('tw:theme')).toBeNull();
        expect(pageColor()).toBe(own);
        wrapper.unmount();

        customThemeManager.loadCustomThemes(true);
        const again = await open(SITE_LINK);
        expect(again.text()).toContain('already in your library as "Nebula"');
        expect(button(again, 'Add to library')).toHaveLength(0);
        again.unmount();
    });

    test('keeps an edited copy beside a different version', async () => {
        const first = await open(SITE_LINK);
        await press(first, 'Add to library');
        first.unmount();
        const [saved] = customThemeManager.getAllThemes();
        customThemeManager.updateTheme(saved.uuid, {gui: 'light'});
        const wrapper = await open(SITE_LINK);
        expect(wrapper.text()).toContain('different version of this theme, "Nebula"');
        await press(wrapper, 'Add to library');
        expect(customThemeManager.getAllThemes().map(theme => [theme.name, theme.gui]))
            .toEqual([['Nebula', 'light'], ['Nebula (2)', 'midnight']]);
        wrapper.unmount();
    });

    test('asks before downloading from another site', async () => {
        const wrapper = await open('https://example.com/theme.json');
        expect(wrapper.text()).toContain('Download a theme from example.com?');
        expect(downloadTheme).not.toHaveBeenCalled();
        await press(wrapper, 'Download theme');
        expect(downloadTheme).toHaveBeenCalledTimes(1);
        expect(wrapper.text()).toContain('Nebula');
        wrapper.unmount();
    });

    test('leaves outside pictures and fonts out until the theme is added', async () => {
        const wallpaper = {url: 'https://example.com/a.png', opacity: 0.5, darkness: 0, gridVisible: true};
        downloadTheme.mockResolvedValue(file({wallpaper, fonts: {google: ['Pacifico'], system: []}}));
        const wrapper = await open(SITE_LINK);
        expect(wrapper.text()).toContain('a wallpaper and fonts from other sites');
        expect(document.head.innerHTML).not.toContain('fonts.googleapis.com');
        await press(wrapper, 'Add to library');
        const [saved] = customThemeManager.getAllThemes();
        expect(saved.wallpaper.url).toBe('https://example.com/a.png');
        expect(saved.fonts.google).toEqual(['Pacifico']);
        wrapper.unmount();
    });

    test('explains links and files that do not work', async () => {
        const broken = await open('not a link');
        expect(broken.text()).toContain('This theme link is broken.');
        broken.unmount();

        downloadTheme.mockResolvedValue({hello: 'there'});
        const wrong = await open(SITE_LINK);
        expect(wrong.text()).toContain('not a MistWarp theme');
        expect(button(wrong, 'Try again')).toHaveLength(0);
        wrong.unmount();

        downloadTheme.mockRejectedValue(new ThemeImportError('offline'));
        const offline = await open(SITE_LINK);
        expect(offline.text()).toContain('You are offline.');
        downloadTheme.mockResolvedValue(file());
        await press(offline, 'Try again');
        expect(offline.text()).toContain('Nebula');
        offline.unmount();
    });

    test('says when the library is full and leaves it alone', async () => {
        for (let index = 0; index < 50; index++) {
            customThemeManager.addFromExportData(file({name: `Theme ${index}`, gui: 'light'}));
        }
        const wrapper = await open(SITE_LINK);
        expect(wrapper.text()).toContain('Your library is full.');
        expect(button(wrapper, 'Add to library')).toHaveLength(0);
        wrapper.unmount();
        expect(customThemeManager.getAllThemes()).toHaveLength(50);
    });

    test('does not keep a theme the device could not store', async () => {
        const wrapper = await open(SITE_LINK);
        jest.spyOn(console, 'error').mockImplementation(() => {});
        const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('full');
        });
        await press(wrapper, 'Add to library');
        setItem.mockRestore();
        expect(wrapper.text()).toContain('Could not save this theme on this device.');
        expect(customThemeManager.getAllThemes()).toHaveLength(0);
        wrapper.unmount();
    });
});
