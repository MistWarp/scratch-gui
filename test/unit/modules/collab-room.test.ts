import {afterEach, beforeEach, describe, expect, test} from '@jest/globals';
import {hashOf, toSnapshot} from '../../../src/modules/collab-document';
import type {SessionOptions} from '../../../src/modules/collab-client';
import type {RoomPrivacy} from '../../../src/modules/collab-protocol';
import {makeProject, Person, wait, World} from '../../fixtures/collab-world';

const MINUTE = 60 * 1000;
const scope = {projectId: 'p1', branch: 'main'};
let world: World;
let people: Person[];

const settle = async (): Promise<void> => {
    for (let round = 0; round < 12; round++) await wait();
};

const person = (name: string, options: Partial<SessionOptions> = {}): Person => {
    const made = new Person(name, options);
    people.push(made);
    return made;
};

const host = async (privacy: RoomPrivacy = 'public', options: Partial<SessionOptions> = {}): Promise<Person> => {
    const made = person('ann', {
        ownerSecret: 'ann-owns-it',
        create: {base: {files: {}, targets: [], snapshot: makeProject()}, privacy, inviteRole: 'watch'},
        ...options
    });
    await made.session.start();
    await settle();
    return made;
};

const join = async (name: string, options: Partial<SessionOptions> = {}): Promise<Person> => {
    const made = person(name, options);
    await made.session.start();
    await settle();
    return made;
};

const reconnect = async (): Promise<void> => {
    world.online = true;
    window.dispatchEvent(new Event('online'));
    await settle();
};

const refusal = (name: string, options: Partial<SessionOptions> = {}): Promise<string> => (
    person(name, options).session.start()
        .then(() => 'joined', (error: unknown) => (error as {collabCode?: string}).collabCode ?? 'failed')
);

const expectSame = (...group: Person[]): void => {
    const [first] = group;
    for (const {session} of group) {
        expect(session.replica.waiting).toHaveLength(0);
        expect(toSnapshot(session.replica.state)).toEqual(toSnapshot(first?.session.replica.state ?? never()));
        expect(hashOf(session.replica.state)).toBe(hashOf(first?.session.replica.state ?? never()));
    }
};

const never = (): never => {
    throw new Error('Nobody to compare');
};

const roles = ({session}: Person): Record<string, string> =>
    Object.fromEntries(Array.from(session.users.values(), ({username, role}) => [username, role]));

const idOf = (viewer: Person, name: string): string =>
    Array.from(viewer.session.users.values()).find(({username}) => username === name)?.id ?? never();

beforeEach(() => {
    world = new World();
    people = [];
});

afterEach(async () => {
    for (const {session} of people) session.leave();
    await settle();
    world.close();
});

