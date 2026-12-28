import React from 'react';
import configureStore from 'redux-mock-store';
import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import AddonWindow from '../../../src/addons/window-system/window.jsx';
import {finishUpdate, UpdateToast} from '../../../src/components/update-toast/update-toast.jsx';
import {recentReleases} from '../../../src/modules/updates';

const mountToast = projectChanged => {
    const store = configureStore()({
        locales: {isRtl: false, locale: 'en', messages: {}},
        scratchGui: {projectChanged}
    });
    const wrapper = mountWithIntl(<UpdateToast />, {context: {store}});
    wrapper.setState({deployedId: 'abcdef0123456', critical: true});
    return wrapper;
};

describe('update toast', () => {
    test('the editor reuses one nonmodal window while the workspace stays focusable', () => {
        const editor = document.body.appendChild(document.createElement('input'));
        const wrapper = mountToast(false);
        try {
            wrapper.setProps({editorWindow: AddonWindow});
            wrapper.setState({critical: false});
            window.dispatchEvent(new Event('mw-open-updates'));
            const panel = document.querySelector('.mw-updates-window');
            expect(panel.querySelector('.addon-window-title').textContent).toBe('What’s new');
            expect(panel.querySelector('.resize-se')).toBeTruthy();
            editor.focus();
            expect(document.activeElement).toBe(editor);
            window.dispatchEvent(new Event('mw-open-updates'));
            expect(document.querySelectorAll('.mw-updates-window')).toHaveLength(1);
            expect(panel.contains(document.activeElement)).toBe(true);
            panel.querySelector('.addon-window-btn-close').click();
            expect(document.querySelector('.mw-updates-window')).toBeNull();
            expect(document.activeElement).toBe(editor);
        } finally {
            wrapper.unmount();
            editor.remove();
        }
    });

    test('routine updates appear only inside release notes', () => {
        const wrapper = mountToast(false);
        wrapper.setState({critical: false});
        expect(wrapper.html()).toBeNull();
        wrapper.setState({open: true});
        expect(wrapper.text()).toContain('An update is available.');
        expect(wrapper.text()).toContain('copy any drafts');
        expect(wrapper.text()).toContain(recentReleases()[0].changes[0]);
        wrapper.unmount();
    });

    test('an addon request leaves the decision in this tab', () => {
        const wrapper = mountToast(true);
        wrapper.setState({critical: false});
        window.dispatchEvent(new Event('mw-addon-reload'));
        wrapper.update();
        expect(wrapper.text()).toContain('apply addon changes');
        expect(wrapper.text()).toContain('save your project');
        wrapper.unmount();
    });

    test('hides build ids in a tooltip and can be dismissed', () => {
        const wrapper = mountToast(false);
        expect(wrapper.text()).toContain('A critical MistWarp update is available.');
        expect(wrapper.text()).not.toContain('abcdef0');
        expect(wrapper.find('[title]').first()
            .prop('title')).toContain('abcdef0');

        wrapper.find('button').filterWhere(node => node.text() === 'Later')
            .simulate('click');
        expect(wrapper.html()).toBeNull();
    });

    test('suggests saving first when the project has unsaved changes', () => {
        const wrapper = mountToast(true);
        expect(wrapper.text()).toContain('You have unsaved changes, so save your project before reloading.');
    });

    test('reloading leaves caches alone until the new page has loaded', () => {
        const originalLocation = window.location;
        const replace = jest.fn();
        const keys = jest.fn(() => Promise.resolve([]));
        window.caches = {keys, delete: jest.fn()};
        Object.defineProperty(window, 'location', {
            configurable: true,
            value: {href: 'https://example.com/editor#1', replace}
        });
        try {
            const wrapper = mountToast(true);
            wrapper.setState({open: true});
            wrapper.find('button').filterWhere(node => node.text() === 'Reload')
                .simulate('click');
            expect(replace).toHaveBeenCalledWith('https://example.com/editor?mw-update=abcdef0123456#1');
            expect(keys).not.toHaveBeenCalled();
        } finally {
            Object.defineProperty(window, 'location', {configurable: true, value: originalLocation});
            delete window.caches;
        }
    });

    test('the next page load clears old caches and tidies the URL', async () => {
        window.history.replaceState(null, '', '/editor?mw-update=abc&x=1#5');
        const deleted = [];
        window.caches = {
            keys: () => Promise.resolve(['mistwarp-cache-v2', 'other', 'mistwarp-runtime-v2']),
            delete: name => {
                deleted.push(name);
                return Promise.resolve(true);
            }
        };
        try {
            await finishUpdate();
            expect(deleted).toEqual(['mistwarp-cache-v2', 'mistwarp-runtime-v2']);
            expect(window.location.search).toBe('?x=1');
            expect(window.location.hash).toBe('#5');

            deleted.length = 0;
            await finishUpdate();
            expect(deleted).toEqual([]);
        } finally {
            delete window.caches;
            window.history.replaceState(null, '', '/');
        }
    });
});
