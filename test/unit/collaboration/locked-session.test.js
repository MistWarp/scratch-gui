import md5 from 'js-md5';

import {captureProject} from '../../../src/modules/collab-client';
import {CollabService} from '../../../src/lib/collaboration';
import {addBlock, assetServer, makeVM, until, wait} from '../../fixtures/collab-editors';
import {World} from '../../fixtures/collab-world';
import {lockedEditor} from '../../../src/lib/locked-editor';
import {PROJECT_CODE, extensionAccess} from '../../../src/modules/extension-access';

jest.mock('../../../src/lib/api/restore-points', () => ({
    createRestorePoint: jest.fn(() => Promise.resolve()),
    createSafetyRestorePoint: jest.fn(() => Promise.resolve())
}));
jest.mock('../../../src/lib/git/browser-git.js', () => ({
    createRepoBackup: jest.fn(async () => jest.fn())
}));

jest.setTimeout(20000);

const {MessageChannel: NodeChannel} = jest.requireActual('worker_threads');

const originalFetch = global.fetch;
const RealChannel = global.MessageChannel;
const realClone = global.structuredClone;
let world;
let open;
let ports;
let stops;

beforeEach(() => {
    localStorage.clear();
    world = new World();
    open = [];
    ports = [];
    stops = [];
    global.fetch = assetServer(world);
    global.MessageChannel = class {
        constructor () {
            const {port1, port2} = new NodeChannel();
            Object.assign(this, {port1, port2});
            ports.push(port1, port2);
        }
    };
    jest.spyOn(window, 'postMessage').mockImplementation((data, origin, transferred) => {
        window.dispatchEvent(Object.assign(new Event('message'), {data, ports: transferred, source: window}));
    });
});

afterEach(async () => {
    for (const stop of stops) stop();
    for (const {service, vm} of open) {
        service.disconnect();
        vm.quit();
    }
    await wait(20);
    for (const port of ports) port.close();
    world.close();
    window.postMessage.mockRestore();
    global.fetch = originalFetch;
    global.MessageChannel = RealChannel;
    global.structuredClone = realClone;
});

const editor = () => {
    const service = new CollabService();
    const vm = makeVM();
    service.init(vm);
    const problems = [];
    for (const event of ['connection-failed', 'join-denied', 'edit-error']) {
        service.on(event, reason => problems.push(reason));
    }
    const made = {problems, service, snapshot: () => vm.editingCommands.snapshot(), vm};
    open.push(made);
    return made;
};

const element = {contentWindow: window, addEventListener: () => {}, removeEventListener: () => {}};

const lock = async (page, prepare = () => {}) => {
    const frame = editor();
    await frame.vm.loadProject(await page.vm.saveProjectSb3('arraybuffer'));
    const close = page.service.serveFrame(() => element);
    stops.push(close);
    const joined = await frame.service.joinThroughPage(async urls => prepare(frame.vm, urls));
    return {...frame, close, joined};
};

const host = async () => {
    const page = editor();
    await page.service.connectToRoom('test', 'host', true, 'public');
    await until(() => page.service.getInviteLink());
    return page;
};

const join = async (page, asEditor = true) => {
    const person = editor();
    let ready = false;
    person.service.on('session-ready', () => {
        ready = true;
    });
    await person.service.connectToRoom('test', 'friend', false, 'private', null, null,
        {invite: page.service._session.inviteKey});
    await until(() => ready);
    if (asEditor) {
        page.service.setUserRole(person.service.getCurrentUserId(), 'edit');
        await until(() => person.service.getMyRole() === 'edit');
    }
    return person;
};

const text = ({snapshot}) => JSON.stringify(snapshot());
const same = async (...editors) => {
    await until(() => editors.every(item => text(item) === text(editors[0]))).catch(() => {
        for (const item of editors) expect(item.snapshot()).toEqual(editors[0].snapshot());
    });
};

const directEditor = page => {
    const frame = editor();
    const control = lockedEditor(page.vm);
    const state = control.getState();
    control.getState = () => ({...state, phase: 'open', direct: true});
    control.captureSession = jest.fn(() => Promise.resolve({
        snapshot: JSON.stringify(captureProject(frame.vm)),
        files: frame.vm.saveProjectSb3DontZip({allowOptimization: false})
    }));
    control.run = jest.fn(command => {
        if (command === 'joinLive') frame.service.joinThroughPage(() => Promise.resolve());
    });
    const stop = page.service.serveFrame(() => element);
    stops.push(stop);
    page.vm.clear();
    jest.spyOn(page.vm, 'saveProjectSb3DontZip');
    jest.spyOn(page.vm, 'loadProject').mockImplementation(input => frame.vm.loadProject(input));
    return {frame, control};
};

