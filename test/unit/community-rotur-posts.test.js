jest.mock('../../src/lib/rotur/identity.js', () => ({
    getRoturToken: () => 'token',
    getState: () => ({status: 'ready', user: {username: 'kit'}})
}));
jest.mock('../../src/lib/rotur/oauth.js', () => ({
    readSession: jest.fn(() => ({accessToken: 'token', username: 'kit'}))
}));
jest.mock('../../src/lib/rotur/client.js', () => {
    const create = jest.fn(() => Promise.resolve({id: 'sdk'}));
    const vote = jest.fn(() => Promise.resolve({poll: {total: 1}}));
    return {
        ensureScopes: jest.fn(() => Promise.resolve(true)),
        isLoggedIn: () => true,
        loadRotur: () => Promise.resolve({loggedIn: true, posts: {create, vote}}),
        create,
        vote
    };
});

import {create, ensureScopes, vote} from '../../src/lib/rotur/client.js';
import {readSession} from '../../src/lib/rotur/oauth.js';
import rotur from '../../src/community/rotur.js';

const realFetch = global.fetch;

afterEach(() => {
    global.fetch = realFetch;
    create.mockClear();
});

describe('creating claw posts', () => {
    test('uses the SDK and marks the post as made in MistWarp', async () => {
        await rotur.createPost('hello', {profileOnly: true});
        expect(create).toHaveBeenCalledWith('hello', {profileOnly: true, os: 'MistWarp'});
    });

    test('sends made_with in the v2 body when a project is attached', async () => {
        global.fetch = jest.fn(() => Promise.resolve({ok: true, json: () => Promise.resolve({id: 'p9'})}));
        const madeWith = {app: 'MistWarp', kind: 'project', ref: 'p1', url: 'https://mistwarp.org/project/p1'};
        await expect(rotur.createPost('look', {
            profileOnly: false, attachments: ['a', 'b'], poll: ['x', 'y'], madeWith
        })).resolves.toEqual({id: 'p9'});
        expect(create).not.toHaveBeenCalled();
        const [url, init] = global.fetch.mock.calls[0];
        expect(url).toBe('https://api.rotur.dev/v2/posts');
        expect(init.method).toBe('POST');
        expect(init.headers).toEqual({'Authorization': 'Bearer token', 'Content-Type': 'application/json'});
        expect(JSON.parse(init.body)).toEqual({
            content: 'look', os: 'MistWarp', made_with: madeWith, attachments: 'a,b', poll: ['x', 'y']
        });
    });
});

describe('voting in claw polls', () => {
    test('asks Rotur for the vote permission before voting', async () => {
        await expect(rotur.votePost('p1', 2)).resolves.toEqual({poll: {total: 1}});
        expect(ensureScopes).toHaveBeenCalledWith(['posts:vote'], {prompt: true});
        expect(vote).toHaveBeenCalledWith('p1', 2);
    });

    test('does not vote when the permission is refused', async () => {
        ensureScopes.mockClear();
        vote.mockClear();
        ensureScopes.mockResolvedValueOnce(false);
        await expect(rotur.votePost('p1', 0)).rejects.toThrow('MistWarp needs your permission on Rotur to do this.');
        expect(vote).not.toHaveBeenCalled();
    });
});

const respond = (status, body) => Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => (body === null ? Promise.reject(new Error('not json')) : Promise.resolve(body))
});

const freshRotur = () => {
    let fresh;
    jest.isolateModules(() => {
        fresh = require('../../src/community/rotur.js').default;
    });
    return fresh;
};

