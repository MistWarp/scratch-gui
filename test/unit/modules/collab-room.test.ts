import {afterEach, beforeEach, describe, expect, test} from '@jest/globals';
import {hashOf, toSnapshot, type Edit} from '../../../src/modules/collab-document';
import type {SessionOptions} from '../../../src/modules/collab-client';
import {COLLAB_VERSION, type ProjectBase, type RoomPrivacy, type ServerMessage} from '../../../src/modules/collab-protocol';
import {makeProject, makeSprite, Person, wait, World} from '../../fixtures/collab-world';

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
        bob.session.command({type: 'rebase', key: 'k', base: {files: {}, targets: [], snapshot: makeProject({})}});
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
        world.memberLimit = () => Promise.resolve(64);
        const ann = await host('public', {authorization: () => Promise.resolve('Bearer pro')});
        const others = await Promise.all(Array.from({length: 31}, (_, index) => join(`p${String(index)}`)));
        for (const other of others) other.addBlock(other.name);
        await wait(200);
        expect(ann.blocks).toHaveLength(31);
        expectSame(ann, ...others);
    });
});

const emptyBase = (): ProjectBase => (
    {files: {}, targets: [], snapshot: makeProject({a: makeSprite('Evil')})}
);
const creating = (extra: Partial<SessionOptions> = {}): Partial<SessionOptions> => ({
    ownerSecret: 'mallory', create: {base: emptyBase(), privacy: 'public', inviteRole: 'edit'}, ...extra
});
const vanish = async (...group: Person[]): Promise<void> => {
    world.online = false;
    for (const one of group) one.drop();
    await settle();
};
const spriteName = ({session}: Person): unknown => session.replica.state.targets.get('a')?.props.name;

describe('keeping strangers out', () => {
    test.each([['a room code', undefined, 'ROOM_TAKEN'], ['a project', scope, 'NOT_ALLOWED']])(
        'an empty room for %s cannot be taken over by someone else', async (_label, own, code) => {
            world.team = (_scope, authorization) => Promise.resolve(authorization === 'ann' ? 'edit' : null);
            const ann = await host('private', own ? {scope: own, authorization: () => Promise.resolve('ann')} : {});
            ann.addBlock('a1');
            await settle();
            await vanish(ann);
            world.pass(61 * 1000);
            ann.addBlock('a2');
            world.online = true;
            expect(await refusal('mallory', creating())).toBe(code);
            await reconnect();
            expect(ann.blocks).toEqual(['a1', 'a2']);
            expect(ann.session.isHost).toBe(true);
        });

    test('someone returning to an expired room that a stranger reopened is not given their project', async () => {
        const ann = await host('public', {ownerSecret: 'ann'});
        const bob = await join('bob');
        await vanish(ann, bob);
        world.pass(16 * MINUTE);
        world.online = true;
        const mallory = person('mallory', creating());
        await mallory.session.start();
        await reconnect();
        for (let round = 0; round < 200; round++) {
            if ([ann, bob].every(one => one.saw('connection-failed').length)) break;
            await wait(50);
        }
        await settle();
        for (const one of [ann, bob]) {
            expect(one.saw('project').filter(detail => (
                (detail as {base: {snapshot: {targets: {a: {props: {name: string}}}}}})
                    .base.snapshot.targets.a.props.name === 'Evil'
            ))).toHaveLength(0);
            expect(spriteName(one)).toBe('Cat');
            expect(one.saw('connection-failed')).toHaveLength(1);
        }
    }, 15000);

    test('the key from before a kick stops working', async () => {
        const ann = await host();
        const bob = await join('bob');
        const {editorKey} = bob.session as unknown as {editorKey: string};
        world.forgetEverything();
        await settle();
        for (let round = 0; round < 80 && ann.saw('reconnected').length + bob.saw('reconnected').length < 2; round++) {
            await wait(100);
        }
        const [owner, other] = ann.session.isHost ? [ann, bob] : [bob, ann];
        owner.session.command({type: 'kick', id: other.session.id ?? never()});
        await settle();
        const again = person('someone-new');
        Object.assign(again.session, {former: {key: editorKey}});
        await expect(again.session.start()).rejects.toMatchObject({collabCode: 'ROOM_NOT_FOUND'});
    }, 15000);

    test('closing the tab while the project is checked leaves nobody behind', async () => {
        let answer: (role: 'edit') => void = never;
        world.team = () => new Promise(resolve => {
            answer = resolve;
        });
        const ann = person('ann', creating({scope, authorization: () => Promise.resolve('ann')}));
        ann.session.start().catch(() => undefined);
        await settle();
        ann.session.leave();
        await settle();
        answer('edit');
        await settle();
        expect(world.room.exists).toBe(false);
    });

    test('a host who reloads gets the running session back, not their old copy', async () => {
        const ann = await host();
        const bob = await join('bob');
        bob.addBlock('b1');
        await vanish(ann);
        world.online = true;
        const again = await host();
        expect(again.blocks).toEqual(['b1']);
        expect(again.session.isHost).toBe(true);
    });
});

