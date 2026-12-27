import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';

import api from '../../src/community/api';
import {ReleaseList} from '../../src/community/pages/Project.jsx';

jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {
        createRelease: jest.fn(),
        perks: jest.fn(() => Promise.resolve({current: {mistwarp: {historyCheckpoints: true}}})),
        releases: jest.fn(() => Promise.resolve({releases: []}))
    },
    embedUrl: jest.requireActual('../../src/community/api/urls.js').embedUrl,
    editorUrl: jest.fn(() => '/editor'),
    projectUrl: jest.fn(id => `/project/${id}`)
}));

test('a release plays inside the page and its key stays out of the player address', async () => {
    api.releases.mockResolvedValueOnce({releases: [
        {_id: 'r1', version: '1.0', jsonUrl: 'https://api.test/r1.json?k=secret', assetsBase: 'https://api.test/assets'},
        {_id: 'r2', version: '2.0', jsonUrl: 'https://api.test/r2.json?k=secret', assetsBase: 'https://api.test/assets'},
        {_id: 'r3', version: '3.0'}
    ]});
    let wrapper;
    await act(async () => {
        wrapper = mount(
            <ReleaseList
                id="project-1"
                title="Game"
                viewerName="tester"
            />
        );
        await Promise.resolve();
    });
    wrapper.update();
    const buttons = () => wrapper.find('button').filterWhere(button => /Play this release/.test(button.text()));
    expect(buttons()).toHaveLength(2);
    expect(wrapper.find('iframe')).toHaveLength(0);
    await act(async () => {
        buttons().at(1)
            .simulate('click');
    });
    wrapper.update();
    expect(buttons()).toHaveLength(1);
    const frame = wrapper.find('iframe');
    expect(frame.prop('src')).toContain(encodeURIComponent('https://api.test/r2.json'));
    expect(wrapper.html()).not.toContain('secret');
    expect(frame.prop('src')).not.toContain('mw_storage');
    expect(frame.prop('sandbox')).toContain('allow-scripts');
    wrapper.unmount();
});

describe('project release publishing', () => {
    beforeEach(() => jest.clearAllMocks());

    test('locks duplicate creates and ignores a result after changing projects', async () => {
        let finishCreate;
        api.createRelease.mockReturnValue(new Promise(resolve => {
            finishCreate = resolve;
        }));
        const wrapper = mount(
            <ReleaseList
                id="project-1"
                isOwner
                viewerName="tester"
            />
        );
        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });
        wrapper.update();
        wrapper.find('input[placeholder="Version, such as 1.2.0"]')
            .simulate('change', {target: {value: '1.2.0'}});
        const submit = wrapper.find('form').prop('onSubmit');
        const event = {preventDefault: jest.fn()};

        let first;
        act(() => {
            first = submit(event);
            submit(event);
        });
        expect(api.createRelease).toHaveBeenCalledTimes(1);

        wrapper.setProps({id: 'project-2'});
        await act(async () => {
            finishCreate({release: {_id: 'old-release', version: '1.2.0'}});
            await first;
            await Promise.resolve();
        });
        wrapper.update();

        expect(wrapper.find('input[placeholder="Version, such as 1.2.0"]').prop('value')).toBe('');
        expect(wrapper.find('article').length).toBe(0);
        wrapper.unmount();
    });
});
