import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import usePlayerIsolation from '../../src/community/use-player-isolation.js';

const frame = {current: {contentWindow: window}};
const Probe = ({project}) => <i>{String(usePlayerIsolation(project, frame))}</i>;
const ask = () => act(() => {
    window.dispatchEvent(new MessageEvent('message', {source: window, data: {type: 'mw:needs-isolation'}}));
});

test('isolates projects known to use extensions and those that ask, one project at a time', () => {
    const wrapper = mount(<Probe project={null} />);
    expect(wrapper.text()).toBe('false');
    wrapper.setProps({project: {projectJsonUrl: 'a', usesExtensions: true}});
    expect(wrapper.text()).toBe('true');
    wrapper.setProps({project: {projectJsonUrl: 'b'}});
    expect(wrapper.text()).toBe('false');
    ask();
    expect(wrapper.text()).toBe('true');
    wrapper.setProps({project: {projectJsonUrl: 'c'}});
    expect(wrapper.text()).toBe('false');
    wrapper.unmount();
});

test.each([
    ['is down', () => Promise.reject(new TypeError('Failed to fetch')), 'true'],
    ['answers with an error', () => Promise.resolve({ok: false}), 'true'],
    ['answers', () => Promise.resolve({ok: true}), 'false']
])('checks the player origin: when it %s', async (name, fetchResult, expected) => {
    jest.resetModules();
    const realFetch = global.fetch;
    global.fetch = jest.fn(fetchResult);
    process.env.MW_ACCOUNT_ORIGIN = window.location.origin;
    try {
        const useIsolation = require('../../src/community/use-player-isolation.js').default;
        const LocalReact = require('react');
        const {render} = require('react-dom');
        const {act: run} = require('react-dom/test-utils');
        const Local = () => LocalReact.createElement('i', null, String(useIsolation({projectJsonUrl: 'a'}, frame)));
        const host = document.createElement('div');
        await run(async () => {
            render(LocalReact.createElement(Local), host);
        });
        expect(global.fetch.mock.calls.map(call => call[0])).toEqual(['https://play.mistwarp.org/version.json']);
        expect(host.textContent).toBe(expected);
    } finally {
        global.fetch = realFetch;
        delete process.env.MW_ACCOUNT_ORIGIN;
    }
});