describe('a host who opens another project', () => {
    test('while offline still brings everyone along', async () => {
        const ann = await host();
        const bob = await join('bob');
        ann.addBlock('old');
        await settle();
        await vanish(ann);
        ann.session.replaceProject({files: {}, targets: [], snapshot: makeProject({a: makeSprite('Dog')})});
        ann.addBlock('new');
        bob.addBlock('b1');
        await reconnect();
        for (const one of [ann, bob]) {
            expect(spriteName(one)).toBe('Dog');
            expect(one.blocks).toEqual(['new']);
        }
        expect(ann.saw('project')).toHaveLength(0);
        expectSame(ann, bob);
        ann.addBlock('later');
        await settle();
        expectSame(ann, bob);
    });

    test('twice in a row ends on the second one', async () => {
        const ann = await host();
        const bob = await join('bob');
        for (const name of ['Dog', 'Fish']) {
            ann.session.replaceProject({files: {}, targets: [], snapshot: makeProject({a: makeSprite(name)})});
            ann.addBlock(`in-${name}`);
        }
        await settle();
        expect(spriteName(bob)).toBe('Fish');
        expect(bob.blocks).toEqual(['in-Fish']);
        expectSame(ann, bob);
    });

    test('is told when they are no longer the host', async () => {
        const ann = await host();
        const bob = await join('bob');
        bob.session.replaceProject({files: {}, targets: [], snapshot: makeProject()});
        await settle();
        expect(bob.saw('rebase-refused')).toHaveLength(1);
        expect(ann.saw('project')).toHaveLength(0);
    });
});

test('an edit too large to send is taken back without holding up later ones', async () => {
    const ann = await host();
    const bob = await join('bob');
    ann.session.submit([{
        k: 'variables', t: 'a', i: 'v', v: {id: 'v', name: 'v', type: '', isCloud: false, value: 'x'.repeat(26e6)}
    }]);
    ann.addBlock('a1');
    await settle();
    expect(ann.saw('edit-refused')).toEqual([{reason: 'too-large'}]);
    expect(bob.blocks).toEqual(['a1']);
    expectSame(ann, bob);
}, 30000);

