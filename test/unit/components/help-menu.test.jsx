import React from 'react';

import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import {HelpMenu} from '../../../src/components/menu-bar/help-menu.jsx';
import {validateHelpRegistry} from '../../../src/lib/help/index.js';

jest.mock('../../../src/lib/shortcuts/command-palette.js', () => ({
    getCommandPaletteKey: () => 'Ctrl+K',
    openCommandPalette: jest.fn()
}));

const renderMenu = props => mountWithIntl(
    <HelpMenu
        open
        onOpenHelp={jest.fn()}
        onOpenShortcuts={jest.fn()}
        onRequestClose={jest.fn()}
        onRequestOpen={jest.fn()}
        {...props}
    />
);

describe('HelpMenu', () => {
    test('lists help, release notes, shortcuts, the command palette, and feedback', () => {
        const wrapper = renderMenu();
        const items = wrapper.find('[role="menuitem"]').map(item => item.text());
        expect(items).toEqual([
            'Open help',
            'What’s new',
            'Keyboard shortcuts',
            'Command paletteCtrl+K',
            'Send feedback'
        ]);
        expect(wrapper.find('[data-mw-item="help"]').first()
            .prop('aria-label')).toBe('Help');
    });

    test('closes the menu before opening help or the shortcuts page', () => {
        const onOpenHelp = jest.fn();
        const onOpenShortcuts = jest.fn();
        const onRequestClose = jest.fn();
        const wrapper = renderMenu({onOpenHelp, onOpenShortcuts, onRequestClose});
        wrapper.find('[role="menuitem"]').at(0)
            .simulate('click');
        wrapper.find('[role="menuitem"]').filterWhere(item => item.text() === 'Keyboard shortcuts')
            .simulate('click');
        expect(onRequestClose).toHaveBeenCalledTimes(2);
        expect(onOpenHelp).toHaveBeenCalledTimes(1);
        expect(onOpenShortcuts).toHaveBeenCalledTimes(1);
    });

    test('opens release notes from the keyboard after closing the menu', () => {
        const onRequestClose = jest.fn();
        const onOpen = jest.fn();
        const wrapper = renderMenu({onRequestClose});
        window.addEventListener('mw-open-updates', onOpen);
        try {
            wrapper.find('[role="menuitem"]').filterWhere(item => item.text() === 'What’s new')
                .simulate('keydown', {key: 'Enter'});
            expect(onRequestClose).toHaveBeenCalledTimes(1);
            expect(onOpen).toHaveBeenCalledTimes(1);
        } finally {
            window.removeEventListener('mw-open-updates', onOpen);
            wrapper.unmount();
        }
    });

    test('opens the feedback page in a new tab', () => {
        const open = jest.spyOn(window, 'open').mockImplementation(() => null);
        const wrapper = renderMenu();
        wrapper.find('[role="menuitem"]').filterWhere(item => item.text() === 'Send feedback')
            .simulate('click');
        expect(open.mock.calls.map(call => call[0])).toEqual(['/roadmap']);
        open.mockRestore();
    });
});

test('help registry entries stay valid', () => {
    expect(validateHelpRegistry()).toBe(true);
});
