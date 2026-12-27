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
    const joined = await frame.service.joinThroughPage(async () => prepare(frame.vm));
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
    link.send('edits', {n: 1, edits: 'nothing'});
    link.send('edits', {n: 2, edits: [{k: 'blocks', t: '__proto__', i: 'a', v: {}}]});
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

test('values that running the project changed go in and out of the frame, and are not shared', async () => {
    const page = await host();
    page.vm.runtime.targets[0].createVariable('score', 'score', '');
    page.vm.setVariableValue(page.vm.runtime.targets[0].id, 'score', 1);
    const friend = await join(page);
    const score = ({vm}) => vm.runtime.getTargetForStage().lookupVariableById('score');
    await until(() => score(friend) && score(friend).value === 1);
    score(page).value = 5;
    const frame = await lock(page);
    expect(score(frame).value).toBe(5);
    score(frame).value = 9;
    const [{id}] = page.vm.runtime.targets;
    const load = page.vm.loadProject(await frame.vm.saveProjectSb3('arraybuffer'), {
        mwSameProject: true, mwPreserveProjectSource: true, mwFromLockedEditor: true, skipGitImport: true
    });
    frame.close();
    await load;
    expect(score(page).value).toBe(9);
    expect(page.vm.runtime.getTargetForStage().id).toBe(id);
    expect(page.service.isConnected).toBe(true);
    addBlock(page.vm, 'later');
    await until(() => friend.vm.runtime.targets.some(({blocks}) => blocks.getBlock('later')));
    expect(score(friend).value).toBe(1);
    expect(friend.problems).toEqual([]);
});

test('the same file counts once, and files over the limit are reported', async () => {
    const page = await host();
    const frame = await lock(page);
    const {link} = frame.service._session;
    const relay = page.service._relay;
    const id = letter => `${letter.repeat(32)}.png`;
    for (let round = 0; round < 3; round++) link.send('file', {id: id('a'), bytes: new Uint8Array(1000)});
    await until(() => relay.kept > 0);
    await wait(10);
    expect(relay.kept).toBe(1000);
    relay.kept = 400 * 1024 * 1024;
    link.send('file', {id: id('b'), bytes: new Uint8Array(1000)});
    await until(() => page.problems.length);
    expect(page.problems[0].error).toContain('too large to share');
});