describe('keeping the room usable', () => {
    const big = (id: string, size: number): Edit => ({
        k: 'variables', t: 'a', i: id, v: {id, name: id, type: '', isCloud: false, value: 'x'.repeat(size)}
    });

    test('a full project refuses more, but still takes deletions', async () => {
        const ann = await host();
        ann.session.submit([big('one', 15e6)]);
        ann.session.submit([big('two', 15e6)]);
        ann.session.submit([{k: 'variables', t: 'a', i: 'one', v: null}]);
        ann.addBlock('a1');
        for (let round = 0; round < 60 && ann.session.hasUnsentEdits; round++) await wait(50);
        expect(ann.saw('edit-refused')).toEqual([{reason: 'too-large'}]);
        expect(Array.from(ann.session.replica.state.targets.get('a')?.variables.keys() ?? [])).toEqual([]);
        expectSame(ann);
    }, 30000);

    test('a host who took over keeps their own role when the link changes', async () => {
        const ann = await host();
        ann.session.command({type: 'invite', role: 'edit'});
        await settle();
        const bob = await join('bob', {invite: ann.session.inviteKey ?? ''});
        ann.session.leave();
        await settle();
        bob.session.command({type: 'invite', role: 'watch'});
        await settle();
        expect(bob.session.isHost).toBe(true);
        expect(bob.session.role).toBe('edit');
    });

    test('someone who leaves can finish uploading, someone kicked cannot', async () => {
        const ann = await host();
        const bob = await join('bob');
        const cat = await join('cat');
        const secrets = [bob, cat].map(({session}) => (
            (session as unknown as {member: {id: string; secret: string}}).member
        ));
        bob.session.leave();
        ann.session.command({type: 'kick', id: idOf(ann, 'cat')});
        await settle();
        expect(secrets.map(({id, secret}) => world.room.memberAccess(id, secret))).toEqual(['edit', null]);
        world.now += 11 * MINUTE;
        expect(world.room.memberAccess(secrets[0]?.id ?? '', secrets[0]?.secret ?? '')).toBeNull();
    });

    test('a welcome that never arrived does not cost the host their edits', async () => {
        const ann = person('ann', {
            ownerSecret: 'ann-owns-it',
            create: {base: {files: {}, targets: [], snapshot: makeProject()}, privacy: 'public', inviteRole: 'edit'}
        });
        const internals = ann.session as unknown as {receive(message: {type: string}): void};
        const receive = internals.receive.bind(ann.session);
        let lost = 0;
        internals.receive = message => {
            if (message.type === 'welcome' && !lost++) ann.drop();
            else if (lost !== 1 || message.type === 'welcome') receive(message);
            if (message.type === 'welcome' && lost === 1) lost = 1;
        };
        void ann.session.start();
        await settle();
        ann.addBlock('a1');
        for (let round = 0; round < 60 && !ann.saw('admitted').length; round++) await wait(50);
        await settle();
        expect(ann.saw('admitted')).toEqual([{created: true}]);
        expect(ann.saw('project')).toHaveLength(0);
        expect(ann.blocks).toEqual(['a1']);
        expect(ann.session.users.size).toBe(1);
        expectSame(ann, await join('bob'));
    }, 15000);
});

describe('project roles that change during a session', () => {
    const roleOf: Record<string, 'edit' | 'watch'> = {};
    const as = (name: string): Partial<SessionOptions> => ({scope, authorization: () => Promise.resolve(name)});
    const verify = async (one: Person): Promise<void> => {
        await (one.session as unknown as {verify(): Promise<void>}).verify();
        await settle();
    };

    beforeEach(() => {
        Object.assign(roleOf, {ann: 'edit', bob: 'edit', cat: 'edit'});
        world.team = (_scope, authorization) => Promise.resolve(roleOf[authorization] ?? null);
    });

    test('are followed for editors, viewers and the host', async () => {
        const ann = await host('private', as('ann'));
        const bob = await join('bob', as('bob'));
        const cat = await join('cat', as('cat'));
        roleOf.bob = 'watch';
        delete roleOf.ann;
        await verify(bob);
        expect(bob.session.role).toBe('watch');
        await verify(ann);
        expect(ann.saw('connection-failed')).toHaveLength(1);
        expect(cat.session.isHost).toBe(true);
        const base = {files: {}, targets: [], snapshot: makeProject()};
        const create = {base, privacy: 'private' as const, inviteRole: 'watch' as const};
        expect(await refusal('ann', {...as('ann'), ownerSecret: 'ann-owns-it', create})).toBe('NOT_ALLOWED');
    });

    test('cannot be dodged with another name after a kick, or by never checking in', async () => {
        const ann = await host('private', as('ann'));
        await join('bob', as('bob'));
        const cat = await join('cat', as('cat'));
        ann.session.command({type: 'kick', id: idOf(ann, 'bob')});
        await settle();
        expect(await refusal('not-bob', as('bob'))).toBe('BANNED');
        world.now += 31 * MINUTE;
        cat.addBlock('late');
        await settle();
        expect(cat.saw('edit-refused')).toEqual([{reason: 'watching'}]);
    });

    test('take the host powers away from a host who never checks in', async () => {
        const ann = await host('private', as('ann'));
        const bob = await join('bob', as('bob'));
        delete roleOf.ann;
        world.now += 31 * MINUTE;
        ann.session.command({type: 'kick', id: idOf(ann, 'bob')});
        ann.session.command({type: 'end'});
        await settle();
        expect(bob.saw('kicked')).toEqual([]);
        expect(bob.saw('ended')).toEqual([]);
        const base = {files: {}, targets: [], snapshot: makeProject()};
        const saved = world.store.read()?.room.creation;
        expect(saved).not.toBeNull();
        const create = {key: saved?.key ?? '', base, privacy: 'private' as const, inviteRole: 'watch' as const};
        const answers: ServerMessage[] = [];
        await world.room.receive({
            id: 'x',
            send: message => {
                answers.push(message);
            },
            close: () => undefined,
            remember: () => undefined
        }, null, {
            type: 'hello',
            version: COLLAB_VERSION,
            username: 'ann',
            scope,
            authorization: 'ann',
            ownerSecret: 'ann-owns-it',
            create
        });
        expect(answers).toEqual([expect.objectContaining({type: 'denied', code: 'NOT_ALLOWED'})]);
    });
});

