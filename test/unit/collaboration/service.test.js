import {CollabService} from '../../../src/lib/collaboration';
import {projectSession} from '../../../src/modules/project-session';
import {addBlock, assetServer, makeVM, until, wait} from '../../fixtures/collab-editors';
import {World} from '../../fixtures/collab-world';
import {moveTargets, passListIndexes} from '../../../src/addons/addons/folders/reorder.js';

jest.mock('../../../src/lib/api/restore-points', () => ({
    createRestorePoint: jest.fn(() => Promise.resolve()),
    createSafetyRestorePoint: jest.fn(() => Promise.resolve())
}));
jest.mock('../../../src/lib/git/workspace.js', () => jest.requireMock('../../../src/lib/git/browser-git.js'));
jest.mock('../../../src/lib/git/browser-git.js', () => ({
    createRepoBackup: jest.fn(async () => jest.fn())
}));

const mockTooLarge = {files: Infinity};
jest.mock('../../../src/modules/project-file', () => {
    const actual = jest.requireActual('../../../src/modules/project-file');
    return {
        ...actual,
        confirmProjectSize: input => actual.openAnySize(input, anySize => {
            if (!anySize) actual.checkProjectSize(input, mockTooLarge);
        })
    };
});
const {setSizeQuestion} = require('../../../src/modules/project-file');

const originalFetch = global.fetch;
let world;
let open;

beforeEach(() => {
    localStorage.clear();
    world = new World();
    open = [];
    global.fetch = assetServer(world);
});

afterEach(async () => {
    for (const {service, vm} of open) {
        service.disconnect();
        vm.quit();
    }
    await wait(20);
    world.close();
    global.fetch = originalFetch;
});

const editor = () => {
    const service = new CollabService();
    const vm = makeVM();
    service.init(vm);
    const failures = [];
    service.on('connection-failed', reason => failures.push(reason));
    service.on('join-denied', reason => failures.push(reason));
    service.on('edit-error', reason => failures.push(reason));
    const made = {service, vm, failures, snapshot: () => vm.editingCommands.snapshot()};
    open.push(made);
    return made;
};

const pair = async (options = {}) => {
    const host = editor();
    const guest = editor();
    await host.service.connectToRoom('test', 'host', true, 'public');
    await until(() => host.service.getInviteLink());
    let ready = false;
    guest.service.on('session-ready', () => {
        ready = true;
    });
    await guest.service.connectToRoom('test', 'guest', false, 'private', null, null, options(host));
    await until(() => ready);
    return {host, guest};
};

const joinPair = () => pair(() => ({}));
const joinByLink = () => pair(({service}) => ({invite: service._session.inviteKey}));

const same = (one, other) => until(() => (
    JSON.stringify(one.snapshot()) === JSON.stringify(other.snapshot()) &&
    !one.service._session.hasUnsentEdits && !other.service._session.hasUnsentEdits
)).catch(() => {
    expect(one.snapshot()).toEqual(other.snapshot());
});

test('a guest loads the project, and edits go both ways', async () => {
    const {host, guest} = await joinPair();
    expect(guest.snapshot()).toEqual(host.snapshot());
    const {id} = guest.vm.editingTarget;
    await guest.vm.renameSprite(id, 'Together');
    await host.vm.postSpriteInfo({x: 73});
    addBlock(guest.vm, 'from-guest');
    addBlock(host.vm, 'from-host');
    await until(() => host.vm.editingTarget.blocks.getBlock('from-guest'));
    await same(host, guest);
    expect(host.vm.runtime.getTargetById(id).getName()).toBe('Together');
    expect(guest.vm.runtime.getTargetById(id).x).toBe(73);
    expect([...host.failures, ...guest.failures]).toEqual([]);
});

