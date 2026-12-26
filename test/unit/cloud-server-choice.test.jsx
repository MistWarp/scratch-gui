import 'web-audio-test-api';

import React from 'react';
import {act} from 'react-dom/test-utils';
import JSZip from '@turbowarp/jszip';
import configureStore from 'redux-mock-store';
import VM from 'scratch-vm';
import {mountWithIntl} from '../helpers/intl-helpers.jsx';
import {LoadingState} from '../../src/reducers/project-state';
import {installProjectMetadata} from '../../src/modules/project-metadata';
import {
    MISTWARP_CLOUD_HOST, NEW_PROJECT_META, TURBOWARP_CLOUD_HOST, cloudServerOf
} from '../../src/modules/cloud-server';
import projectData from '../../src/lib/default-project/project-data';
import {STARTERS, createStarterProject} from '../../src/lib/starter-projects';
import cloudManagerHOC from '../../src/lib/components/cloud-manager-hoc.jsx';
import CloudUnreachableNotice from '../../src/components/cloud-unreachable-notice/cloud-unreachable-notice.jsx';

const PLATFORM_ID = 'p18a5f3cd1e2f3Ab9xZ';

const makeVm = meta => {
    const vm = new VM();
    installProjectMetadata(vm);
    vm._deserializeProjectMetadata(meta);
    vm.setCloudProvider = jest.fn();
    vm.runtime.hasCloudData = () => true;
    return vm;
};

const makeStore = (projectId, cloudHost = TURBOWARP_CLOUD_HOST) => configureStore()({
    scratchGui: {
        projectState: {projectId, loadingState: LoadingState.SHOWING_WITH_ID},
        mode: {hasEverEnteredEditor: false},
        tw: {cloud: true, cloudHost}
    }
});

describe('which cloud server a player connects to', () => {
    let sockets;
    const Wrapped = cloudManagerHOC(() => <div />);
    const play = (projectId, meta, {store = makeStore(projectId), ...props} = {}) => {
        mountWithIntl(
            <Wrapped
                hasCloudPermission
                projectPicksCloudHost
                cloudHost={TURBOWARP_CLOUD_HOST}
                store={store}
                username="ada"
                vm={makeVm(meta)}
                {...props}
            />
        );
        return sockets[sockets.length - 1];
    };

    beforeEach(() => {
        jest.useFakeTimers();
        sockets = [];
        global.WebSocket = function (url) {
            this.url = url;
            this.send = jest.fn();
            this.close = jest.fn();
            sockets.push(this);
        };
        global.WebSocket.OPEN = 1;
    });

    afterEach(() => {
        jest.useRealTimers();
        delete global.WebSocket;
    });

    test('new MistWarp projects use ours, and everything else stays on TurboWarp', () => {
        expect(play(PLATFORM_ID, NEW_PROJECT_META).url).toBe(MISTWARP_CLOUD_HOST);
        expect(play(PLATFORM_ID, {semver: '3.0.0'}).url).toBe(TURBOWARP_CLOUD_HOST);
        expect(play('12785898', NEW_PROJECT_META).url).toBe(TURBOWARP_CLOUD_HOST);
    });

    test('a server chosen in the address or the badge wins over the project', () => {
        const eu = 'wss://clouddata-eu.turbowarp.org';
        expect(play(PLATFORM_ID, NEW_PROJECT_META, {projectPicksCloudHost: false}).url).toBe(TURBOWARP_CLOUD_HOST);
        expect(play(PLATFORM_ID, NEW_PROJECT_META, {store: makeStore(PLATFORM_ID, eu)}).url).toBe(eu);
    });

    test('says our server is unreachable after 8 seconds, and takes it back on reconnecting', () => {
        const store = makeStore(PLATFORM_ID);
        const told = () => store.getActions().filter(({type}) => type === 'tw/SET_CLOUD_UNREACHABLE')
            .map(({cloudUnreachable}) => cloudUnreachable);
        play(PLATFORM_ID, NEW_PROJECT_META, {store});
        sockets[0].onclose({code: 1006});
        jest.advanceTimersByTime(7900);
        expect(told()).toEqual([]);
        jest.advanceTimersByTime(200);
        expect(told()).toEqual([true]);
        sockets[sockets.length - 1].readyState = 1;
        sockets[sockets.length - 1].onopen();
        expect(told()).toEqual([true, false]);
    });

    test('says nothing about a server that is not ours', () => {
        const store = makeStore(PLATFORM_ID);
        play(PLATFORM_ID, {}, {store});
        sockets[0].onclose({code: 1006});
        jest.advanceTimersByTime(60000);
        expect(store.getActions().some(({type}) => type === 'tw/SET_CLOUD_UNREACHABLE')).toBe(false);
    });
});