describe('editing together', () => {
    test('everyone gets every edit, and edits made at the same moment all survive', async () => {
        const ann = await host();
        const bob = await join('bob');
        const cat = await join('cat');
        ann.addBlock('a1');
        bob.addBlock('b1');
        cat.addBlock('c1');
        await settle();
        expect(ann.blocks).toEqual(['a1', 'b1', 'c1']);
        expectSame(ann, bob, cat);
    });

    test('edits made offline reach everyone in the order they were made', async () => {
        const ann = await host();
        const bob = await join('bob');
        world.online = false;
        bob.drop();
        bob.addBlock('b1');
        bob.addBlock('b2', {parent: 'b1', topLevel: false});
        ann.addBlock('a1');
        await settle();
        expect(ann.blocks).toEqual(['a1']);
        await reconnect();
        expect(bob.saw('reconnected')).toHaveLength(1);
        expect(bob.saw('project')).toHaveLength(1);
        expect(ann.blocks).toEqual(['a1', 'b1', 'b2']);
        expectSame(ann, bob);
    });

    test('an edit made in response to a missed change does not overtake waiting edits', async () => {
        const ann = await host();
        const bob = await join('bob');
        world.online = false;
        bob.drop();
        bob.addBlock('b1');
        ann.addBlock('a1');
        await settle();
        let answered = false;
        bob.session.on('changed', () => {
            if (answered) return;
            answered = true;
            bob.addBlock('b2');
        });
        await reconnect();
        expect(answered).toBe(true);
        expect(ann.blocks).toEqual(['a1', 'b1', 'b2']);
        expectSame(ann, bob);
    });

    test('someone who missed too much gets the whole project and keeps their own edits', async () => {
        const ann = await host();
        const bob = await join('bob');
        world.online = false;
        bob.drop();
        bob.addBlock('b1');
        for (let index = 0; index < 900; index++) ann.addBlock(`x${String(index % 5)}`, {x: index + 1});
        await settle();
        await reconnect();
        expect(ann.blocks).toContain('b1');
        expectSame(ann, bob);
    });

    test('a server restart loses nothing and nobody has to rejoin', async () => {
        const ann = await host();
        const bob = await join('bob');
        ann.addBlock('a1');
        await settle();
        world.sleepAndWake();
        bob.addBlock('b1');
        await settle();
        expect(bob.saw('reconnecting')).toHaveLength(0);
        expect(ann.blocks).toEqual(['a1', 'b1']);
        expectSame(ann, bob);
    });

    test('when the server lost the room, editors bring it back with their work', async () => {
        const ann = await host();
        const bob = await join('bob');
        ann.addBlock('a1');
        await settle();
        world.forgetEverything();
        await settle();
        bob.addBlock('b1');
        for (let round = 0; round < 80 && ann.blocks.length < 2; round++) await wait(100);
        await settle();
        expect(ann.blocks).toEqual(['a1', 'b1']);
        expectSame(ann, bob);
    }, 15000);

    test('a damaged edit is refused and taken back', async () => {
        const ann = await host();
        ann.session.submit([{k: 'nonsense'} as never, {k: 'blocks', t: 'a', i: 'bad', v: {id: 'bad'}}]);
        await settle();
        expect(ann.saw('edit-refused')).toEqual([{reason: 'invalid'}]);
        expect(ann.blocks).toEqual([]);
    });

    test('the host opening another project loads it for everyone', async () => {
        const ann = await host();
        const bob = await join('bob');
        ann.addBlock('a1');
        await settle();
        ann.session.replaceProject({files: {}, targets: [], snapshot: makeProject()});
        await settle();
        expect(bob.saw('project')).toMatchObject([{replaced: false}, {replaced: true}]);
        expect(ann.saw('project')).toHaveLength(0);
        bob.addBlock('b1');
        await settle();
        expect(ann.blocks).toEqual(['b1']);
        expectSame(ann, bob);
    });
});

