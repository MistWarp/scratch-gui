import {EventEmitter} from 'events';
import {projectSession} from '../../../src/modules/project-session';
import startFractchLiveReload from '../../../src/lib/fractch-live';
import * as lockedEditorModule from '../../../src/lib/locked-editor.js';
import {createLiveSync} from '../../../src/lib/fractch-live/live-sync.js';

jest.mock('../../../src/lib/fractch-live/live-sync.js', () => ({
    createLiveSync: jest.fn(), messages: {}, parseProjectBuffer: jest.fn(buffer => Promise.resolve(buffer))
}));
jest.mock('../../../src/lib/code-mode/fractch-client.js', () => ({getFractchClient: () => ({})}));
jest.mock('../../../src/lib/code-mode/text-controller.js', () => ({getTextController: () => ({})}));

const flush = async () => {
    for (let index = 0; index < 30; index++) await Promise.resolve();
};

const options = {dispatch: jest.fn(), intl: {formatMessage: ({id}) => id}};

let live;
beforeEach(() => {
    live = {prime: jest.fn(() => Promise.resolve()), sync: jest.fn(() => Promise.resolve())};
    createLiveSync.mockReturnValue(live);
});

afterEach(() => {
    jest.restoreAllMocks();
    window.history.replaceState(null, '', '/');
});

test('inside the frame, file changes come from the outer editor', async () => {
    let run;
    jest.spyOn(lockedEditorModule, 'lockedGuest').mockReturnValue({
        onRun: listener => {
            run = listener;
            return () => {};
        }
    });
    const vm = {loadProject: jest.fn()};
    startFractchLiveReload(vm, options);
    run('fractchLive', {project: 'early', sb3: 'x'});
    run('fractchLive', {base: 'first'});
    run('fractchLive', {project: 'second', sb3: 'file'});
    await flush();
    expect(live.prime.mock.calls).toEqual([['first']]);
    expect(live.sync).toHaveBeenCalledTimes(1);
    expect(live.sync.mock.calls[0][0]).toBe('second');
    live.sync.mock.calls[0][1].loadProject();
    expect(vm.loadProject).toHaveBeenCalledWith('file', {mwSameProject: true, skipGitImport: true});
});

test.each([true, false])('the outer editor sends file changes into a locked project (direct: %s)', async direct => {
    window.history.replaceState(null, '', '/?project_url=http://localhost:9/a.sb3&fractch_live=1');
    const sockets = [];
    window.WebSocket = class extends EventTarget {
        constructor () {
            super();
            this.close = jest.fn();
            sockets.push(this);
        }
    };
    let served = 'first';
    window.fetch = jest.fn(() => Promise.resolve({ok: true, arrayBuffer: () => Promise.resolve(served)}));
    const vm = Object.assign(new EventEmitter(), {
        addLoadProjectInterceptor: jest.fn(() => () => {}),
        loadProject: jest.fn(),
        runtime: {targets: direct ? [] : [{}]}
    });
    const editor = lockedEditorModule.lockedEditor(vm);
    const state = editor.getState();
    if (direct) {
        projectSession(vm).openedFrom = 'link:http://localhost:9/a.sb3';
        editor.originalFile = () => 'first';
    }
    let phase = direct ? 'open' : 'off';
    let listener;
    editor.getState = () => ({...state, phase, direct});
    editor.isLocked = () => phase !== 'off';
    editor.run = jest.fn(() => true);
    editor.subscribe = next => {
        listener = next;
        return () => {};
    };
    const dispose = startFractchLiveReload(vm, options);
    await flush();
    expect(window.fetch).toHaveBeenCalledTimes(direct ? 0 : 1);
    if (direct) expect(live.prime).not.toHaveBeenCalled();
    else expect(live.prime).toHaveBeenCalledWith('first');
    phase = 'open';
    listener();
    expect(editor.run).toHaveBeenLastCalledWith('fractchLive', {base: 'first'});
    served = 'second';
    sockets[0].dispatchEvent(new MessageEvent('message', {data: '{"type":"packed"}'}));
    await flush();
    expect(window.fetch).toHaveBeenCalledTimes(direct ? 1 : 2);
    expect(editor.run).toHaveBeenLastCalledWith('fractchLive', {project: 'second', sb3: 'second'});
    expect(live.sync).not.toHaveBeenCalled();
    if (direct) {
        dispose();
        return;
    }
    phase = 'off';
    listener();
    served = 'third';
    sockets[0].dispatchEvent(new MessageEvent('message', {data: '{"type":"packed"}'}));
    await flush();
    expect(live.prime).toHaveBeenLastCalledWith('second');
    expect(live.sync).toHaveBeenCalledWith('third', expect.anything());
    phase = 'starting';
    listener();
    editor.run.mockClear();
    served = 'fourth';
    sockets[0].dispatchEvent(new MessageEvent('message', {data: '{"type":"packed"}'}));
    await flush();
    expect(editor.run).not.toHaveBeenCalled();
    phase = 'open';
    listener();
    expect(editor.run.mock.calls).toEqual([
        ['fractchLive', {base: 'third'}], ['fractchLive', {project: 'fourth', sb3: 'fourth'}]
    ]);

    editor.run.mockClear();
    const [, addedLater] = vm.addLoadProjectInterceptor.mock.calls;
    addedLater[0](null, {}, () => {});
    phase = 'starting';
    listener();
    phase = 'open';
    listener();
    sockets[0].dispatchEvent(new MessageEvent('message', {data: '{"type":"packed"}'}));
    await flush();
    expect(editor.run).not.toHaveBeenCalled();
    dispose();
});
