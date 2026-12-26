import React from 'react';
import {act} from 'react-dom/test-utils';
import {IntlProvider} from 'react-intl';
import {mount} from 'enzyme';

import CommunityThemes from '../../src/components/tw-settings-modal/community-themes.jsx';
import scratchThemeApi from '../../src/lib/scratch-theme-api.js';
import * as identity from '../../src/lib/rotur/identity.js';

jest.mock('../../src/lib/scratch-theme-api.js', () => ({
    __esModule: true,
    default: {likeTheme: jest.fn(), likedThemes: jest.fn(), themes: jest.fn()},
    shareableTheme: jest.fn()
}));
jest.mock('../../src/lib/rotur/identity.js', () => ({
    getState: jest.fn(),
    login: jest.fn(),
    subscribe: jest.fn(() => () => {})
}));

const open = async () => {
    let page;
    await act(async () => {
        page = mount(
            <IntlProvider locale="en">
                <CommunityThemes
                    onBack={jest.fn()}
                    onChangeTheme={jest.fn()}
                    onOpenThemePage={jest.fn()}
                />
            </IntlProvider>
        );
    });
    page.update();
    return page;
};

const heart = page => page.find('button[data-id="one"]').last();

beforeEach(() => {
    scratchThemeApi.themes.mockResolvedValue({themes: [{id: 'one', name: 'One', owner: 'sam', likes: 1, theme: {}}]});
    scratchThemeApi.likedThemes.mockClear();
    scratchThemeApi.likedThemes.mockResolvedValue(['one']);
});

test('themes liked earlier are marked for someone who is already signed in', async () => {
    identity.getState.mockReturnValue({user: {username: 'sam'}});
    const page = await open();
    expect(heart(page).prop('aria-pressed')).toBe(true);
});

test('signing in and out while the list is open updates the marked likes', async () => {
    identity.getState.mockReturnValue({user: null});
    const page = await open();
    expect(heart(page).prop('aria-pressed')).toBe(false);
    expect(scratchThemeApi.likedThemes).not.toHaveBeenCalled();

    const [listener] = identity.subscribe.mock.calls.at(-1);
    for (const user of [{username: 'sam'}, null]) {
        const state = {user};
        identity.getState.mockReturnValue(state);
        await act(async () => listener(state));
        page.update();
        expect(heart(page).prop('aria-pressed')).toBe(Boolean(user));
    }
});