describe('which projects are new', () => {
    test('the blank project and every starter carry the mark', () => {
        expect(cloudServerOf(projectData().meta)).toBe('mistwarp');
        for (const {id} of STARTERS) expect(cloudServerOf(createStarterProject(id).meta)).toBe('mistwarp');
    });
});

describe('the notice', () => {
    const notice = cloudUnreachable => mountWithIntl(
        <CloudUnreachableNotice store={configureStore()({scratchGui: {tw: {cloudUnreachable}}})} />
    );
    test('shows only while the server is unreachable, and can be closed', () => {
        expect(notice(false).text()).toBe('');
        const wrapper = notice(true);
        expect(wrapper.text()).toContain('Can\'t reach the cloud variable server');
        act(() => {
            wrapper.find('button').simulate('click');
        });
        wrapper.update();
        expect(wrapper.text()).toBe('');
    });
});

describe('uploads built from git', () => {
    const {uploadProject} = require('../../src/lib/community/api.js');
    const sb3 = async meta => {
        const zip = new JSZip();
        zip.file('project.json', JSON.stringify({targets: [], meta}));
        return zip.generateAsync({type: 'blob'});
    };
    const uploadedMeta = async (savedMeta, meta, options) => {
        let sent;
        global.fetch = jest.fn(async url => {
            const body = String(url).endsWith('/saved.json') ? {targets: [], meta: savedMeta} :
                {project: {id: PLATFORM_ID, projectJsonUrl: 'https://files.example/saved.json'}};
            const bytes = new TextEncoder().encode(JSON.stringify(body));
            return {
                ok: true,
                status: 200,
                headers: new Headers({'content-type': 'application/json'}),
                arrayBuffer: async () => bytes.buffer,
                json: async () => body,
                text: async () => JSON.stringify(body)
            };
        });
        const RealXHR = global.XMLHttpRequest;
        global.XMLHttpRequest = class {
            constructor () {
                this.upload = {};
                this.status = 200;
                this.responseText = '{"ok":true}';
                this.response = this.responseText;
            }
            open () {}
            setRequestHeader () {}
            getResponseHeader () {
                return 'application/json';
            }
            addEventListener (name, listener) {
                this[`on${name}`] = listener;
            }
            send (form) {
                sent = form;
                setTimeout(() => this.onload({}));
            }
        };
        try {
            await uploadProject(PLATFORM_ID, await sb3(meta), null, null, options);
        } finally {
            global.XMLHttpRequest = RealXHR;
        }
        const bytes = await new Promise(resolve => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsArrayBuffer(sent.get('project'));
        });
        const zip = await JSZip.loadAsync(bytes);
        return JSON.parse(await zip.file('project.json').async('text')).meta;
    };

    test('a merge or an old version keeps the server the project was saved with', async () => {
        const rebuilt = {agent: 'FRACTCH'};
        expect(await uploadedMeta(NEW_PROJECT_META, rebuilt, {restoreCommit: 'a'}))
            .toEqual({agent: 'FRACTCH', cloudServer: 'mistwarp'});
        require('../../src/lib/community/cached-fetch.js').clearContentCache();
        expect(await uploadedMeta({}, NEW_PROJECT_META, {mergeTree: new Blob(['tree'])})).toEqual({});
    });
});