describe('a very large shared project', () => {
    let ask;
    let stopAsking;
    beforeEach(() => {
        mockTooLarge.files = 0;
        ask = jest.fn();
        stopAsking = setSizeQuestion(ask);
    });
    afterEach(() => {
        mockTooLarge.files = Infinity;
        stopAsking();
    });

    test('opens after one question, also when the host sends another one', async () => {
        ask.mockResolvedValue(true);
        const {host, guest} = await joinPair();
        expect(guest.snapshot()).toEqual(host.snapshot());
        const other = makeVM();
        other.runtime.targets[1].sprite.name = 'Replacement';
        const project = await other.saveProjectSb3('arraybuffer');
        other.quit();
        await host.vm.loadProject(project);
        await until(() => guest.vm.runtime.targets.some(target => target.getName() === 'Replacement'));
        expect(ask).toHaveBeenCalledTimes(1);
    });

    test.each([true, false])('is asked about once when the host sends another one meanwhile, answer %p', async reply => {
        let answer;
        ask.mockImplementation(() => new Promise(resolve => {
            answer = resolve;
        }));
        const host = editor();
        const guest = editor();
        await host.service.connectToRoom('test', 'host', true, 'public');
        await guest.service.connectToRoom('test', 'guest');
        await until(() => answer);
        const other = makeVM();
        other.runtime.targets[1].sprite.name = 'Replacement';
        const project = await other.saveProjectSb3('arraybuffer');
        other.quit();
        const token = guest.service._loadToken;
        await host.vm.loadProject(project);
        await until(() => guest.service._loadToken > token);
        answer(reply);
        const isReplaced = () => guest.vm.runtime.targets.some(target => target.getName() === 'Replacement');
        await until(() => (reply ? isReplaced() : !guest.service.isConnected));
        await wait(50);
        expect(isReplaced()).toBe(reply);
        expect(guest.service.isConnected).toBe(reply);
        expect(ask).toHaveBeenCalledTimes(1);
    });

    test('is left alone after a no, and the open project stays', async () => {
        ask.mockResolvedValue(false);
        const host = editor();
        const guest = editor();
        const before = guest.vm.runtime.targets.slice();
        await host.service.connectToRoom('test', 'host', true, 'public');
        const ended = new Promise(resolve => guest.service.on('disconnected', resolve));
        await guest.service.connectToRoom('test', 'guest');
        await ended;
        expect(ask).toHaveBeenCalledTimes(1);
        expect(guest.vm.runtime.targets).toEqual(before);
        expect(guest.service.isConnected).toBe(false);
        expect(guest.failures).toEqual([]);
    });
});

test('sprites added at the same time reach everyone with one id each', async () => {
    const {host, guest} = await joinPair();
    const bytes = await guest.vm.exportSprite(guest.vm.editingTarget.id, 'arraybuffer');
    await Promise.all([guest.vm.addSprite(bytes), host.vm.addSprite(bytes.slice(0))]);
    await until(() => host.vm.runtime.targets.length === 4 && guest.vm.runtime.targets.length === 4);
    await same(host, guest);
    const names = host.vm.runtime.targets.map(target => target.getName());
    expect(new Set(names).size).toBe(4);
});

test('the open project is let go while a guest loads the shared one', async () => {
    const host = editor();
    const guest = editor();
    projectSession(host.vm).openedFrom = 'project:1';
    projectSession(guest.vm).openedFrom = 'project:2';
    await host.service.connectToRoom('test', 'host', true, 'public');
    await guest.service.connectToRoom('test', 'guest');
    await until(() => guest.vm.runtime.targets[1].id === host.vm.runtime.targets[1].id);
    expect(projectSession(guest.vm).openedFrom).toBeNull();
    expect(projectSession(host.vm).openedFrom).toBe('project:1');
});

test('a guest who opens another project leaves the session first', async () => {
    const {host, guest} = await joinPair();
    const left = jest.fn();
    guest.service.on('left-for-other-project', left);
    await guest.vm.loadProject(await guest.vm.saveProjectSb3('arraybuffer'));
    expect(left).toHaveBeenCalledTimes(1);
    expect(guest.service.isConnected).toBe(false);
    expect(host.service.isConnected).toBe(true);
});

test('a host who opens another project sends it to everyone', async () => {
    const {host, guest} = await joinPair();
    const other = makeVM();
    other.runtime.targets[1].sprite.name = 'Replacement';
    const project = await other.saveProjectSb3('arraybuffer');
    other.quit();
    await host.vm.loadProject(project);
    expect(host.service.isConnected).toBe(true);
    await until(() => guest.vm.runtime.targets.some(target => target.getName() === 'Replacement'));
    await same(host, guest);
});

test('JavaScript stays off when the host opens another project during a session', async () => {
    const {host, guest} = await joinPair();
    host.vm.extensionManager.setProjectCodeAllowed(true);
    const other = makeVM();
    other.runtime.targets[1].sprite.name = 'Replacement';
    const project = await other.saveProjectSb3('arraybuffer');
    other.quit();
    await host.vm.loadProject(project);
    expect(host.vm.extensionManager.projectCodeAllowed).toBe(false);
    await expect(host.service._loadExtension('foo', {url: 'patching'})).resolves.toBe(false);
    expect(host.vm.extensionManager.isExtensionLoaded('patching')).toBe(false);
    await until(() => guest.vm.runtime.targets.some(target => target.getName() === 'Replacement'));
});

test('a host who opens another project while offline sends it once they are back', async () => {
    const {host, guest} = await joinPair();
    const other = makeVM();
    other.runtime.targets[1].sprite.name = 'Replacement';
    const project = await other.saveProjectSb3('arraybuffer');
    other.quit();
    world.online = false;
    const {connection} = host.service._session;
    connection.drop(connection.socket);
    await host.vm.loadProject(project);
    addBlock(host.vm, 'made-offline');
    world.online = true;
    window.dispatchEvent(new Event('online'));
    await until(() => guest.vm.runtime.targets.some(target => target.getName() === 'Replacement'));
    await same(host, guest);
    await until(() => guest.vm.runtime.targets[1].blocks.getBlock('made-offline'));
    expect(host.service.isConnected).toBe(true);
});

