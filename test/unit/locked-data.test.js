import {createFrameGuest} from '../../src/modules/frame-link';
import {PROJECT_DATA_LINK} from '../../src/modules/locked-editor';
import {projectSession} from '../../src/modules/project-session';
import {keepProjectData} from '../../src/lib/locked-data.js';
import {rememberPlatformProject} from '../../src/lib/community/publish.js';

const RealChannel = global.MessageChannel;
const {MessageChannel: NodeChannel} = jest.requireActual('worker_threads');

const wait = () => new Promise(resolve => setTimeout(resolve, 20));
const saved = (key, name) => localStorage.getItem(`mw:embed-storage:${key}:${name}`);

describe('data a locked project keeps', () => {
    const ports = [];
    const stops = [];
    let vm;
    let load;

    beforeEach(() => {
        global.MessageChannel = class {
            constructor () {
                const {port1, port2} = new NodeChannel();
                this.port1 = port1;
                this.port2 = port2;
                ports.push(port1, port2);
            }
        };
        localStorage.clear();
        sessionStorage.clear();
        vm = {addLoadProjectInterceptor: jest.fn(interceptor => {
            load = options => interceptor(null, options, () => null);
        })};
    });

    afterEach(() => {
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

    test('an open project that gets its first save takes its data along', async () => {
        rememberPlatformProject(null);
        const {guest} = open();
        await write(guest, 'score', '5');
        expect(localStorage).toHaveLength(0);
        rememberPlatformProject({id: 'new'}, {isSameProject: true});
        await wait();
        expect(saved('new', 'score')).toBe('5');
    });

    test('a project that is being replaced can not write to the next one', async () => {
        rememberPlatformProject({id: 'p1'});
        const {guest} = open();
        await write(guest, 'score', '5');
        rememberPlatformProject({id: 'p2'});
        await write(guest, 'score', '6');
        expect(saved('p2', 'score')).toBe(null);
        expect(saved('p1', 'score')).toBe('5');
        rememberPlatformProject({id: 'p1'});
        await write(guest, 'score', '7');
        expect(saved('p1', 'score')).toBe('7');
    });

    test('a file keeps its data while it is open, and the next file starts empty', async () => {
        rememberPlatformProject(null);
        projectSession(vm).openedFrom = null;
        const first = open();
        await write(first.guest, 'score', '5');
        first.stop();
        load({mwSameProject: true});
        await expect(open().guest.request('load')).resolves.toEqual([['score', '5']]);
        load({});
        await expect(open().guest.request('load')).resolves.toEqual([]);
    });

    test('a project opened from a link keeps its data under that link', async () => {
        rememberPlatformProject(null);
        projectSession(vm).openedFrom = 'link:abc';
        await write(open().guest, 'score', '5');
        expect(saved('from:link%3Aabc', 'score')).toBe('5');
    });
});
