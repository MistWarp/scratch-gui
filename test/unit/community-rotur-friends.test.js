jest.mock('../../src/lib/rotur/identity.js', () => ({getRoturToken: () => 'token'}));
jest.mock('../../src/lib/rotur/client.js', () => {
    const friends = {
        list: jest.fn(() => Promise.resolve({friends: ['Alice']})),
        requests: jest.fn(() => Promise.resolve([{username: 'bob'}])),
        outgoing: jest.fn(() => Promise.resolve(['carol'])),
        request: jest.fn(() => Promise.resolve({})),
        accept: jest.fn(() => Promise.resolve({})),
        reject: jest.fn(() => Promise.resolve({})),
        cancel: jest.fn(() => Promise.resolve({})),
        remove: jest.fn(() => Promise.resolve({}))
    };
    return {
        ensureScopes: jest.fn(() => Promise.resolve(true)),
        isLoggedIn: () => true,
        loadRotur: () => Promise.resolve({loggedIn: true, friends}),
        friends
    };
});

import {ensureScopes, friends} from '../../src/lib/rotur/client.js';
import rotur from '../../src/community/rotur.js';

beforeEach(() => {
    ensureScopes.mockClear();
    Object.values(friends).forEach(fn => fn.mockClear());
});

describe('friend state', () => {
    test('reads friends, incoming and outgoing requests without case mattering', async () => {
        await expect(rotur.friendState('alice')).resolves.toBe('friends');
        await expect(rotur.friendState('BOB')).resolves.toBe('incoming');
        await expect(rotur.friendState('Carol')).resolves.toBe('outgoing');
        await expect(rotur.friendState('dave')).resolves.toBe('none');
        expect(ensureScopes).toHaveBeenCalledWith(['friends:view'], {prompt: false});
    });

    test('stays unknown without the friends permission', async () => {
        ensureScopes.mockResolvedValueOnce(false);
        await expect(rotur.friendState('alice')).resolves.toBeNull();
        expect(friends.list).not.toHaveBeenCalled();
    });
});

describe('friend actions', () => {
    test('ask for the matching permission before calling Rotur', async () => {
        await rotur.requestFriend('dave');
        expect(ensureScopes).toHaveBeenCalledWith(['friends:request'], {prompt: true});
        expect(friends.request).toHaveBeenCalledWith('dave');
        await rotur.acceptFriend('bob');
        expect(friends.accept).toHaveBeenCalledWith('bob');
        await rotur.declineFriend('bob');
        expect(friends.reject).toHaveBeenCalledWith('bob');
        await rotur.cancelFriendRequest('carol');
        expect(friends.cancel).toHaveBeenCalledWith('carol');
        await rotur.removeFriend('alice');
        expect(ensureScopes).toHaveBeenCalledWith(['friends:remove'], {prompt: true});
        expect(friends.remove).toHaveBeenCalledWith('alice');
    });

    test('do nothing when the permission is refused', async () => {
        ensureScopes.mockResolvedValueOnce(false);
        await expect(rotur.requestFriend('dave')).rejects.toThrow();
        expect(friends.request).not.toHaveBeenCalled();
    });
});
