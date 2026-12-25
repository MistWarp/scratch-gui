/* eslint-disable max-len */
const projectReasons = communityText => [
    {
        id: 'gore',
        label: communityText('Gore'),
        text: communityText('This project contains gore or graphic violence, which isn\'t allowed on MistWarp. Remove it before asking for the project to be restored.')
    },
    {
        id: 'sexual',
        label: communityText('Sexual content'),
        text: communityText('This project contains sexual or explicit content, which isn\'t allowed on MistWarp. Remove it before asking for the project to be restored.')
    },
    {
        id: 'hate',
        label: communityText('Hate speech'),
        text: communityText('This project contains hateful content about people for who they are, which isn\'t allowed on MistWarp.')
    },
    {
        id: 'harassment',
        label: communityText('Harassment'),
        text: communityText('This project targets or bullies another person, which isn\'t allowed on MistWarp.')
    },
    {
        id: 'spam',
        label: communityText('Spam'),
        text: communityText('This project is spam or misleads people about what it is.')
    },
    {
        id: 'scam',
        label: communityText('Scam'),
        text: communityText('This project tries to trick people into giving away money, items or account details.')
    },
    {
        id: 'copyright',
        label: communityText('Stolen work'),
        text: communityText('This project uses someone else\'s work without permission or credit. Remove that work or credit its creator before asking for the project to be restored.')
    },
    {
        id: 'private-info',
        label: communityText('Private information'),
        text: communityText('This project shares someone\'s private information. Remove it before asking for the project to be restored.')
    },
    {
        id: 'undisclosed-ai',
        label: communityText('Undisclosed AI'),
        text: communityText('This project uses AI without saying so. Add an AI label before asking for the project to be restored.')
    }
];

const accountReasons = communityText => [
    {
        id: 'gore',
        label: communityText('Gore'),
        text: communityText('You shared gore or graphic violence, which isn\'t allowed on MistWarp.')
    },
    {
        id: 'sexual',
        label: communityText('Sexual content'),
        text: communityText('You shared sexual or explicit content, which isn\'t allowed on MistWarp.')
    },
    {
        id: 'hate',
        label: communityText('Hate speech'),
        text: communityText('You posted hateful content about people for who they are, which isn\'t allowed on MistWarp.')
    },
    {
        id: 'harassment',
        label: communityText('Harassment'),
        text: communityText('You harassed or bullied another person, which isn\'t allowed on MistWarp.')
    },
    {
        id: 'spam',
        label: communityText('Spam'),
        text: communityText('You posted spam or misleading content.')
    },
    {
        id: 'scam',
        label: communityText('Scam'),
        text: communityText('You tried to trick people into giving away money, items or account details.')
    },
    {
        id: 'copyright',
        label: communityText('Stolen work'),
        text: communityText('You shared someone else\'s work without permission or credit.')
    },
    {
        id: 'private-info',
        label: communityText('Private information'),
        text: communityText('You shared someone\'s private information.')
    }
];

const toggleReason = (value, reason) => {
    const start = value.indexOf(reason);
    if (start === -1) return `${value}${!value || /\s$/.test(value) ? '' : ' '}${reason}`;
    const before = value.slice(0, start);
    const after = value.slice(start + reason.length);
    if (before.endsWith(' ')) return before.slice(0, -1) + after;
    return before + (after.startsWith(' ') ? after.slice(1) : after);
};

export {accountReasons, projectReasons, toggleReason};