test('a single loaded editor hosts a room while the signed-in page stays empty', async () => {
    const page = editor();
    const {frame, control} = directEditor(page);
    addBlock(frame.vm, 'before-room');
    await page.service.connectToRoom('test', 'host', true, 'public');
    await until(() => page.service.getInviteLink() && frame.service.isConnected);
    const friend = await join(page);
    await same(frame, friend);
    addBlock(frame.vm, 'from-live-frame');
    addBlock(friend.vm, 'from-other-person');
    await until(() => frame.vm.editingTarget.blocks.getBlock('from-other-person'));
    await until(() => friend.vm.editingTarget.blocks.getBlock('from-live-frame'));
    await same(frame, friend);
    expect(control.captureSession).toHaveBeenCalledTimes(1);
    expect(page.vm.loadProject).not.toHaveBeenCalled();
    expect(page.vm.saveProjectSb3DontZip).not.toHaveBeenCalled();
    expect(page.vm.runtime.targets).toHaveLength(0);
    page.service.disconnect();
    await until(() => !frame.service.isConnected);
    expect(frame.vm.editingTarget.blocks.getBlock('from-other-person')).toBeTruthy();
});

test('hosting keeps declined and unavailable extensions in the room and the next save', async () => {
    const page = editor();
    const {frame} = directEditor(page);
    const urls = {declined: 'https://example.com/declined.js', offline: 'https://example.com/offline.js'};
    addBlock(frame.vm, 'declined-block', 'declined_example');
    addBlock(frame.vm, 'unavailable-block', 'offline_example');
    frame.vm.extensionManager.recordUnloadedExtension('declined', urls.declined, {denied: true});
    frame.vm.extensionManager.recordUnloadedExtension('offline', urls.offline, {error: new Error('Offline')});
    await page.service.connectToRoom('test', 'host', true, 'public');
    await until(() => page.service.getInviteLink() && frame.service.isConnected);
    addBlock(frame.vm, 'after-joining');
    const room = page.service._session.replica.state;
    await until(() => room.targets.get(frame.vm.editingTarget.id).blocks.has('after-joining'));
    for (const [id, url] of Object.entries(urls)) {
        expect(room.extensions.get(id)).toMatchObject({url});
        expect(frame.vm.extensionManager.isExtensionUnloaded(id)).toBe(true);
    }
    expect(JSON.parse(frame.vm.toJSON()).extensionURLs).toMatchObject(urls);
});

test('switching projects during capture does not attach the new one to the old room', async () => {
    const page = editor();
    const {frame, control} = directEditor(page);
    const captured = control.captureSession.getMockImplementation();
    control.captureSession.mockImplementationOnce(async () => {
        const before = await captured();
        const state = control.getState();
        control.getState = () => ({...state, generation: state.generation + 1});
        return before;
    });
    await expect(page.service.connectToRoom('test', 'host', true, 'public')).rejects.toMatchObject({cancelled: true});
    expect(frame.service.isConnected).toBe(false);
    expect(control.run).not.toHaveBeenCalledWith('joinLive');
});

test('the host keeps blocks, sprites and variable values edited while a new room is connecting', async () => {
    const page = editor();
    const {frame, control} = directEditor(page);
    const captured = control.captureSession.getMockImplementation();
    const bytes = await frame.vm.exportSprite(frame.vm.editingTarget.id, 'arraybuffer');
    const first = frame.vm.editingTarget;
    const stage = frame.vm.runtime.getTargetForStage();
    stage.createVariable('speed', 'speed', '', false);
    control.captureSession.mockImplementationOnce(async () => {
        const before = await captured();
        addBlock(frame.vm, 'edited-while-connecting');
        frame.vm.setVariableValue(stage.id, 'speed', 7);
        await frame.vm.renameSprite(first.id, 'Still here');
        await frame.vm.addSprite(bytes);
        return before;
    });
    await page.service.connectToRoom('test', 'host', true, 'public');
    await until(() => page.service.getInviteLink() && frame.service.isConnected);
    const friend = await join(page);
    await until(() => friend.vm.runtime.targets.length === 3);
    expect(frame.vm.runtime.getTargetById(first.id).blocks.getBlock('edited-while-connecting')).toBeTruthy();
    expect(friend.vm.runtime.getTargetById(first.id).getName()).toBe('Still here');
    expect(friend.vm.runtime.getTargetForStage().variables.speed.value).toBe(7);
    expect(friend.vm.runtime.getTargetById(first.id).blocks.getBlock('edited-while-connecting')).toBeTruthy();
    await same(frame, friend);
});

