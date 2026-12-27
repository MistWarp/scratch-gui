import {IDBFactory, IDBKeyRange} from 'fake-indexeddb';

import {createFrameGuest} from '../../src/modules/frame-link';
import {PROJECT_DATA_LINK} from '../../src/modules/locked-editor';
import {createProjectDataStore} from '../../src/modules/project-data';
import {detachProjectSession, leaveProjectSource, projectSession} from '../../src/modules/project-session';
import {keepProjectData} from '../../src/lib/locked-data.js';
import {rememberPlatformProject, restorePlatformProject} from '../../src/lib/community/publish.js';

const RealChannel = global.MessageChannel;
const {MessageChannel: NodeChannel} = jest.requireActual('worker_threads');

const wait = () => new Promise(resolve => setTimeout(resolve, 20));
const readPlace = async (key, name) => {
    const store = createProjectDataStore(key, {database: 'mw:editor-project-data'});
    const kept = await store.read('entries');
    return kept?.entries.get(name) ?? null;
};

describe('data a locked project keeps', () => {
    const ports = [];
    const stops = [];
    let vm;

    beforeEach(() => {
        global.MessageChannel = class {
            constructor () {
                const {port1, port2} = new NodeChannel();
                this.port1 = port1;
                this.port2 = port2;
                ports.push(port1, port2);
            }
        };
        global.structuredClone ??= value => value;
        Object.assign(global, {indexedDB: new IDBFactory(), IDBKeyRange});
        localStorage.clear();
        sessionStorage.clear();
        vm = {};
        const listen = window.addEventListener.bind(window);
        jest.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
            if (type === 'mw:platform-project-changed') stops.push(() => window.removeEventListener(type, listener));
            listen(type, listener, options);
        });
    });

    afterEach(() => {
        window.addEventListener.mockRestore();
        for (const stop of stops.splice(0)) stop();
        for (const port of ports.splice(0)) port.close();
        global.MessageChannel = RealChannel;
    });

    const open = () => {
        const element = {contentWindow: window, addEventListener: () => {}, removeEventListener: () => {}};
        const stop = keepProjectData({frame: () => element, vm});
        stops.push(stop);
        const guest = createFrameGuest({
            name: PROJECT_DATA_LINK,
            page: {parent: {postMessage: (data, origin, transferred) => {
                window.dispatchEvent(Object.assign(new Event('message'), {data, ports: transferred, source: window}));
            }}}
        });
        return {guest, stop};
    };

    const write = async (guest, key, value) => {
        guest.send('set', {key, value});
        await wait();
    };

    test('comes back for the same project and never reaches another', async () => {
        rememberPlatformProject({id: 'p1'});
        const first = open();
        await write(first.guest, 'score', '5');
        first.stop();
        await expect(open().guest.request('load')).resolves.toEqual([['score', '5']]);
        rememberPlatformProject({id: 'p2'});
        await expect(open().guest.request('load')).resolves.toEqual([]);
    });

    test('settings of the editor stay out of reach', async () => {
        rememberPlatformProject({id: 'p1'});
        const {guest} = open();
        await write(guest, 'tw:theme', 'evil');
        await write(guest, 'mw:code-mode:explorer-width', '<img>');
        expect(localStorage).toHaveLength(0);
        await write(guest, 'mw:code-mode:explorer-width', '240');
        expect(localStorage.getItem('mw:code-mode:explorer-width')).toBe('240');
    });

    const saveDatabase = (guest, name, value) => {
        guest.send('data', {type: 'mw:data-save', name, database: {name, version: value, stores: []}});
        return wait();
    };

    test('a first save takes the data along, and what comes after it wins', async () => {
        rememberPlatformProject(null);
        const {guest} = open();
        await write(guest, 'score', '5');
        await saveDatabase(guest, 'game', 1);
        rememberPlatformProject({id: 'new'}, {isSameProject: true});
        guest.send('set', {key: 'score', value: '6'});
        await saveDatabase(guest, 'game', 2);
        await wait();
        await expect(readPlace('project:new', 'score')).resolves.toBe('6');
        const store = createProjectDataStore('project:new', {database: 'mw:editor-project-data'});
        await expect(store.read('database:game')).resolves.toMatchObject({version: 2});
    });

    test('a first save that fails brings the data back and leaves nothing behind', async () => {
        rememberPlatformProject(null);
        const {guest, stop} = open();
        await write(guest, 'score', '1');
        rememberPlatformProject({id: 'new'}, {isSameProject: true});
        await write(guest, 'score', '2');
        restorePlatformProject(null, {isSameProject: true});
        await wait();
        stop();
        await expect(open().guest.request('load')).resolves.toEqual([['score', '2']]);
        await expect(readPlace('project:new', 'score')).resolves.toBe(null);
    });

    test('a first save made while the project has closed its editor counts too', async () => {
        rememberPlatformProject(null);
        const first = open();
        await write(first.guest, 'score', '5');
        first.stop();
        rememberPlatformProject({id: 'new'}, {isSameProject: true});
        await expect(open().guest.request('load')).resolves.toEqual([['score', '5']]);
    });

    test('a project that is being replaced can not write to the next one', async () => {
        rememberPlatformProject({id: 'p1'});
        const {guest} = open();
        await write(guest, 'score', '5');
        rememberPlatformProject({id: 'p2'});
        await write(guest, 'score', '6');
        await expect(readPlace('project:p2', 'score')).resolves.toBe(null);
        await expect(readPlace('project:p1', 'score')).resolves.toBe('6');
    });

    test('saving another project later does not hand it this data', async () => {
        rememberPlatformProject(null);
        const first = open();
        await write(first.guest, 'score', '5');
        first.stop();
        leaveProjectSource(vm);
        rememberPlatformProject({id: 'other'}, {isSameProject: true});
        await wait();
        await expect(readPlace('project:other', 'score')).resolves.toBe(null);
    });

    test('a file keeps its data until another project is opened', async () => {
        rememberPlatformProject(null);
        const first = open();
        await write(first.guest, 'score', '5');
        first.stop();
        const second = open();
        await expect(second.guest.request('load')).resolves.toEqual([['score', '5']]);
        second.stop();
        leaveProjectSource(vm);
        await expect(open().guest.request('load')).resolves.toEqual([]);
    });

    test('a project that opens before its load is finished keeps its own data', async () => {
        rememberPlatformProject(null);
        const first = open();
        await write(first.guest, 'score', '5');
        first.stop();
        leaveProjectSource(vm);
        const second = open();
        await expect(second.guest.request('load')).resolves.toEqual([]);
        await write(second.guest, 'score', '7');
        detachProjectSession(vm);
        rememberPlatformProject({id: 'new'}, {isSameProject: true});
        await wait();
        await expect(readPlace('project:new', 'score')).resolves.toBe('7');
    });

    test('a load that fails gives the open project its data back', async () => {
        rememberPlatformProject(null);
        const first = open();
        await write(first.guest, 'score', '5');
        first.stop();
        leaveProjectSource(vm)();
        await expect(open().guest.request('load')).resolves.toEqual([['score', '5']]);
    });

    test('losing sight of a saved project does not delete its data', async () => {
        rememberPlatformProject(null);
        const {guest} = open();
        await write(guest, 'score', '5');
        rememberPlatformProject({id: 'p1'}, {isSameProject: true});
        await wait();
        rememberPlatformProject(null, {isSameProject: true});
        await wait();
        await expect(readPlace('project:p1', 'score')).resolves.toBe('5');
    });

    test('a remix of a file that replaced a project does not get the data of that project', async () => {
        rememberPlatformProject({id: 'replaced'});
        const first = open();
        await write(first.guest, 'score', '5');
        first.stop();
        projectSession(vm).isReplacedByFile = true;
        rememberPlatformProject({id: 'remix'}, {isSameProject: true});
        await wait();
        projectSession(vm).isReplacedByFile = false;
        window.dispatchEvent(new CustomEvent('mw:platform-project-changed', {detail: {previousId: null}}));
        await wait();
        await expect(readPlace('project:remix', 'score')).resolves.toBe(null);
        await expect(open().guest.request('load')).resolves.toEqual([]);
    });

    test('a file that replaces the code of a project does not get its data', async () => {
        rememberPlatformProject({id: 'p1'});
        const first = open();
        await write(first.guest, 'score', '5');
        first.stop();
        projectSession(vm).isReplacedByFile = true;
        await expect(open().guest.request('load')).resolves.toEqual([]);
    });

    test('a link keeps its data under its whole address, unless it holds a login', async () => {
        rememberPlatformProject(null);
        projectSession(vm).openedFrom = 'link:https://one.example/p.sb3';
        const first = open();
        await write(first.guest, 'score', '5');
        first.stop();
        await expect(readPlace('from:link:https://one.example/p.sb3', 'score')).resolves.toBe('5');
        projectSession(vm).openedFrom = 'link:https://me:secret@one.example/p.sb3';
        const second = open();
        await write(second.guest, 'score', '6');
        await expect(readPlace('from:link:https://me:secret@one.example/p.sb3', 'score')).resolves.toBe(null);
    });
});
