import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter} from 'react-router-dom';

import SectionMenus from '../../src/community/components/SectionMenus.jsx';
import {clearSectionPreviews} from '../../src/community/section-previews.js';
import api from '../../src/community/api';

jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {
        explore: jest.fn(),
        leaderboard: jest.fn(),
        themes: jest.fn()
    },
    projectUrl: project => `/p/${project.id}`
}));
jest.mock('../../src/community/i18n.jsx', () => ({
    useCommunityIntl: () => ({t: key => key, text: key => key})
}));

let host;
const render = (path = '/') => mount(
    <MemoryRouter
        initialEntries={[path]}
        future={{v7_startTransition: true, v7_relativeSplatPath: true}}
    >
        <SectionMenus ariaLabel="Main" />
    </MemoryRouter>,
    {attachTo: host}
);
const trigger = (wrapper, name) => wrapper.find('nav a').filterWhere(node => node.text() === name);
const rows = wrapper => wrapper.find('#mw-section-menu ul').first()
    .find('a')
    .map(node => node.find('span span').first()
        .text());
const settle = async wrapper => {
    await act(async () => {
        for (let i = 0; i < 10; i++) await Promise.resolve();
    });
    wrapper.update();
};

describe('section menus', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        clearSectionPreviews();
        api.explore.mockResolvedValue({projects: []});
        api.leaderboard.mockResolvedValue({users: []});
        api.themes.mockResolvedValue({themes: []});
        host = document.createElement('div');
        document.body.appendChild(host);
    });
    afterEach(() => host.remove());

    test('opens from the keyboard, moves with the arrows and closes with Escape', async () => {
        const wrapper = render('/themes');
        trigger(wrapper, 'Workshop').simulate('keydown', {key: 'ArrowDown'});
        await settle(wrapper);
        expect(rows(wrapper)).toEqual(['Themes', 'Extensions', 'Documentation', 'Packager']);
        expect(document.activeElement.getAttribute('href')).toBe('/themes');
        expect(document.activeElement.getAttribute('aria-current')).toBe('page');

        wrapper.find('#mw-section-menu').first()
            .simulate('keydown', {key: 'ArrowUp'});
        expect(document.activeElement.textContent).toContain('Packager');

        act(() => {
            document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        });
        wrapper.update();
        expect(wrapper.find('#mw-section-menu').exists()).toBe(false);
        expect(document.activeElement.textContent).toBe('Workshop');
        wrapper.unmount();
    });

    test('moves focus into the menu on pages outside every section', async () => {
        const wrapper = render('/');
        trigger(wrapper, 'Community').simulate('keydown', {key: 'ArrowDown'});
        await settle(wrapper);
        expect(document.activeElement.getAttribute('href')).toBe('/posts');
        wrapper.unmount();
    });

    test('keeps the panel inside the window and lines it up with the trigger in both directions', async () => {
        const rect = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({left: 100});
        const defineSize = (target, name, value) => Object.defineProperty(target, name, {configurable: true, value});
        defineSize(HTMLElement.prototype, 'offsetLeft', 500);
        defineSize(HTMLElement.prototype, 'offsetWidth', 120);
        api.explore.mockResolvedValue({projects: [{id: 'p1', title: 'Alpine', owner: 'Sophie'}]});
        const left = async (width, direction) => {
            defineSize(document.documentElement, 'clientWidth', width);
            host.style.direction = direction;
            const wrapper = render('/');
            wrapper.find('nav').getDOMNode().style.direction = direction;
            trigger(wrapper, 'Projects').simulate('keydown', {key: 'ArrowDown'});
            await settle(wrapper);
            const {transform} = document.getElementById('mw-section-menu').style;
            wrapper.unmount();
            return Number(transform.match(/-?\d+/)[0]);
        };
        expect(await left(1400, 'ltr')).toBe(500);
        expect(await left(1000, 'ltr')).toBe(1000 - 8 - 566 - 100);
        expect(await left(1400, 'rtl')).toBe(500 + 120 - 566);
        expect(await left(400, 'rtl')).toBe(8 - 100);
        rect.mockRestore();
        delete HTMLElement.prototype.offsetLeft;
        delete HTMLElement.prototype.offsetWidth;
        delete document.documentElement.clientWidth;
    });

    test('ignores a section the pointer only brushed past', () => {
        jest.useFakeTimers();
        const wrapper = render('/');
        const item = name => trigger(wrapper, name).closest('div');
        item('Projects').simulate('pointerenter', {pointerType: 'mouse'});
        act(() => {
            jest.advanceTimersByTime(100);
        });
        wrapper.update();
        expect(rows(wrapper)[0]).toBe('Browse');
        item('Community').simulate('pointerenter', {pointerType: 'mouse'});
        item('Community').simulate('pointerleave', {pointerType: 'mouse'});
        act(() => {
            jest.advanceTimersByTime(500);
        });
        wrapper.update();
        expect(rows(wrapper)[0]).toBe('Browse');
        wrapper.unmount();
        jest.useRealTimers();
    });

    test('tries a failed preview again the next time the menu opens', async () => {
        api.explore.mockRejectedValueOnce(new Error('Unavailable'));
        const wrapper = render('/');
        const openMenu = async name => {
            trigger(wrapper, name).simulate('keydown', {key: 'ArrowDown'});
            await settle(wrapper);
        };
        await openMenu('Projects');
        expect(wrapper.find('SectionPreview').exists()).toBe(false);
        api.explore.mockResolvedValue({projects: [{id: 'p1', title: 'Alpine', owner: 'Sophie'}]});
        await openMenu('Community');
        await openMenu('Projects');
        expect(wrapper.find('a[href="/p/p1"]').exists()).toBe(true);
        wrapper.unmount();
    });

    test('opens on the first tap and follows the link on the second', async () => {
        const wrapper = render();
        const tap = () => {
            trigger(wrapper, 'Community').simulate('pointerdown', {pointerType: 'touch'});
            trigger(wrapper, 'Community').simulate('click', {button: 0});
        };
        tap();
        await settle(wrapper);
        expect(rows(wrapper)).toEqual(['Posts', 'Creators', 'Bounties', 'Roadmap']);
        expect(trigger(wrapper, 'Community').prop('aria-current')).toBeFalsy();
        tap();
        await settle(wrapper);
        expect(wrapper.find('#mw-section-menu').exists()).toBe(false);
        expect(trigger(wrapper, 'Community').prop('aria-current')).toBe('page');
        wrapper.unmount();
    });

    test('shows a live preview once and drops it when there is nothing to show', async () => {
        api.explore.mockResolvedValue({projects: [{id: 'p1', title: 'Alpine', owner: 'Sophie'}]});
        const wrapper = render();
        trigger(wrapper, 'Projects').simulate('keydown', {key: 'ArrowDown'});
        await settle(wrapper);
        expect(wrapper.find('a[href="/p/p1"]').exists()).toBe(true);
        trigger(wrapper, 'Community').simulate('keydown', {key: 'ArrowDown'});
        await settle(wrapper);
        expect(wrapper.find('SectionPreview').exists()).toBe(false);
        trigger(wrapper, 'Projects').simulate('keydown', {key: 'ArrowDown'});
        await settle(wrapper);
        expect(api.explore).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });
});