test('a single loaded editor joins the room through the page without waiting on itself', async () => {
    const owner = await host();
    const page = editor();
    const {frame} = directEditor(page);
    await page.service.connectToRoom('test', 'participant', false, 'private', null, null,
        {invite: owner.service._session.inviteKey});
    await until(() => frame.service.isConnected);
    owner.service.setUserRole(page.service.getCurrentUserId(), 'edit');
    await until(() => frame.service.getMyRole() === 'edit');
    addBlock(owner.vm, 'from-outside');
    await until(() => frame.vm.editingTarget.blocks.getBlock('from-outside'));
    addBlock(frame.vm, 'from-inside');
    await until(() => owner.vm.editingTarget.blocks.getBlock('from-inside'));
    expect(page.vm.runtime.targets).toHaveLength(0);
    expect(page.vm.loadProject).toHaveBeenCalledTimes(1);
    expect(page.vm.saveProjectSb3DontZip).not.toHaveBeenCalled();
    await same(owner, frame);
});

test('the page will not start a room with an unreadable snapshot', async () => {
    const page = editor();
    const {control} = directEditor(page);
    control.captureSession.mockResolvedValueOnce({files: {}, snapshot: '{}'});
    await expect(page.service.connectToRoom('test', 'host', true, 'public')).rejects.toThrow();
    expect(page.service.isConnected).toBe(false);
});

test('edits made in the frame reach the page and everyone else, and theirs reach the frame', async () => {
    const page = await host();
    const frame = await lock(page);
    const friend = await join(page);
    expect(frame.joined).toBe(true);
    await same(page, frame, friend);
    addBlock(frame.vm, 'from-frame');
    addBlock(friend.vm, 'from-friend');
    await frame.vm.renameSprite(frame.vm.editingTarget.id, 'Together');
    await friend.vm.postSpriteInfo({x: 73});
    await until(() => friend.vm.editingTarget.blocks.getBlock('from-frame'));
    await until(() => frame.vm.editingTarget.blocks.getBlock('from-friend'));
    await same(page, frame, friend);
    expect(friend.vm.editingTarget.getName()).toBe('Together');
    expect(frame.vm.editingTarget.x).toBe(73);
    expect([...page.problems, ...frame.problems, ...friend.problems]).toEqual([]);
});

test('sprites and costumes made in the frame arrive with their images', async () => {
    const page = await host();
    const frame = await lock(page);
    const friend = await join(page);
    const bytes = await frame.vm.exportSprite(frame.vm.editingTarget.id, 'arraybuffer');
    await frame.vm.addSprite(bytes);
    await until(() => friend.vm.runtime.targets.length === 3 && page.vm.runtime.targets.length === 3);
    await friend.vm.addSprite(bytes.slice(0));
    await until(() => frame.vm.runtime.targets.length === 4);
    await same(page, frame, friend);
});

test('someone who watches can not change the project from their frame', async () => {
    const page = await host();
    const friend = await join(page, false);
    const frame = await lock(friend);
    await same(page, friend, frame);
    const {_session: session} = frame.service;
    session.submit([{k: 'props', t: frame.vm.editingTarget.id, p: {x: 42}}]);
    await until(() => friend.problems.length > 0);
    await until(() => session.replica.state.targets.get(frame.vm.editingTarget.id).props.x !== 42);
    expect(page.vm.editingTarget.x).not.toBe(42);
    await same(page, friend, frame);
});

test('the frame never learns the room secrets, and can not use what only the page may do', async () => {
    const page = await host();
    const frame = await lock(page);
    const {_session: session} = page.service;
    const seen = JSON.stringify([
        Array.from(frame.service._session.users), frame.service._session.id, frame.service.getInviteLink()
    ]);
    expect(seen).not.toContain(session.inviteKey);
    expect(seen).not.toContain(session.member.secret);
    expect(() => frame.service.setInviteRole('edit')).toThrow();
    expect(frame.service.setUserRole('someone', 'edit')).toBe(false);
});