describe('tier member limits', () => {
    test('free and anonymous rooms cap at 5 users and still allow reconnecting members', async () => {
        const ann = await host();
        expect(ann.session.maxMembers).toBe(5);
        const bob = await join('bob');
        await join('cat');
        await join('dan');
        await join('eve');
        expect(await refusal('fay')).toBe('ROOM_FULL');
        world.online = false;
        bob.drop();
        await settle();
        await reconnect();
        expect(bob.saw('reconnected')).toHaveLength(1);
        expect(ann.session.users.size).toBe(5);
    });

    test('host subscription tier raises the room cap and persists across restarts', async () => {
        world.memberLimit = authorization => Promise.resolve(authorization === 'Bearer lite-token' ? 8 : 5);
        const ann = await host('public', {authorization: () => Promise.resolve('Bearer lite-token')});
        expect(ann.session.maxMembers).toBe(8);
        for (let index = 2; index <= 6; index++) await join(`user-${String(index)}`);
        world.sleepAndWake();
        await join('user-7');
        await join('user-8');
        expect(await refusal('user-9')).toBe('ROOM_FULL');
    });

    test('falls back to 5 when the tier lookup fails', async () => {
        world.memberLimit = () => Promise.reject(new Error('offline'));
        const ann = await host('public', {authorization: () => Promise.resolve('Bearer broken')});
        expect(ann.session.maxMembers).toBe(5);
    });

    test('host approval and switching to public cannot exceed the room cap', async () => {
        world.memberLimit = () => Promise.resolve(2);
        const ann = await host('private', {authorization: () => Promise.resolve('Bearer tiny')});
        expect(ann.session.maxMembers).toBe(2);
        const bob = person('bob');
        const cat = person('cat');
        await Promise.all([bob.session.start(), cat.session.start()]);
        await settle();
        expect(ann.session.requests.size).toBe(2);
        ann.session.command({type: 'privacy', privacy: 'public'});
        await settle();
        expect(ann.session.users.size).toBe(2);
        expect(bob.saw('admitted')).toHaveLength(1);
        expect(cat.saw('connection-failed')).toEqual([expect.objectContaining({collabCode: 'ROOM_FULL'})]);
    });

    test('approving a waiting request when full turns the requester away', async () => {
        world.memberLimit = () => Promise.resolve(2);
        const ann = await host('private', {authorization: () => Promise.resolve('Bearer tiny')});
        const bob = person('bob');
        await bob.session.start();
        await settle();
        const requestId = Array.from(ann.session.requests.keys())[0] ?? '';
        await join('cat', {invite: ann.session.inviteKey ?? undefined});
        ann.session.command({type: 'approve', id: requestId, role: 'edit'});
        await settle();
        expect(ann.session.users.size).toBe(2);
        expect(bob.saw('connection-failed')).toEqual([expect.objectContaining({collabCode: 'ROOM_FULL'})]);
    });

    test('project sessions enforce team limits and raise the cap when a higher-tier member joins', async () => {
        world.team = () => Promise.resolve('edit');
        world.teamLimit = (_scope, authorization) => Promise.resolve(authorization === 'pro' ? 20 : 5);
        const as = (name: string): Partial<SessionOptions> => ({
            scope, authorization: () => Promise.resolve(name)
        });
        const ann = await host('private', as('ann'));
        expect(ann.session.maxMembers).toBe(5);
        for (let index = 2; index <= 5; index++) await join(`free-${String(index)}`, as(`free-${String(index)}`));
        expect(await refusal('free-6', as('free-6'))).toBe('ROOM_FULL');
        const pro = await join('pro', as('pro'));
        expect(pro.session.maxMembers).toBe(20);
        expect(ann.session.maxMembers).toBe(20);
        await join('free-7', as('free-7'));
        expect(ann.session.users.size).toBe(7);
    });
});