describe('who can come in', () => {
    test('a private room asks the host, who can let people in or not', async () => {
        const ann = await host('private');
        const bob = await join('bob');
        const cat = await join('cat');
        expect(bob.saw('waiting')).toHaveLength(1);
        expect(bob.saw('project')).toHaveLength(0);
        const [first, second] = ann.saw('request') as {id: string; username: string}[];
        expect([first?.username, second?.username]).toEqual(['bob', 'cat']);
        ann.session.command({type: 'approve', id: first?.id ?? '', role: 'edit'});
        ann.session.command({type: 'deny', id: second?.id ?? '', reason: 'Not today'});
        await settle();
        expect(roles(ann)).toEqual({ann: 'edit', bob: 'edit'});
        expect(cat.saw('connection-failed')).toMatchObject([{collabCode: 'DENIED', message: 'Not today'}]);
    });

    test('someone who gives up waiting leaves the list', async () => {
        const ann = await host('private');
        const bob = await join('bob');
        bob.session.leave();
        await settle();
        expect(ann.saw('request-cancelled')).toMatchObject([{username: 'bob'}]);
    });

    test('making the room public lets everyone waiting in', async () => {
        const ann = await host('private');
        await join('bob');
        ann.session.command({type: 'privacy', privacy: 'public'});
        await settle();
        expect(roles(ann)).toEqual({ann: 'edit', bob: 'edit'});
    });

    test('the invite link skips asking and carries its own role', async () => {
        const ann = await host('private');
        const bob = await join('bob', {invite: ann.session.inviteKey ?? ''});
        expect(bob.session.inviteKey).toBeNull();
        expect(roles(ann).bob).toBe('watch');
        ann.session.command({type: 'invite', role: 'edit'});
        await settle();
        expect(bob.session.role).toBe('edit');
    });

    test('watchers see everything, but their edits are refused', async () => {
        const ann = await host('private');
        const bob = await join('bob', {invite: ann.session.inviteKey ?? ''});
        ann.addBlock('a1');
        bob.addBlock('b1');
        await settle();
        expect(bob.saw('edit-refused')).toEqual([{reason: 'watching'}]);
        expect(ann.blocks).toEqual(['a1']);
        expectSame(ann, bob);
        ann.session.command({type: 'role', id: idOf(ann, 'bob'), role: 'edit'});
        await settle();
        bob.addBlock('b2');
        await settle();
        expect(ann.blocks).toEqual(['a1', 'b2']);
    });

    test('only the host can change roles, kick, replace the project or end the session', async () => {
        const ann = await host();
        const bob = await join('bob');
        bob.session.command({type: 'kick', id: idOf(bob, 'ann')});
        bob.session.command({type: 'role', id: idOf(bob, 'ann'), role: 'watch'});
        bob.session.command({type: 'rebase', base: {files: {}, targets: [], snapshot: makeProject({})}});
        bob.session.command({type: 'end'});
        await settle();
        expect(roles(ann)).toEqual({ann: 'edit', bob: 'edit'});
        expect(ann.session.isHost).toBe(true);
        expect(ann.saw('project')).toHaveLength(0);
    });

    test('someone who was kicked stays out for a while, even with their old link', async () => {
        const ann = await host('private');
        const invite = ann.session.inviteKey ?? '';
        const bob = await join('bob', {invite});
        ann.session.command({type: 'kick', id: idOf(ann, 'bob')});
        await settle();
        expect(bob.saw('kicked')).toHaveLength(1);
        expect(ann.session.inviteKey).not.toBe(invite);
        expect(await refusal('bob', {invite: ann.session.inviteKey ?? ''})).toBe('BANNED');
        world.pass(11 * MINUTE);
        expect(await refusal('bob', {invite: ann.session.inviteKey ?? ''})).toBe('joined');
    });

    test('a room that is not open, or already taken, says so', async () => {
        expect(await refusal('bob')).toBe('ROOM_NOT_FOUND');
        await host();
        const create = {base: {files: {}, targets: [], snapshot: makeProject()}, privacy: 'public', inviteRole: 'watch'};
        expect(await refusal('eve', {ownerSecret: 'other', create: create as never})).toBe('ROOM_TAKEN');
    });

    test('project sessions check every person with the API', async () => {
        world.team = (_scope, authorization) => (
            authorization === 'broken' ? Promise.reject(new Error('down')) :
                Promise.resolve(({ann: 'edit', bob: 'edit', cat: 'watch'} as const)[authorization] ?? null)
        );
        const as = (name: string, extra = {}): Partial<SessionOptions> => ({
            scope, authorization: () => Promise.resolve(name), ...extra
        });
        const ann = await host('private', as('ann'));
        await join('bob', as('bob'));
        await join('cat', as('cat'));
        expect(roles(ann)).toEqual({ann: 'edit', bob: 'edit', cat: 'watch'});
        await join('guest', {invite: ann.session.inviteKey ?? ''});
        const team = Array.from(ann.session.users.values()).filter(user => user.team)
            .map(user => user.username);
        expect(team).toEqual(['bob', 'cat']);
        expect(await refusal('eve', as('eve'))).toBe('NOT_ALLOWED');
        expect(await refusal('dan')).toBe('NOT_ALLOWED');
        expect(await refusal('dan', as('bob', {scope: {...scope, branch: 'other'}}))).toBe('NOT_ALLOWED');
        expect(await refusal('dan', as('broken'))).toBe('UNVERIFIED');
    });

    test('someone outside the project cannot open its session', async () => {
        const create = {base: {files: {}, targets: [], snapshot: makeProject()}, privacy: 'public', inviteRole: 'edit'};
        expect(await refusal('eve', {scope, create: create as never})).toBe('NOT_ALLOWED');
        expect(world.room.exists).toBe(false);
    });

    test('another version is told to reload', async () => {
        await host();
        const eve = person('eve');
        const {connection} = eve.session as unknown as {connection: {send(message: object): Promise<void>}};
        const send = connection.send.bind(connection);
        connection.send = message => send({...message, version: 5});
        await expect(eve.session.start()).rejects.toMatchObject({collabCode: 'VERSION'});
    });
});

