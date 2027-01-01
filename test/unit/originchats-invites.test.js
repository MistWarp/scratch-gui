import {isChatInvite, readChatInvite} from '../../src/lib/originchats/invites.js';

describe('chat invites in the page address', () => {
    test.each([
        ['', ''],
        ['?project=1', ''],
        ['?chat-invite=ABC123', 'ABC123'],
        ['?chat-server=chats.example.com', 'chats.example.com'],
        ['?chat-server=chats.example.com%3A8443&chat-invite=ABC123', 'chats.example.com:8443/invite/ABC123'],
        ['?chat-server=chats.example.com%2F..%2Fx&chat-invite=ABC123', ''],
        ['?chat-server=javascript%3Aalert(1)', ''],
        ['?chat-invite=%3Cb%3E', '']
    ])('reads %p as %p', (search, invite) => {
        expect(readChatInvite(search)).toBe(invite);
    });

    test.each([null, 7, 'a b', 'chats.example.com/other/ABC123', 'chats.example.com/invite/ABC123/more'])(
        'refuses %p', value => {
            expect(isChatInvite(value)).toBe(false);
        }
    );

    test.each([
        ['/', false],
        ['/?chat-server=chats.example.com&chat-invite=ABC123', true],
        ['/?chat-invite=%3Cb%3E', false]
    ])('%p opens chat: %p', (address, open) => {
        window.history.replaceState({}, '', address);
        jest.isolateModules(() => {
            const {getChatUi} = require('../../src/lib/originchats/chat-ui.js');
            expect(getChatUi().open).toBe(open);
        });
        window.history.replaceState({}, '', '/');
    });
});
