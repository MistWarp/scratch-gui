import 'fake-indexeddb/auto';
import React from 'react';
import {mount} from 'enzyme';
import {embedUrl} from '../../src/community/api/urls.js';
import {useEmbedStorageBridge} from '../../src/community/pages/project/use-embed-bridges.js';

const project = {id: 'p1', projectJsonUrl: 'https://files.test/p.json', assetsBase: 'https://files.test/a'};

const paramsOf = options => new URL(embedUrl(project, options), 'https://mistwarp.org').searchParams;

test('only players that can run extensions ask for kept databases', () => {
    expect(paramsOf({persistStorage: true, isolated: true}).get('mw_data')).toBe('1');
    expect(paramsOf({persistStorage: true, isolated: false}).has('mw_data')).toBe(false);
    expect(paramsOf({isolated: true}).has('mw_data')).toBe(false);
});

test('the project page only answers its own player about its own project', async () => {
    const answers = [];
    const player = {postMessage: message => answers.push(message)};
    const frame = {current: {contentWindow: player}};
    const Page = () => {
        useEmbedStorageBridge(project, frame);
        return null;
    };
    const wrapper = mount(<Page />);
    const send = (source, data) => {
        const event = new MessageEvent('message', {data});
        Object.defineProperty(event, 'source', {value: source});
        window.dispatchEvent(event);
    };
    send({postMessage: message => answers.push(message)}, {type: 'mw:data-load', storageProject: 'p1'});
    send(player, {type: 'mw:data-load', storageProject: 'p2'});
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(answers).toEqual([]);
    send(player, {type: 'mw:data-load', storageProject: 'p1'});
    while (!answers.length) await new Promise(resolve => setTimeout(resolve, 10));
    expect(answers).toEqual([{type: 'mw:data-loaded', databases: []}]);
    wrapper.unmount();
});