test('leaving the session keeps the project open in the frame', async () => {
    const page = await host();
    const frame = await lock(page);
    addBlock(frame.vm, 'before');
    await until(() => page.vm.editingTarget.blocks.getBlock('before'));
    let ended = null;
    frame.service.on('disconnected', details => {
        ended = details;
    });
    page.service.disconnect();
    await until(() => ended);
    expect(ended).toEqual({isQuiet: true});
    addBlock(frame.vm, 'after');
    await wait(20);
    expect(frame.vm.editingTarget.blocks.getBlock('after')).toBeTruthy();
    expect(frame.problems).toEqual([]);
});

test('a frame without a live session opens as usual', async () => {
    const page = editor();
    const frame = await lock(page);
    expect(frame.joined).toBe(false);
    addBlock(frame.vm, 'alone');
    expect(frame.vm.editingTarget.blocks.getBlock('alone')).toBeTruthy();
});

test('damaged messages from the frame are ignored', async () => {
    const page = await host();
    const frame = await lock(page);
    const before = text(page);
    const {link} = frame.service._session;
    link.send('edits', null);
    link.send('edits', {n: 1, edits: '"nothing"'});
    link.send('edits', {n: 2, edits: JSON.stringify([{k: 'blocks', t: '__proto__', i: 'a', v: {}}])});
    link.send('file', {id: '../../secret', bytes: new Uint8Array(1)});
    link.send('presence', {type: 'cursor', payload: 'x'});
    await wait(30);
    expect(text(page)).toBe(before);
    await expect(link.request('file', '../project')).rejects.toThrow('Unknown file');
});

test('someone who joins is asked about JavaScript that the page of the host left off', async () => {
    const guard = () => ({
        canKeepExtension: jest.fn(() => false),
        canLoadExtensionFromProject: jest.fn(() => Promise.resolve(false))
    });
    const page = editor();
    addBlock(page.vm, 'script', 'patching_command');
    page.vm.securityManager = guard();
    await page.service.connectToRoom('test', 'host', true, 'public');
    await until(() => page.service.getInviteLink());
    const person = editor();
    person.vm.securityManager = guard();
    await person.service.connectToRoom('test', 'friend', false, 'private', null, null,
        {invite: page.service._session.inviteKey});
    const {canLoadExtensionFromProject: ask} = person.vm.securityManager;
    await until(() => ask.mock.calls.length > 0);
    expect(ask).toHaveBeenCalledWith('builtin:patching');
    expect(person.vm.editingTarget.blocks.getBlock('script')).toBeTruthy();
});

test('a frame that keeps asking for the whole project gets it at a limited pace', async () => {
    const page = await host();
    const frame = await lock(page);
    const session = frame.service._session;
    const load = jest.spyOn(session.replica, 'load');
    for (let round = 0; round < 50; round++) session.link.send('resync');
    addBlock(page.vm, 'meanwhile');
    await until(() => frame.vm.editingTarget.blocks.getBlock('meanwhile'));
    await until(() => text(frame) === text(page));
    expect(load.mock.calls.length).toBeLessThanOrEqual(2);
});

test('JavaScript someone adds during the session stays on when their editor locks, for everyone', async () => {
    const page = await host();
    const frame = await lock(page, vm => {
        if (!vm.extensionManager.isExtensionLoaded('patching')) vm.extensionManager.loadExtensionIdSync('patching');
    });
    expect(frame.vm.extensionManager.isExtensionLoaded('patching')).toBe(true);
    addBlock(frame.vm, 'nudge');
    await until(() => page.service._session.replica.state.extensions.has('patching'));
});

test('someone who watches does not add extensions to the project', async () => {
    const page = await host();
    const watcher = await join(page, false);
    const frame = await lock(watcher, vm => {
        if (!vm.extensionManager.isExtensionLoaded('patching')) vm.extensionManager.loadExtensionIdSync('patching');
    });
    await wait(30);
    expect(frame.vm.extensionManager.isExtensionLoaded('patching')).toBe(false);
    expect(page.service._session.replica.state.extensions.has('patching')).toBe(false);
    expect(frame.problems).toEqual([]);
});

const loadPatching = vm => {
    if (!vm.extensionManager.isExtensionLoaded('patching')) vm.extensionManager.loadExtensionIdSync('patching');
};

test('an extension someone removes does not come back with the next frame', async () => {
    const page = await host();
    extensionAccess(page.vm).withhold({url: PROJECT_CODE});
    const frame = await lock(page, loadPatching);
    const shared = () => page.service._session.replica.state.extensions.has('patching');
    addBlock(frame.vm, 'nudge');
    await until(shared);
    await frame.vm.extensionManager.removeExtension('patching');
    addBlock(frame.vm, 'again');
    await until(() => !shared());
    expect(extensionAccess(page.vm).isWithheld(PROJECT_CODE)).toBe(false);
});

