const CHAT_INVITE = /^(?:[\w-]{4,64}|[a-z0-9.-]{1,253}(?::\d{1,5})?(?:\/invite\/[\w-]{4,64})?)?$/i;

const isChatInvite = value => typeof value === 'string' && CHAT_INVITE.test(value);

const readChatInvite = search => {
    const params = new URLSearchParams(search);
    const server = params.get('chat-server') || '';
    const code = params.get('chat-invite') || '';
    const invite = server && code ? `${server}/invite/${code}` : server || code;
    return isChatInvite(invite) ? invite : '';
};

export {isChatInvite, readChatInvite};
