import {
    ChatConnection,
    activeTyping,
    applyFrame,
    canDeleteMessage,
    canEditMessage,
    canInChannel,
    directPeer,
    initialState,
    isGroupChannel,
    mergeMessages,
    onlineUsers,
    validatorKeyMatches
} from '../../src/lib/originchats/connection.js';
import {DMS_SIGNING_URLS} from '../../src/lib/originchats/links.js';

class FakeSocket {
    constructor (url) {
        this.url = url;
        this.readyState = 1;
        this.sent = [];
        FakeSocket.last = this;
    }

    send (data) {
        this.sent.push(JSON.parse(data));
    }

    close () {
        this.readyState = 3;
        if (this.onclose) this.onclose();
    }

    receive (frame) {
        this.onmessage({data: JSON.stringify(frame)});
    }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const offSigner = {status: () => Promise.resolve('off'), sign: jest.fn(), request: jest.fn()};

const readyChat = (options = {}) => {
    const chat = new ChatConnection({
        WebSocketImpl: FakeSocket,
        getValidator: () => Promise.resolve('v'),
        signer: offSigner,
        ...options
    });
    chat.connect();
    const socket = FakeSocket.last;
    socket.receive({cmd: 'handshake', val: {validator_key: `originChats-${chat.signingUrls[0]}-key`}});
    return {chat, socket};
};

const response = status => Promise.resolve({status, ok: status >= 200 && status < 300});

const message = (id, timestamp, user = 'ann', content = id) => ({id, timestamp, user, content, type: 'message'});

describe('originchats reducer', () => {
    test('validator keys must name the expected server', () => {
        expect(validatorKeyMatches('originChats-https://chats.mistwarp.org-abc')).toBe(true);
        expect(validatorKeyMatches('originChats-https://evil.example-abc')).toBe(false);
        expect(validatorKeyMatches('originChats-https://chats.mistwarp.org-')).toBe(false);
        expect(validatorKeyMatches(null)).toBe(false);
    });

    test('history and live messages merge by id in time order', () => {
        const merged = mergeMessages([message('b', 2), message('a', 1)], [message('c', 3), {...message('b', 2), content: 'edited'}]);
        expect(merged.map(item => item.id)).toEqual(['a', 'b', 'c']);
        expect(merged[1].content).toBe('edited');
    });

    test('messages_get, message_new, edit and delete update the channel', () => {
        let state = applyFrame(initialState(), {cmd: 'messages_get', channel: 'general', val: {messages: [message('a', 1)], at_start: true}});
        expect(state.history.general).toEqual({loaded: true, loading: false, atStart: true});
        state = applyFrame(state, {cmd: 'message_new', channel: 'general', val: message('b', 2)});
        state = applyFrame(state, {cmd: 'message_edit', channel: 'general', val: {...message('a', 1), content: 'hi', edited: true}});
        expect(state.messages.general.map(item => item.content)).toEqual(['hi', 'b']);
        state = applyFrame(state, {cmd: 'message_delete', channel: 'general', val: 'b'});
        expect(state.messages.general.map(item => item.id)).toEqual(['a']);
    });

    test('a history page says whether older messages remain', () => {
        const state = applyFrame(initialState(true), {
            cmd: 'messages_get',
            channel: 'HoAqvHXhuM',
            val: {
                messages: [message('b', 2), message('a', 1)],
                range: {start: 0, end: 50, limit: 50},
                at_start: false,
                at_end: true
            }
        });
        expect(state.messages.HoAqvHXhuM.map(item => item.id)).toEqual(['a', 'b']);
        expect(state.history.HoAqvHXhuM).toEqual({loaded: true, loading: false, atStart: false});
    });

    test('channels_get keeps the stored channel when it still exists', () => {
        const channels = [{name: 'rules', type: 'separator'}, {name: 'general', type: 'text'}, {name: 'help', type: 'text'}];
        expect(applyFrame({...initialState(), active: 'help'}, {cmd: 'channels_get', val: channels}).active).toBe('help');
        expect(applyFrame({...initialState(), active: 'gone'}, {cmd: 'channels_get', val: channels}).active).toBe('general');
    });

    test('presence events track who is online', () => {
        let state = applyFrame(initialState(), {cmd: 'users_get',
            val: [
                {username: 'Ann', status: {status: 'online'}},
                {username: 'bob', status: {status: 'offline'}},
                {username: 'cat', status: {status: 'invisible'}}
            ]});
        expect(onlineUsers(state).map(user => user.username)).toEqual(['Ann']);
        state = applyFrame(state, {cmd: 'user_connect', val: {username: 'bob'}});
        expect(onlineUsers(state).map(user => user.username)).toEqual(['Ann', 'bob']);
        state = applyFrame(state, {cmd: 'user_disconnect', val: {username: 'Ann'}});
        expect(onlineUsers(state).map(user => user.username)).toEqual(['bob']);
        state = applyFrame(state, {cmd: 'status_get', val: {user: {id: '2', username: 'bob'}, status: {status: 'dnd', text: 'busy'}}});
        expect(state.users.bob.status).toEqual({status: 'dnd', text: 'busy'});
    });

    test('users_get merges into known users instead of dropping people learned from user_join', () => {
        let state = applyFrame(initialState(), {cmd: 'user_join',
            val: {
                username: 'USR:discord_42', nickname: 'Pixel', cracked: true, status: {status: 'offline'}
            }});
        state = applyFrame(state, {cmd: 'users_get', val: [{username: 'Ann', status: {status: 'online'}}]});
        expect(state.users['usr:discord_42'].nickname).toBe('Pixel');
        expect(onlineUsers(state).map(user => user.username)).toEqual(['Ann']);
    });

    test('users_get marks people who left while disconnected as offline', () => {
        const ann = {username: 'Ann', nickname: 'Annie', status: {status: 'online'}};
        const bob = {username: 'bob', status: {status: 'online'}};
        let state = applyFrame(initialState(), {cmd: 'users_get', val: [ann, bob]});
        state = applyFrame(state, {cmd: 'users_get', val: [bob]});
        expect(onlineUsers(state).map(user => user.username)).toEqual(['bob']);
        expect(state.users.ann.nickname).toBe('Annie');
    });

    test('user_join records a member without marking them online, user_connect does', () => {
        let state = applyFrame(initialState(), {cmd: 'users_get', val: [{username: 'Ann', status: {status: 'online'}}]});
        state = applyFrame(state, {cmd: 'user_join', val: {username: 'bob', status: {status: 'offline'}}});
        expect(onlineUsers(state).map(user => user.username)).toEqual(['Ann']);
        state = applyFrame(state, {cmd: 'user_connect', val: {username: 'bob', nickname: 'Bobby'}});
        expect(onlineUsers(state).map(user => user.username)).toEqual(['Ann', 'bob']);
        expect(state.users.bob.nickname).toBe('Bobby');
        state = applyFrame(state, {cmd: 'user_clients', val: {user: {id: '2', username: 'bob'}, clients: ['web'], devices: ['computer']}});
        expect(state.users.bob.clients).toEqual(['web']);
        state = applyFrame(state, {cmd: 'user_leave', val: {id: '2', username: 'bob'}});
        expect(state.users.bob).toBeUndefined();
        expect(onlineUsers(state).map(user => user.username)).toEqual(['Ann']);
    });

    test('profile events change only the fields they carry', () => {
        const user = {id: '1', username: 'Ann'};
        let state = applyFrame(initialState(), {cmd: 'users_get', val: [{...user, nickname: 'Annie', roles: ['user']}]});
        state = applyFrame(state, {cmd: 'user_update', val: {user, roles: ['user', 'admin'], color: '#f00'}});
        expect(state.users.ann).toMatchObject({nickname: 'Annie', roles: ['user', 'admin'], color: '#f00'});
        state = applyFrame(state, {cmd: 'nickname_update', val: {user, nickname: 'Anna'}});
        expect(state.users.ann).toMatchObject({nickname: 'Anna', roles: ['user', 'admin']});
        state = applyFrame(state, {cmd: 'nickname_remove', val: user});
        expect(state.users.ann.nickname).toBe(null);
        expect(applyFrame(state, {cmd: 'user_update', val: {user: {username: 'stranger'}, nickname: 'x'}})).toBe(state);
    });

    test('roles, emoji and referenced messages are read from val', () => {
        let state = applyFrame(initialState(), {cmd: 'roles_get', val: {roles: {admin: {id: 'r1'}}, payee: ''}});
        state = applyFrame(state, {cmd: 'assets_get', val: {type: 'emoji', emojis: {7: {name: 'wave', fileName: 'wave.png'}}}});
        state = applyFrame(state, {cmd: 'assets_get', val: {type: 'sticker', stickers: {8: {name: 'nope'}}}});
        state = applyFrame(state, {cmd: 'message_get', channel: 'general', val: message('old', 1)});
        expect(state.roles).toEqual({admin: {id: 'r1'}});
        expect(Object.keys(state.emojis)).toEqual(['7']);
        expect(state.emojis[7]).toMatchObject({name: 'wave', fileName: 'wave.png'});
        expect(state.referenced.general.old.content).toBe('old');
    });

    test('rate limits and errors reach the composer', () => {
        let state = applyFrame(initialState(), {cmd: 'rate_limit', src: 'message_new', val: {reason: 'Slow', length: 4200, cooldown: 10}});
        expect(state.notice).toEqual({kind: 'rate_limit', length: 4200, cooldown: 10});
        state = applyFrame(state, {cmd: 'error', src: 'message_new', val: 'Nope'});
        expect(state.notice).toEqual({kind: 'error', text: 'Nope'});
        state = {...state, history: {general: {loading: true}}};
        state = applyFrame(state, {cmd: 'rate_limit', src: 'messages_get', channel: 'general', val: {length: 1000}});
        expect(state.history.general.loading).toBe(false);
    });

    test('typing ignores the current user and clears when they send', () => {
        let state = applyFrame(initialState(), {cmd: 'ready', val: {user: {username: 'me'}}});
        state = applyFrame(state, {cmd: 'typing', channel: 'general', val: {user: {username: 'me'}, duration: 6000}});
        state = applyFrame(state, {cmd: 'typing', channel: 'general', val: {user: {username: 'ann'}, duration: 6000}});
        expect(activeTyping(state, 'general').map(entry => entry.name)).toEqual(['ann']);
        state = applyFrame(state, {cmd: 'message_new', channel: 'general', val: message('a', 1, 'ann')});
        expect(activeTyping(state, 'general')).toEqual([]);
    });
});

describe('ChatConnection', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('authenticates with a validator for the handshake key and loads the channel', async () => {
        const getValidator = jest.fn(() => Promise.resolve('validator-1'));
        const chat = new ChatConnection({WebSocketImpl: FakeSocket, getValidator, signer: offSigner});
        chat.connect();
        const socket = FakeSocket.last;
        socket.receive({cmd: 'handshake', val: {validator_key: 'originChats-https://chats.mistwarp.org-key', limits: {post_content: 2000}}});
        await flush();
        expect(getValidator).toHaveBeenCalledWith('originChats-https://chats.mistwarp.org-key');
        expect(socket.sent[0]).toEqual({cmd: 'auth', validator: 'validator-1', client: 'mistwarp'});

        socket.receive({cmd: 'auth_success', val: true});
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        expect(chat.getState().status).toBe('ready');
        expect(socket.sent.map(frame => frame.cmd)).toEqual(['auth', 'capabilities', 'channels_get', 'users_get']);
        expect(socket.sent[1].val).toEqual(['server_side_embeds', 'message_signatures_v1']);

        socket.receive({cmd: 'channels_get', val: [{name: 'general', type: 'text'}]});
        expect(socket.sent[4]).toEqual({cmd: 'messages_get', channel: 'general', start: 0, limit: 50});
        chat.disconnect();
    });

    test('refuses to authenticate against a mismatched server key', async () => {
        const getValidator = jest.fn();
        const chat = new ChatConnection({WebSocketImpl: FakeSocket, getValidator});
        chat.connect();
        FakeSocket.last.receive({cmd: 'handshake', val: {validator_key: 'originChats-https://other.example-key'}});
        await flush();
        expect(getValidator).not.toHaveBeenCalled();
        expect(chat.getState().status).toBe('error');
    });

    test('counts unread messages from other people only while the pane is hidden', () => {
        const chat = new ChatConnection({WebSocketImpl: FakeSocket, getValidator: () => Promise.resolve('v')});
        chat.connect();
        const socket = FakeSocket.last;
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        socket.receive({cmd: 'message_new', channel: 'general', val: message('a', 1, 'ann')});
        socket.receive({cmd: 'message_new', channel: 'general', val: message('b', 2, 'me')});
        expect(chat.getState().unread).toBe(1);
        chat.setViewing(true);
        expect(chat.getState().unread).toBe(0);
        socket.receive({cmd: 'message_new', channel: 'general', val: message('c', 3, 'ann')});
        expect(chat.getState().unread).toBe(0);
        chat.disconnect();
    });

    test('ignores frames from a socket that was replaced', () => {
        const chat = new ChatConnection({WebSocketImpl: FakeSocket, getValidator: () => Promise.resolve('v')});
        chat.connect();
        const old = FakeSocket.last;
        chat.reconnect();
        old.onmessage({data: JSON.stringify({cmd: 'ready', val: {user: {username: 'ghost'}}})});
        expect(chat.getState().me).toBe(null);
        chat.disconnect();
    });

    test('checks membership over HTTP before connecting and never opens a socket for guests', async () => {
        const fetchImpl = jest.fn(() => response(404));
        const chat = new ChatConnection({WebSocketImpl: FakeSocket, fetchImpl, checksMembership: true});
        FakeSocket.last = null;
        expect(await chat.checkMembership('New User')).toBe('guest');
        expect(fetchImpl).toHaveBeenCalledWith('https://chats.mistwarp.org/user/New%20User');
        expect(chat.getState()).toMatchObject({membership: 'guest', status: 'idle'});
        expect(FakeSocket.last).toBe(null);

        fetchImpl.mockImplementation(() => response(200));
        expect(await chat.checkMembership('mist')).toBe('member');
    });

    test('a failed membership check shows an error instead of connecting', async () => {
        const chat = new ChatConnection({fetchImpl: () => response(502), checksMembership: true});
        expect(await chat.checkMembership('mist')).toBe(null);
        expect(chat.getState()).toMatchObject({membership: 'unknown', status: 'error'});
    });

    test('joining with an invite sends the code in auth and access errors stop reconnecting', async () => {
        const chat = new ChatConnection({WebSocketImpl: FakeSocket, getValidator: () => Promise.resolve('v'), signer: offSigner});
        chat.join({invite: 'abc123def456'});
        const socket = FakeSocket.last;
        socket.receive({cmd: 'handshake', val: {validator_key: 'originChats-https://chats.mistwarp.org-key'}});
        await flush();
        expect(socket.sent[0]).toMatchObject({cmd: 'auth', invite_code: 'ABC123DEF456'});

        socket.receive({cmd: 'auth_error', val: {message: 'Invite expired', reason: 'invite_expired', mode: 'invite'}});
        expect(chat.getState()).toMatchObject({status: 'denied', denied: {reason: 'invite_expired', text: 'Invite expired', mode: 'invite'}});
        expect(socket.readyState).toBe(3);
        expect(FakeSocket.last).toBe(socket);
    });

    test('every sent message gets its own random listener and carries attachments', async () => {
        const {chat, socket} = readyChat();
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        const attachment = {id: 'file-1', name: 'a.png', mime_type: 'image/png', size: 3, url: 'https://x/a.png'};
        chat.sendMessage('general', 'one');
        chat.sendMessage('general', '', {attachments: [attachment], replyTo: 'm1'});
        await flush();
        const sent = socket.sent.filter(frame => frame.cmd === 'message_new');
        expect(sent).toHaveLength(2);
        expect(sent[0].listener).not.toBe(sent[1].listener);
        expect(sent[0].listener).toMatch(/^mw-.{8,}/);
        expect(sent[1]).toMatchObject({content: '', attachments: [attachment], reply_to: 'm1'});
        expect(chat.sendMessage('general', '   ')).toBe(false);
    });

    test('signs messages in order when signing is on', async () => {
        const sign = jest.fn(({content, timestamp}) => new Promise(resolve => {
            setTimeout(() => resolve({timestamp, author_id: 'u1', key_id: 'rotur_sk_1', signature: `sig-${content}`}),
                content === 'first' ? 5 : 0);
        }));
        const signer = {status: () => Promise.resolve('on'), sign, request: jest.fn()};
        const {chat, socket} = readyChat({signer});
        socket.receive({cmd: 'handshake', val: {validator_key: 'originChats-https://chats.mistwarp.org-key', signing_url: 'https://chats.mistwarp.org', server_time: 1000}});
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        await flush();
        expect(chat.getState().signing).toBe('on');
        chat.sendMessage('general', 'first');
        chat.sendMessage('general', 'second');
        await new Promise(resolve => setTimeout(resolve, 20));
        const sent = socket.sent.filter(frame => frame.cmd === 'message_new');
        expect(sent.map(frame => frame.content)).toEqual(['first', 'second']);
        expect(sent[0]).toMatchObject({author_id: 'u1', key_id: 'rotur_sk_1', signature: 'sig-first'});
        expect(Math.abs(sent[0].timestamp - 1000)).toBeLessThan(5);
        expect(sign.mock.calls[0][0]).toMatchObject({content: 'first', attachments: [], signingUrl: 'https://chats.mistwarp.org'});
    });

    test('signed edits are newer than the signature they replace', async () => {
        const sign = jest.fn(({timestamp}) => Promise.resolve({timestamp, author_id: 'u1', key_id: 'rotur_sk_1', signature: 's'}));
        const {chat, socket} = readyChat({signer: {status: () => Promise.resolve('on'), sign, request: jest.fn()}});
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        await flush();
        const future = (Date.now() / 1000) + 100;
        socket.receive({cmd: 'messages_get', channel: 'general', val: {messages: [{...message('a', 1, 'me'), signed_at: future}]}});
        expect(chat.editMessage('general', 'a', 'fixed')).toBe(true);
        await flush();
        const edit = socket.sent.find(frame => frame.cmd === 'message_edit');
        expect(edit).toMatchObject({id: 'a', content: 'fixed'});
        expect(edit.timestamp).toBeGreaterThan(future);
    });

    test('sends unsigned and stops signing after device key registration is refused', async () => {
        const sign = jest.fn(() => Promise.reject(Object.assign(new Error('Refused'), {signingUnavailable: true})));
        const {chat, socket} = readyChat({signer: {status: () => Promise.resolve('on'), sign, request: jest.fn()}});
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        await flush();
        await chat.sendMessage('general', 'first');
        await flush();
        await chat.sendMessage('general', 'second');
        await flush();
        expect(socket.sent.filter(frame => frame.cmd === 'message_new').map(frame => frame.content))
            .toEqual(['first', 'second']);
        expect(sign).toHaveBeenCalledTimes(1);
        expect(chat.getState().signing).toBe('unsupported');
    });

    test('replies can opt out of pinging the original author', async () => {
        const {chat, socket} = readyChat();
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        chat.sendMessage('general', 'quiet', {replyTo: 'm1', ping: false});
        chat.sendMessage('general', 'loud', {replyTo: 'm1'});
        chat.sendMessage('general', 'plain', {ping: false});
        await flush();
        const sent = socket.sent.filter(frame => frame.cmd === 'message_new');
        expect(sent[0]).toMatchObject({reply_to: 'm1', ping: false});
        expect(sent[1].reply_to).toBe('m1');
        expect(sent[1]).not.toHaveProperty('ping');
        expect(sent[2]).not.toHaveProperty('ping');
    });

    test('edits show at once, settle on the server copy and roll back when refused', async () => {
        const {chat, socket} = readyChat();
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        socket.receive({cmd: 'messages_get',
            channel: 'general',
            val: {
                messages: [
                    {...message('a', 1, 'me', 'old'), signature: 'sig'},
                    message('b', 2, 'me', 'second')
                ]
            }});
        const find = id => chat.getState().messages.general.find(item => item.id === id);
        expect(chat.editMessage('general', 'a', ' old ')).toBe(true);
        await flush();
        expect(socket.sent.some(frame => frame.cmd === 'message_edit')).toBe(false);

        expect(chat.editMessage('general', 'a', 'new')).toBe(true);
        expect(find('a')).toMatchObject({content: 'new', edited: true, pendingEdit: true, signature: null});
        await flush();
        const edit = socket.sent.find(frame => frame.cmd === 'message_edit');
        socket.receive({cmd: 'message_edit',
            channel: 'general',
            listener: edit.listener,
            val: {...message('a', 1, 'me', 'new'), edited: true, edited_at: 5}});
        expect(find('a')).toMatchObject({content: 'new', pendingEdit: false, edited_at: 5});
        expect(chat.pendingEdits.size).toBe(0);

        chat.editMessage('general', 'b', 'nope');
        await flush();
        const refused = socket.sent.filter(frame => frame.cmd === 'message_edit').pop();
        socket.receive({cmd: 'error', src: 'message_edit', val: 'Not allowed', listener: refused.listener});
        expect(find('b').content).toBe('second');
        expect(find('b').edited).toBeUndefined();
        expect(chat.getState().notice).toMatchObject({kind: 'error', text: 'Not allowed'});
        expect(chat.editMessage('general', 'b', '   ')).toBe(false);
    });

    test('pins go through message_edit and leave the message and pending edits alone', async () => {
        const {chat, socket} = readyChat();
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        socket.receive({cmd: 'messages_get', channel: 'general', val: {messages: [message('a', 1, 'me')]}});
        const first = () => chat.getState().messages.general[0];
        chat.editMessage('general', 'a', 'editing');
        await flush();
        chat.pinMessage('general', 'a', true);
        const pin = socket.sent[socket.sent.length - 1];
        expect(pin).toMatchObject({cmd: 'message_edit', channel: 'general', id: 'a', pinned: true});
        expect(pin).not.toHaveProperty('content');
        socket.receive({cmd: 'message_edit', channel: 'general', listener: pin.listener, val: {id: 'a', pinned: true}});
        expect(first()).toMatchObject({pinned: true, content: 'editing', pendingEdit: true});
        expect(chat.pendingEdits.size).toBe(1);
        socket.receive({cmd: 'error', src: 'message_edit', val: 'Cannot pin messages', listener: pin.listener});
        expect(first()).toMatchObject({content: 'editing', pendingEdit: true});
        socket.receive({cmd: 'message_unpin', channel: 'general', val: {id: 'a', pinned: false}});
        expect(first().pinned).toBe(false);
    });

    test('reactions toggle for the current user and follow server frames', () => {
        const {chat, socket} = readyChat();
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        socket.receive({cmd: 'messages_get', channel: 'general', val: {messages: [message('a', 1, 'ann')]}});
        chat.patch({active: 'general'});
        chat.toggleReaction('general', 'a', '👍');
        expect(socket.sent.pop()).toEqual({cmd: 'reaction_new', channel: 'general', id: 'a', emoji: '👍'});
        expect(chat.getState().messages.general[0].reactions).toEqual({'👍': ['me']});
        const reaction = {id: 'a', emoji: '👍', user: {id: '1', username: 'ann'}, total: 2};
        socket.receive({cmd: 'reaction_new', channel: 'general', val: reaction});
        expect(chat.getState().messages.general[0].reactions['👍']).toEqual(['me', 'ann']);
        chat.toggleReaction('general', 'a', '👍');
        expect(socket.sent.pop().cmd).toBe('reaction_delete');
        expect(chat.getState().messages.general[0].reactions['👍']).toEqual(['ann']);
        socket.receive({cmd: 'reaction_delete', channel: 'general', val: {...reaction, total: 0, reactions: {}}});
        expect(chat.getState().messages.general[0].reactions).toEqual({});
    });

    test('direct messages list chat channels, open a DM and report a refused one', () => {
        const {chat, socket} = readyChat({direct: true, signingUrls: DMS_SIGNING_URLS});
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        const channels = [
            {name: 'cmds', type: 'chat'},
            {name: 'sep', type: 'separator'},
            {name: '400', type: 'chat', display_name: 'ann', description: 'Direct message with ann', last_message: 5}
        ];
        socket.receive({cmd: 'channels_get', val: channels});
        expect(chat.getState().active).toBe(null);
        expect(directPeer(chat.getState().channels[2])).toBe('ann');

        chat.openDirect('ann');
        expect(chat.getState().active).toBe('400');

        chat.selectChannel(null);
        chat.openDirect('@bob');
        expect(socket.sent.pop()).toMatchObject({cmd: 'channel_new', user: 'bob'});
        socket.receive({cmd: 'error', src: 'channel_new', val: 'Unknown or invalid member: bob'});
        expect(chat.getState().notice).toEqual({kind: 'error', text: 'Unknown or invalid member: bob'});
        const opened = {name: '401', type: 'chat', display_name: 'bob', description: 'Direct message with bob'};
        socket.receive({cmd: 'channels_get', val: [...channels, opened]});
        expect(chat.getState().active).toBe(null);
        socket.receive({cmd: 'channels_get', val: channels});
        chat.openDirect('bob');
        socket.receive({cmd: 'channel_new', val: opened});
        expect(chat.getState().active).toBe('401');
    });

    test('group conversations can be created, edited, left and deleted', () => {
        const {chat, socket} = readyChat({direct: true, signingUrls: DMS_SIGNING_URLS});
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        const group = {name: '500', type: 'chat', display_name: 'crew', description: 'Group chat', owner: 'me', members: ['me', 'ann']};
        socket.receive({cmd: 'channels_get', val: [group]});
        expect(isGroupChannel(chat.getState().channels[0])).toBe(true);
        expect(directPeer(group)).toBe(null);

        expect(chat.createGroup('  team ', ['@ann', 'bob', 'ann', ''])).toBe(true);
        expect(socket.sent.pop()).toEqual({cmd: 'channel_new', type: 'group', name: 'team', members: ['ann', 'bob']});
        socket.receive({cmd: 'channel_new', val: {...group, name: '501', display_name: 'team'}});
        expect(chat.getState().active).toBe('501');

        chat.addGroupMember('500', '@bob');
        expect(socket.sent.pop()).toEqual({cmd: 'channel_edit', channel: '500', updates: {members: ['ann', 'bob']}});
        expect(chat.addGroupMember('500', 'ann')).toBe(false);
        chat.renameGroup('500', 'renamed');
        expect(socket.sent.pop()).toEqual({cmd: 'channel_edit', channel: '500', updates: {name: 'renamed'}});
        socket.receive({cmd: 'channel_edit', val: {...group, display_name: 'renamed'}});
        expect(chat.getState().channels.find(item => item.name === '500').display_name).toBe('renamed');
        chat.removeGroupMember('500', 'ann');
        expect(socket.sent.pop()).toEqual({cmd: 'channel_kick', channel: '500', user: 'ann'});

        chat.leaveConversation('501');
        expect(socket.sent.pop()).toEqual({cmd: 'user_leave', channel: '501'});
        socket.receive({cmd: 'user_leave', channel: '501', val: {left: true}});
        expect(chat.getState().active).toBe(null);
        expect(chat.getState().channels.map(item => item.name)).toEqual(['500']);
        chat.deleteGroup('500');
        socket.receive({cmd: 'channel_delete', val: {name: '500', deleted: true}});
        expect(chat.getState().channels).toEqual([]);
    });

    test('unread counts are tracked per channel', () => {
        const {chat, socket} = readyChat();
        socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
        socket.receive({cmd: 'channels_get', val: [{name: 'general', type: 'text'}, {name: 'help', type: 'text'}]});
        chat.setViewing(true);
        socket.receive({cmd: 'message_new', channel: 'help', val: message('h', 1, 'ann')});
        socket.receive({cmd: 'message_new', channel: 'general', val: message('g', 2, 'ann')});
        expect(chat.getState().channelUnread).toEqual({help: 1});
        chat.selectChannel('help');
        expect(chat.getState().channelUnread).toEqual({});
    });

    test('uploads go to the OriginChats url of the connected server', () => {
        const {chat, socket} = readyChat({socketUrl: 'wss://dms.originchats.com/', serverUrl: 'https://elsewhere.example'});
        expect(chat.uploadUrl()).toBe('https://dms.originchats.com/attachments/upload');
        socket.receive({cmd: 'handshake',
            val: {
                validator_key: `originChats-${chat.signingUrls[0]}-key`,
                server: {name: 'DMs', url: 'wss://dms.mistium.com'}
            }});
        expect(chat.uploadUrl()).toBe('https://dms.mistium.com/attachments/upload');
    });

    test('uploads name the channel so bridged servers can place the file', async () => {
        const sent = [];
        const RealXHR = global.XMLHttpRequest;
        global.XMLHttpRequest = class {
            constructor () {
                this.upload = {};
            }
            open (method, url) {
                this.url = url;
            }
            send (form) {
                sent.push({url: this.url, channel: form.get('channel'), key: form.get('validator_key')});
                this.status = 200;
                this.responseText = JSON.stringify({attachment: {id: 'a1'}});
                this.onload();
            }
        };
        try {
            const {chat, socket} = readyChat();
            socket.receive({cmd: 'ready', val: {user: {username: 'me'}}});
            chat.patch({status: 'ready'});
            const attachment = await chat.upload(new File(['x'], 'a.txt', {type: 'text/plain'}), {channel: 'start-here'});
            expect(attachment).toEqual({id: 'a1'});
            expect(sent[0]).toMatchObject({channel: 'start-here', url: 'https://chats.mistwarp.org/attachments/upload'});
        } finally {
            global.XMLHttpRequest = RealXHR;
        }
    });

    test('upload limits from the handshake are checked before sending', () => {
        const chat = new ChatConnection();
        chat.patch({attachments: {enabled: true, max_size: 10, allowed_types: ['image/*']}});
        expect(chat.uploadProblem({size: 20, type: 'image/png'})).toEqual({code: 'too_large', max: 10});
        expect(chat.uploadProblem({size: 5, type: 'application/zip'})).toEqual({code: 'type'});
        expect(chat.uploadProblem({size: 5, type: 'image/svg+xml'})).toBe(null);
    });
});

