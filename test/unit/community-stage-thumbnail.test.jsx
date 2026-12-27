import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter, Route, Routes} from 'react-router-dom';

import api from '../../src/community/api';
import Project from '../../src/community/pages/Project.jsx';
import ProjectActions from '../../src/community/pages/project/ProjectActions.jsx';
import {setMockUserContext} from '../../src/community/UserContext.jsx';
import rotur from '../../src/community/rotur.js';

jest.mock('../../src/community/UserContext.jsx', () => {
    let state = {user: null, loading: true, login: jest.fn()};
    return {
        useUser: () => state,
        setMockUserContext: next => {
            state = next;
        }
    };
});
jest.mock('../../src/lib/themes/custom-themes.js', () => ({
    CustomTheme: {},
    customThemeManager: {themes: {clear: jest.fn()}, loadCustomThemes: jest.fn()}
}));
jest.mock('../../src/community/rotur.js', () => ({
    myFollowing: jest.fn()
}));
jest.mock('../../src/lib/community/cached-fetch.js', () => ({
    cachedFetchBuffer: jest.fn(() => Promise.resolve(new ArrayBuffer(0))),
    preloadContent: jest.fn(() => Promise.resolve())
}));

const PICTURE = 'data:image/png;base64,iVBORw0KGgo=';

const settle = () => act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
});

const captureStage = async answer => {
    const wrapper = mount(
        <MemoryRouter
            initialEntries={['/project/project-1']}
            future={{v7_startTransition: true, v7_relativeSplatPath: true}}
        >
            <Routes>
                <Route
                    path="/project/:id"
                    element={<Project />}
                />
            </Routes>
        </MemoryRouter>,
        {attachTo: document.body.appendChild(document.createElement('div'))}
    );
    await settle();
    wrapper.update();
    const player = wrapper.find('iframe').getDOMNode().contentWindow;
    jest.spyOn(player, 'postMessage').mockImplementation(() => {});
    act(() => wrapper.find(ProjectActions).prop('useStageThumbnail')());
    expect(player.postMessage).toHaveBeenCalledWith({type: 'mw:capture-stage'}, '*');
    global.fetch.mockClear();
    window.dispatchEvent(new MessageEvent('message', {
        data: {type: 'mw:stage-capture', ...answer},
        source: player
    }));
    await settle();
    wrapper.update();
    return wrapper;
};

describe('using the stage as the thumbnail', () => {
    const originalFetch = global.fetch;
    const blob = {size: 1};

    beforeEach(() => {
        global.fetch = jest.fn(() => Promise.resolve({blob: () => Promise.resolve(blob)}));
        rotur.myFollowing.mockResolvedValue({following: []});
        jest.spyOn(api, 'getProject').mockResolvedValue({
            project: {
                id: 'project-1',
                title: 'Project',
                owner: 'Creator',
                isOwner: true,
                projectJsonUrl: 'https://projects.example/project-1.sb3',
                assetsBase: 'https://assets.example/',
                hasContent: true,
                visibility: 'public'
            }
        });
        jest.spyOn(api, 'commits').mockResolvedValue({commits: []});
        jest.spyOn(api, 'view').mockResolvedValue({});
        jest.spyOn(api, 'setThumbnail').mockResolvedValue({});
        setMockUserContext({user: {username: 'Creator'}, loading: false, login: jest.fn()});
    });

    afterEach(() => {
        global.fetch = originalFetch;
        jest.restoreAllMocks();
    });

    test('saves the picture the player sends', async () => {
        const wrapper = await captureStage({dataURL: PICTURE});
        expect(global.fetch).toHaveBeenCalledWith(PICTURE);
        expect(api.setThumbnail).toHaveBeenCalledWith('project-1', blob);
        wrapper.unmount();
    });

    test.each([
        ['an address', {dataURL: 'https://example.com/picture.png'}],
        ['an address without a scheme', {dataURL: '//example.com/picture.png'}],
        ['a path', {dataURL: '/settings'}],
        ['an object address', {dataURL: 'blob:https://example.com/1'}],
        ['data that is not a picture', {dataURL: 'data:text/html,hello'}],
        ['something other than text', {dataURL: {url: PICTURE}}],
        ['a request', {dataURL: ['https://example.com/picture.png']}],
        ['nothing', {}],
        ['an error', {error: true, dataURL: PICTURE}]
    ])('does not load %s', async (name, answer) => {
        const wrapper = await captureStage(answer);
        expect(global.fetch).not.toHaveBeenCalled();
        expect(api.setThumbnail).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('Could not capture the current stage.');
        wrapper.unmount();
    });
});
