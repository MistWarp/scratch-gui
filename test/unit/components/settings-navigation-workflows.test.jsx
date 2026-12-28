import React from 'react';

jest.mock('editor-msgs', () => ({'en': {}, 'es-419': {}}));

import {shallowWithIntl} from '../../helpers/intl-helpers.jsx';
import {SettingsModalComponent} from '../../../src/components/tw-settings-modal/settings-modal.jsx';
import {ModalSidebarItem} from '../../../src/components/modal-sidebar/modal-sidebar.jsx';

describe('settings navigation', () => {
    test('groups pages into task destinations and preserves existing tab IDs', () => {
        const modal = shallowWithIntl(<SettingsModalComponent onClose={jest.fn()} />);
        const labels = modal.find(ModalSidebarItem).map(item => item.prop('label'));
        expect(labels).toEqual(['Project', 'Editor', 'Blocks', 'Theme', 'Saving and history',
            'Developer tools', 'Keyboard shortcuts', 'Language', 'Privacy']);
        modal.find(ModalSidebarItem).filterWhere(item => item.prop('label') === 'Theme')
            .simulate('click');
        expect(modal.state('currentView')).toBe('theme');
        expect(modal.find('SettingsTabs').prop('page').tabs.map(tab => tab.id))
            .toEqual(['theme', 'appearance', 'wallpaper', 'fonts', 'customThemes']);
    });
});

describe('settings search', () => {
    test('filters the sidebar by page titles and setting text', () => {
        const modal = shallowWithIntl(<SettingsModalComponent onClose={jest.fn()} />);
        modal.setState({searchQuery: 'backpack'});
        expect(modal.find(ModalSidebarItem).map(item => item.prop('label'))).toEqual(['Editor › Interface']);
        modal.find(ModalSidebarItem).simulate('click');
        expect(modal.state('currentView')).toBe('editor');

        modal.setState({searchQuery: 'no setting has this name'});
        expect(modal.find(ModalSidebarItem)).toHaveLength(0);
        expect(modal.find('p[role="status"]').text()).toBe('No settings match');
    });

    test('Addons result opens the addon settings window', () => {
        const onClose = jest.fn();
        const onClickAddonSettings = jest.fn();
        const modal = shallowWithIntl(
            <SettingsModalComponent
                onClickAddonSettings={onClickAddonSettings}
                onClose={onClose}
            />
        );
        modal.setState({searchQuery: 'addons'});
        modal.find(ModalSidebarItem).filterWhere(item => item.prop('label') === 'Addons')
            .simulate('click');
        expect(onClose).toHaveBeenCalled();
        expect(onClickAddonSettings).toHaveBeenCalled();
    });
});

test.each([
    ['pause', 'stage'],
    ['frame step', 'stage'],
    ['store theme', 'general'],
    ['menu bar text', 'theme'],
    ['cat eyes', 'blocks'],
    ['default branch', 'versionControl'],
    ['jump to definition', 'palette']
])('Enter on %s opens the correct tab', (searchQuery, currentView) => {
    const modal = shallowWithIntl(<SettingsModalComponent onClose={jest.fn()} />);
    modal.setState({searchQuery});
    expect(modal.find(ModalSidebarItem)).toHaveLength(1);
    modal.instance().handleSearchKeyDown({key: 'Enter', preventDefault: jest.fn()});
    expect(modal.state('currentView')).toBe(currentView);
    expect(modal.state('mobileView')).toBe('content');
});

test('only exposes addons when the editor can open them and passes the selected ID', () => {
    const onClickAddonSettings = jest.fn();
    const modal = shallowWithIntl(<SettingsModalComponent onClose={jest.fn()} />);
    modal.setState({searchQuery: 'gamepad support'});
    expect(modal.find(ModalSidebarItem)).toHaveLength(0);
    modal.setProps({onClickAddonSettings});
    modal.find(ModalSidebarItem).simulate('click');
    expect(onClickAddonSettings).toHaveBeenCalledWith('gamepad');
});

test.each([
    ['variables', 'variableManager'],
    ['extension', 'palette'],
    ['operator', 'palette']
])('Enter on %s prefers the built-in control to a similarly named addon', (searchQuery, currentView) => {
    const onClickAddonSettings = jest.fn();
    const modal = shallowWithIntl(
        <SettingsModalComponent
            onClose={jest.fn()}
            onClickAddonSettings={onClickAddonSettings}
        />
    );
    modal.setState({searchQuery});
    modal.instance().handleSearchKeyDown({key: 'Enter', preventDefault: jest.fn()});
    expect(modal.state('currentView')).toBe(currentView);
    expect(onClickAddonSettings).not.toHaveBeenCalled();
});

test.each([
    ['onion skinning', 'Onion skinning', 'editor'],
    ['2d color picker', 'Costume color picker', 'editor'],
    ['remove fencing', 'Let sprites move off the stage', 'experimental'],
    ['hide backpack', 'Show backpack', 'editor'],
    ['width', 'Stage size', 'general'],
    ['fps', 'Frame rate', 'general'],
    ['store theme', 'Store settings in project', 'general'],
    ['warp timer', 'Check for loops that could freeze the editor', 'experimental'],
    ['interpolation', 'Smoother movement', 'general']
])('searching the old label %s shows its new name and location', (searchQuery, label, view) => {
    const modal = shallowWithIntl(<SettingsModalComponent onClose={jest.fn()} />);
    modal.setState({searchQuery});
    const result = modal.find(ModalSidebarItem).first();
    expect(result.prop('description')).toBe(label);
    result.simulate('click');
    expect(modal.state('currentView')).toBe(view);
});