test('a damaged record from someone else does not stop anyone from saving', async () => {
    const {host, guest} = await joinPair();
    const t = host.vm.editingTarget.id;
    guest.service._session.submit([
        {k: 'variables', t, i: 'v', v: {}},
        {k: 'comments', t, i: 'c', v: {}},
        {k: 'blocks', t, i: 'b', v: {opcode: 'event_broadcast'}},
        {k: 'props', t, p: {x: {}, size: 'big'}}
    ]);
    await until(() => host.vm.editingTarget.blocks.getBlock('b'));
    expect(() => host.vm.toJSON()).not.toThrow();
    expect(() => host.vm.emitWorkspaceUpdate()).not.toThrow();
    expect(host.vm.editingTarget.x).toBe(0);
});

test('declining an extension keeps the project openable', async () => {
    const {host, guest} = await joinPair();
    const t = host.vm.editingTarget.id;
    guest.vm.securityManager.canLoadExtensionFromProject = () => Promise.resolve(false);
    host.service._session.submit([
        {k: 'extension', i: 'foo', v: {url: 'https://example.com/foo.js'}},
        {k: 'blocks', t, i: 'f', v: {opcode: 'foo_bar'}},
        {k: 'blocks', t, i: 'g', v: {opcode: 'ghost_bar'}}
    ]);
    await until(() => guest.vm.editingTarget.blocks.getBlock('g'));
    await until(() => guest.vm.extensionManager.isExtensionUnloaded('foo'));
    const saved = await guest.vm.saveProjectSb3('arraybuffer');
    expect(JSON.parse(guest.vm.toJSON()).extensionURLs).toEqual({
        foo: 'https://example.com/foo.js', ghost: 'data:text/javascript,'
    });
    const other = makeVM();
    other.securityManager.canLoadExtensionFromProject = () => Promise.resolve(false);
    await other.loadProject(saved);
    const opcodes = Object.values(other.runtime.targets[1].blocks._blocks).map(block => block.opcode);
    expect(opcodes).toEqual(expect.arrayContaining(['foo_bar', 'ghost_bar']));
    other.quit();
});

test('someone waiting to be let in can still work on their own project', async () => {
    const host = editor();
    const guest = editor();
    const events = [];
    guest.service.on('join-pending', () => events.push('pending'));
    guest.service.on('join-approved', () => events.push('approved'));
    await host.service.connectToRoom('test', 'host', true, 'private');
    await guest.service.connectToRoom('test', 'guest', false);
    expect(events).toEqual(['pending']);
    await guest.vm.renameSprite(guest.vm.editingTarget.id, 'Mine');
    addBlock(guest.vm, 'mine');
    expect(guest.vm.editingTarget.getName()).toBe('Mine');
    expect(guest.vm.editingTarget.blocks.getBlock('mine')).toBeDefined();
    expect(host.vm.editingTarget.getName()).toBe('Sprite');
    const [request] = host.service._session.requests.keys();
    host.service._session.command({type: 'approve', id: request, role: 'edit'});
    await same(host, guest);
    expect(events).toEqual(['pending', 'approved']);
});

test('leaving stops watching project loads', async () => {
    const {host} = await joinPair();
    const watching = host.vm._loadProjectInterceptors.length;
    host.service.disconnect();
    host.service.disconnect();
    expect(host.vm._loadProjectInterceptors).toHaveLength(watching - 1);
});

test('a guest from the invite link watches until the host lets them edit', async () => {
    const {host, guest} = await joinByLink();
    expect(guest.service.getMyRole()).toBe('watch');
    await expect(guest.vm.renameSprite(guest.vm.editingTarget.id, 'Nope')).rejects.toThrow(/watching/);
    addBlock(guest.vm, 'nope');
    expect(guest.vm.editingTarget.blocks.getBlock('nope')).toBeUndefined();
    host.service.setUserRole(guest.service.getCurrentUserId(), 'edit');
    await until(() => guest.service.getMyRole() === 'edit');
    await guest.vm.renameSprite(guest.vm.editingTarget.id, 'Allowed');
    await same(host, guest);
    expect(host.vm.editingTarget.getName()).toBe('Allowed');
});

test('work done while reconnecting arrives once the guest is back', async () => {
    const {host, guest} = await joinPair();
    const bytes = await guest.vm.exportSprite(guest.vm.editingTarget.id, 'arraybuffer');
    world.online = false;
    const {connection} = guest.service._session;
    connection.drop(connection.socket);
    await guest.vm.addSprite(bytes);
    addBlock(guest.vm, 'offline');
    await wait(20);
    expect(host.vm.runtime.targets).toHaveLength(2);
    world.online = true;
    window.dispatchEvent(new Event('online'));
    await until(() => host.vm.runtime.targets.length === 3);
    await same(host, guest);
});