describe('claw v2 features', () => {
    test('For You returns its page and remembers when the API has no such route', async () => {
        const client = freshRotur();
        global.fetch = jest.fn(() => respond(200, {
            items: [{id: 'a', user: 'mist', reasons: [{type: 'fresh'}]}, null], next_cursor: 'c1', personalised: false
        }));
        await expect(client.forYou({limit: 20})).resolves.toEqual({
            items: [{id: 'a', user: 'mist', reasons: [{type: 'fresh'}]}], next_cursor: 'c1', personalised: false
        });
        expect(global.fetch.mock.calls[0][0]).toBe('https://api.rotur.dev/v2/feed/for-you?limit=20');

        const old = freshRotur();
        global.fetch = jest.fn(() => respond(404, null));
        await expect(old.forYou()).resolves.toBeNull();
        await expect(old.forYou()).resolves.toBeNull();
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test('For You that is switched off counts as missing', async () => {
        const client = freshRotur();
        global.fetch = jest.fn(() => respond(503, {error: 'off', code: 'not_available'}));
        await expect(client.forYou()).resolves.toBeNull();
    });

    test('a missing post in a thread is still an error', async () => {
        const client = freshRotur();
        global.fetch = jest.fn(() => respond(404, {error: 'Post not found', code: 'post_not_found'}));
        await expect(client.thread('p1')).rejects.toMatchObject({status: 404, code: 'post_not_found'});
    });

    test('threads come back with ancestors and a page of replies', async () => {
        const client = freshRotur();
        global.fetch = jest.fn(() => respond(200, {
            ancestors: [{id: 'root'}], post: {id: 'p1'}, replies: {items: [{id: 'r1'}], next_cursor: ''}, sort: 'relevant'
        }));
        await expect(client.thread('p1')).resolves.toEqual({
            ancestors: [{id: 'root'}], post: {id: 'p1'}, replies: {items: [{id: 'r1'}], next_cursor: null}, sort: 'relevant'
        });
        expect(global.fetch.mock.calls[0][0]).toBe('https://api.rotur.dev/v2/posts/p1/thread?sort=relevant&limit=20');
    });

    test('pouncing sends PUT and taking it back sends DELETE, keeping error codes', async () => {
        const client = freshRotur();
        global.fetch = jest.fn(() => respond(200, {pounced: true, pounce_count: 4, pounces_left: 2}));
        await expect(client.pounce('p1')).resolves.toEqual({pounced: true, pounce_count: 4, pounces_left: 2});
        expect(global.fetch.mock.calls[0][0]).toBe('https://api.rotur.dev/v2/posts/p1/pounce');
        expect(global.fetch.mock.calls[0][1].method).toBe('PUT');

        global.fetch = jest.fn(() => respond(403, {error: 'None left', code: 'no_pounces_left', resets_at: 99}));
        await expect(client.unpounce('p1')).rejects.toMatchObject({
            code: 'no_pounces_left', data: {resets_at: 99}
        });
        expect(global.fetch.mock.calls[0][1].method).toBe('DELETE');
    });

    test('lists retry without the token when it has expired', async () => {
        const client = freshRotur();
        global.fetch = jest.fn()
            .mockImplementationOnce(() => respond(401, {error: 'expired', code: 'auth_invalid'}))
            .mockImplementationOnce(() => respond(200, [{id: 'a'}]));
        await expect(client.topPosts(10, 24)).resolves.toEqual([{id: 'a'}]);
        expect(global.fetch.mock.calls[0][1].headers).toEqual({Authorization: 'Bearer token'});
        expect(global.fetch.mock.calls[1]).toEqual(['https://api.rotur.dev/v2/posts/top?limit=10&time_period=24']);
    });

    test('impressions stop being sent once the API refuses them', async () => {
        const client = freshRotur();
        global.fetch = jest.fn(() => respond(403, {error: 'no', code: 'first_party_only'}));
        await expect(client.reportImpressions([{token: 't', visible_ms: 1200}])).rejects.toMatchObject({status: 403});
        await expect(client.reportImpressions([{token: 't2', visible_ms: 1200}])).resolves.toBeNull();
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test('ratings, reposts and For You choices use their v2 routes', async () => {
        const client = freshRotur();
        global.fetch = jest.fn(() => respond(200, {}));
        await client.dislikePost('p1');
        await client.undislikePost('p1');
        await client.repost('p1');
        await client.unrepost('p1');
        await client.setNotInterested('p1', true);
        await client.setShowFewer('al ice', false);
        expect(global.fetch.mock.calls.map(([url, init]) => [init.method, url.replace('https://api.rotur.dev', '')]))
            .toEqual([
                ['PUT', '/v2/posts/p1/dislike'],
                ['DELETE', '/v2/posts/p1/dislike'],
                ['POST', '/v2/posts/p1/repost'],
                ['DELETE', '/v2/posts/p1/repost'],
                ['PUT', '/v2/me/claw/not-interested/p1'],
                ['DELETE', '/v2/me/claw/show-fewer/al%20ice']
            ]);
    });

    test('quotes and replies send what they answer', async () => {
        const client = freshRotur();
        global.fetch = jest.fn(() => respond(200, {id: 'n'}));
        await client.createPost('look', {profileOnly: false, quoteOf: 'p1'});
        await client.replyToPost('p1', 'hi', {attachment: 'a'});
        expect(global.fetch.mock.calls[0][0]).toBe('https://api.rotur.dev/v2/posts');
        expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({content: 'look', os: 'MistWarp', quote_of: 'p1'});
        expect(global.fetch.mock.calls[1][0]).toBe('https://api.rotur.dev/v2/posts/p1/replies');
        expect(JSON.parse(global.fetch.mock.calls[1][1].body)).toEqual({content: 'hi', os: 'MistWarp', attachment: 'a'});
    });

    test('feeds come back as pages, and user posts keep their pinned ones', async () => {
        const client = freshRotur();
        global.fetch = jest.fn(() => respond(200, {items: [{id: 'a'}, null], pinned: [{id: 'p'}], next_cursor: 'c'}));
        await expect(client.userPosts('mist')).resolves.toMatchObject({
            items: [{id: 'a'}], pinned: [{id: 'p'}], next_cursor: 'c'
        });
        await client.followingPosts({cursor: 'c'});
        expect(global.fetch.mock.calls.map(call => call[0])).toEqual([
            'https://api.rotur.dev/v2/users/mist/posts?shape=v2&limit=20',
            'https://api.rotur.dev/v2/feed/following?shape=v2&limit=20&cursor=c'
        ]);
    });
});

test('profile comments use the current Rotur token without another login', async () => {
    global.fetch = jest.fn(async () => ({ok: true, json: async () => ({})}));
    ensureScopes.mockClear();
    await rotur.postProfileComment('kit', 'alice', 'Hi', 'owner:thread');
    expect(global.fetch).toHaveBeenCalledWith('https://api.rotur.dev/v2/users/alice/comments', {
        method: 'POST',
        headers: {'Authorization': 'Bearer token', 'Content-Type': 'application/json'},
        body: JSON.stringify({text: 'Hi', parent: 'owner:thread'})
    });
    expect(ensureScopes).not.toHaveBeenCalled();
});

test('a switch in another tab cannot publish a draft or report under the new account', async () => {
    global.fetch = jest.fn();
    readSession.mockReturnValueOnce({accessToken: 'new-token', username: 'sam'});
    await expect(rotur.postProfileComment('kit', 'alice', 'draft')).rejects.toThrow(/account changed/);
    ensureScopes.mockImplementationOnce(async () => {
        readSession.mockReturnValueOnce({accessToken: 'token', username: 'sam'});
        return true;
    });
    await expect(rotur.reportProfileComment('kit', 'id', 'spam')).rejects.toThrow(/account changed/);
    expect(global.fetch).not.toHaveBeenCalled();
});