test('a frame that goes away while it waits for the project gets no relay', async () => {
    const page = await host();
    page.service._bridge.suspend();
    const close = page.service.serveFrame(() => element);
    const frame = editor();
    const joined = frame.service.joinThroughPage(() => Promise.resolve());
    await wait(20);
    close();
    page.service._resumeBridge();
    expect(await joined).toBe(false);
    await wait(20);
    expect(page.service._relay).toBe(null);
});

test('a frame that is still opening when the session ends starts over', async () => {
    const page = await host();
    const restart = jest.spyOn(lockedEditor(page.vm), 'restart');
    let finish;
    const frame = lock(page, () => new Promise(resolve => {
        finish = resolve;
    }));
    await until(() => finish);
    page.service.disconnect();
    await wait(10);
    finish();
    expect((await frame).joined).toBe(false);
    expect(restart).toHaveBeenCalledTimes(1);
});

const png = bytes => ({id: `${md5(bytes)}.png`, bytes});

test('files count once for the whole session, under their own name, and over the limit are reported', async () => {
    const page = await host();
    const frame = await lock(page);
    const {link} = frame.service._session;
    const {_frameFiles: files, _baseAssets: kept} = page.service;
    const first = png(new Uint8Array(1000).fill(1));
    const wrong = {id: `${'b'.repeat(32)}.png`, bytes: new Uint8Array(1000)};
    link.send('file', wrong);
    for (let round = 0; round < 3; round++) link.send('file', first);
    const tiny = png(new Uint8Array(new ArrayBuffer(5000), 0, 1));
    link.send('file', tiny);
    await until(() => files.ids.has(tiny.id));
    expect(files.size).toBe(1001);
    expect(kept.has(wrong.id)).toBe(false);
    expect(kept.get(tiny.id).buffer.byteLength).toBe(1);
    kept.delete(tiny.id);
    link.send('file', tiny);
    await until(() => kept.has(tiny.id));
    expect(files.size).toBe(1001);
    files.size = 400 * 1024 * 1024;
    link.send('file', png(new Uint8Array(1000).fill(2)));
    await until(() => page.problems.length);
    expect(page.problems[0].error).toContain('too large to share');
});

test('messages that would take forever to check are refused straight away', async () => {
    const page = await host();
    const frame = await lock(page);
    const before = text(page);
    let layers = {};
    for (let depth = 0; depth < 38; depth++) layers = {x: layers, y: layers};
    const relay = page.service._relay;
    const share = jest.spyOn(page.service._session, 'sharePresence');
    relay.takeEdits({n: 1, edits: [{k: 'layout', p: layers}]});
    relay.takePresence({type: 'cursor', payload: layers});
    relay.takeEdits({n: 2, edits: '[{"k":"layout"'});
    relay.takePresence({type: 'cursor', payload: '{'});
    expect(share).not.toHaveBeenCalled();
    expect(text(page)).toBe(before);
    addBlock(page.vm, 'fine');
    await until(() => frame.vm.editingTarget.blocks.getBlock('fine'));
});

test('a frame that drops its connection during the session is closed', async () => {
    const page = await host();
    const close = jest.spyOn(lockedEditor(page.vm), 'close');
    const frame = await lock(page);
    frame.service._session.link.send('leaving');
    await until(() => close.mock.calls.length);
    expect(page.service._relay).toBe(null);
});

test('a frame that has not asked to join yet starts over when the session ends', async () => {
    const page = await host();
    extensionAccess(page.vm).withhold({url: PROJECT_CODE});
    const restart = jest.spyOn(lockedEditor(page.vm), 'restart');
    stops.push(page.service.serveFrame(() => element));
    page.service.disconnect();
    await until(() => restart.mock.calls.length);
    expect(restart).toHaveBeenCalledWith([PROJECT_CODE]);
});

test('an extension removed while the frame opens does not come back', async () => {
    const page = await host();
    extensionAccess(page.vm).withhold({url: PROJECT_CODE});
    const asked = [];
    await lock(page, (vm, urls) => {
        asked.push(urls);
        extensionAccess(page.vm).release(PROJECT_CODE);
    });
    expect(asked).toEqual([[PROJECT_CODE], []]);
});