test('leaving right after an edit still delivers it', async () => {
    const {host, guest} = await joinPair();
    addBlock(guest.vm, 'last');
    guest.service.disconnect();
    await until(() => host.vm.editingTarget.blocks.getBlock('last'));
});

test('an abandoned connection attempt rejects as cancelled', async () => {
    const {service} = editor();
    const attempt = service.connectToRoom('test', 'host', true);
    service.disconnect();
    await expect(attempt).rejects.toMatchObject({cancelled: true});
});

test('class accounts cannot use room codes and only load gallery extensions', async () => {
    localStorage.setItem('mw:classroom-student', '1');
    const {service} = editor();
    for (const isHost of [true, false]) {
        await expect(service.connectToRoom('cool-cat-123', 'ada~k7p2q', isHost))
            .rejects.toMatchObject({collabCode: 'CLASSROOM_ROOM_CODE'});
    }
    expect(service._session).toBeNull();
    const load = jest.fn(() => Promise.resolve());
    const recordUnloadedExtension = jest.fn();
    const loader = new CollabService();
    loader.vm = {
        extensionManager: {isBuiltinExtension: id => id === 'pen', recordUnloadedExtension},
        editingCommands: {extensions: {loadExtensionURL: load}}
    };
    expect(await loader._loadExtension('pen', {})).toBe(true);
    expect(await loader._loadExtension('gallery', {url: 'https://extensions.turbowarp.org/Lily/Skins.js'})).toBe(true);
    expect(await loader._loadExtension('custom', {url: 'https://example.com/tracker.js'})).toBe(false);
    expect(load.mock.calls.map(([url]) => url)).toEqual(['pen', 'https://extensions.turbowarp.org/Lily/Skins.js']);
    expect(recordUnloadedExtension.mock.calls).toEqual([['custom', 'https://example.com/tracker.js', {denied: true}]]);
});

test('a folder of sprites moved by one person moves for everyone, and stays put for a watcher', async () => {
    const {host, guest} = await joinByLink();
    const bytes = await host.vm.exportSprite(host.vm.editingTarget.id, 'arraybuffer');
    for (let i = 0; i < 2; i++) await host.vm.addSprite(bytes.slice(0));
    await until(() => guest.vm.runtime.targets.length === 4);
    await same(host, guest);
    const ids = ({vm}) => vm.runtime.targets.map(({id}) => id);
    const move = ({vm}) => {
        const [stage, first, second, last] = vm.runtime.targets;
        return moveTargets(vm, [stage, last, first, second], [first, second]);
    };
    const [stage, a, b, c] = ids(host);
    expect(move(guest)).toBe(false);
    expect(ids(guest)).toEqual([stage, a, b, c]);
    expect(move(host)).toBe(true);
    expect(ids(host)).toEqual([stage, c, a, b]);
    await same(host, guest);
    expect(ids(guest)).toEqual([stage, c, a, b]);
});

test('costume indexes from a list with folders reach the sprite untouched', async () => {
    const {host} = await joinPair();
    const target = host.vm.editingTarget;
    target.reorderCostume = jest.fn(() => true);
    passListIndexes(host.vm, 'reorderCostume');
    host.vm.reorderCostume(target.id, 9, 7);
    expect(target.reorderCostume).toHaveBeenCalledWith(9, 7);
});

test('costumes added, redrawn and switched reach everyone with their images', async () => {
    const {host, guest} = await joinPair();
    const {storage} = host.vm.runtime;
    const svg = colour => `<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><path fill="${colour}"/></svg>`;
    const asset = storage.createAsset(
        storage.AssetType.ImageVector, 'svg', new TextEncoder().encode(svg('red')), null, true
    );
    const {id} = host.vm.editingTarget;
    await host.vm.addCostume(`${asset.assetId}.svg`, {
        name: 'red', asset, md5: `${asset.assetId}.svg`, dataFormat: 'svg', rotationCenterX: 2, rotationCenterY: 2
    }, id);
    await until(() => guest.vm.runtime.getTargetById(id).getCostumes().length === 2);
    host.vm.editingCommands.request('selectCostume', [1]);
    guest.vm.updateSvg(0, svg('blue'), 2, 2);
    await same(host, guest);
    for (const {vm, service, failures} of [host, guest]) {
        const costumes = vm.runtime.getTargetById(id).getCostumes();
        const texts = costumes.map(costume => costume.asset.decodeText());
        expect(texts).toEqual([svg('blue'), svg('red')]);
        expect(service.isConnected).toBe(true);
        expect(failures).toEqual([]);
    }
});