describe('originchats channel permissions', () => {
    const state = (roles, permissions) => ({
        ...initialState(),
        me: {username: 'Me'},
        users: {me: {username: 'Me', roles}},
        channels: [{name: 'general', ...(permissions ? {permissions} : {})}]
    });

    test('missing rules fall back to the server defaults', () => {
        expect(canInChannel(state(['user']), 'general', 'edit_own')).toBe(true);
        expect(canInChannel(state(['user']), 'general', 'delete')).toBe(false);
        expect(canInChannel(state(['user']), 'general', 'pin')).toBe(false);
        expect(canInChannel(state(['user', 'moderator']), 'general', 'pin')).toBe(true);
        expect(canInChannel(state(['owner']), 'general', 'delete')).toBe(true);
        expect(canInChannel({...state(['user']), me: null}, 'general', 'send')).toBe(false);
    });

    test('channel rules allow roles and names and denials win', () => {
        const rules = {send: ['user', '!muted'], edit_own: ['!me'], delete: ['admin', 'me']};
        expect(canInChannel(state(['user'], rules), 'general', 'send')).toBe(true);
        expect(canInChannel(state(['user', 'muted'], rules), 'general', 'send')).toBe(false);
        expect(canInChannel(state(['user'], rules), 'general', 'edit_own')).toBe(false);
        expect(canInChannel(state(['user'], rules), 'general', 'delete')).toBe(true);
    });

    test('edit and delete follow ownership', () => {
        const mine = message('a', 1, 'me');
        const theirs = message('b', 1, 'ann');
        expect(canEditMessage(state(['user']), 'general', mine)).toBe(true);
        expect(canEditMessage(state(['user']), 'general', theirs)).toBe(false);
        expect(canEditMessage(state(['user']), 'general', {...mine, webhook: {name: 'bot'}})).toBe(false);
        expect(canDeleteMessage(state(['user']), 'general', mine)).toBe(true);
        expect(canDeleteMessage(state(['user']), 'general', theirs)).toBe(false);
        expect(canDeleteMessage(state(['user', 'admin']), 'general', theirs)).toBe(true);
    });
});

describe('originchats typing names', () => {
    test('bridged users without a known name are not shown by their raw id', () => {
        let state = applyFrame(initialState(), {cmd: 'typing', channel: 'general', val: {user: {username: 'USR:discord_1430198173090975960'}}});
        expect(activeTyping(state, 'general')).toEqual([
            {user: 'USR:discord_1430198173090975960', name: null, provider: 'discord'}
        ]);
        state = applyFrame(state, {cmd: 'users_get', val: [{username: 'USR:discord_1430198173090975960', nickname: 'Pixel'}]});
        expect(activeTyping(state, 'general')[0].name).toBe('Pixel');
    });

    test('dm signing urls are accepted for the dm server only', () => {
        expect(validatorKeyMatches('originChats-wss://dms.mistium.com-abc', DMS_SIGNING_URLS)).toBe(true);
        expect(validatorKeyMatches('originChats-wss://dms.mistium.com-abc')).toBe(false);
    });
});