describe('coming and going', () => {
    test('a short disconnect is not announced, a long one is', async () => {
        const ann = await host();
        const bob = await join('bob');
        world.online = false;
        bob.drop();
        await settle();
        world.pass(10 * 1000);
        await settle();
        expect(ann.saw('left')).toHaveLength(0);
        world.pass(15 * 1000);
        await settle();
        expect(ann.saw('left')).toMatchObject([{username: 'bob'}]);
        await reconnect();
        expect(ann.saw('joined')).toHaveLength(2);
        expect(roles(ann)).toEqual({ann: 'edit', bob: 'edit'});
    });

    test('the host can leave and the longest-standing editor takes over', async () => {
        const ann = await host('private');
        const bob = await join('bob', {invite: ann.session.inviteKey ?? ''});
        ann.session.command({type: 'privacy', privacy: 'public'});
        await settle();
        const cat = await join('cat');
        ann.addBlock('a1');
        ann.session.leave();
        await settle();
        expect(cat.session.isHost).toBe(true);
        expect(bob.session.hostId).toBe(cat.session.id);
        expect(cat.session.inviteKey).not.toBeNull();
        expect(cat.blocks).toEqual(['a1']);
    });

    test('a host whose tab vanished is replaced, and gets the room back when they return', async () => {
        const ann = await host();
        const bob = await join('bob');
        world.online = false;
        ann.drop();
        await settle();
        world.pass(25 * 1000);
        await settle();
        expect(bob.session.isHost).toBe(true);
        await reconnect();
        expect(ann.session.isHost).toBe(true);
        expect(bob.session.isHost).toBe(false);
    });

    test('an editor who joins after the host vanished becomes the host', async () => {
        const ann = await host();
        const bob = await join('bob');
        ann.session.command({type: 'role', id: idOf(ann, 'bob'), role: 'watch'});
        await settle();
        world.online = false;
        ann.drop();
        await settle();
        world.pass(MINUTE);
        world.online = true;
        const cat = await join('cat');
        expect(bob.session.isHost).toBe(false);
        expect(cat.session.isHost).toBe(true);
    });

    test('ending the session tells everyone and forgets the project', async () => {
        const ann = await host();
        const bob = await join('bob');
        ann.session.command({type: 'end'});
        await settle();
        expect(bob.saw('ended')).toHaveLength(1);
        expect(world.room.exists).toBe(false);
        expect(world.store.read()).toBeNull();
    });

    test('an empty room is forgotten after 15 minutes, not before', async () => {
        const ann = await host();
        world.online = false;
        ann.drop();
        await settle();
        world.pass(14 * MINUTE);
        expect(world.room.exists).toBe(true);
        world.pass(2 * MINUTE);
        expect(world.room.exists).toBe(false);
        expect(world.store.read()).toBeNull();
    });

    test('cursors reach everyone else and say who they are from', async () => {
        const ann = await host();
        const bob = await join('bob');
        bob.session.sharePresence('cursor', {x: 1, y: 2});
        await settle();
        expect(ann.saw('presence')).toEqual([
            {from: bob.session.id, envelope: {type: 'cursor', payload: {x: 1, y: 2}}}
        ]);
        expect(bob.saw('presence')).toHaveLength(0);
    });

    test('32 people can edit at once', async () => {
        const ann = await host();
        const others = await Promise.all(Array.from({length: 31}, (_, index) => join(`p${String(index)}`)));
        for (const other of others) other.addBlock(other.name);
        await wait(200);
        expect(ann.blocks).toHaveLength(31);
        expectSame(ann, ...others);
    });
});
