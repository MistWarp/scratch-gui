import {defineMessages} from 'react-intl';

/* eslint-disable max-len */
export default defineMessages({
    windowTitle: {
        defaultMessage: 'Live collaboration',
        description: 'Title of the live collaboration window',
        id: 'mw.collaboration.windowTitle'
    },
    startTitle: {
        defaultMessage: 'Edit this project together',
        description: 'Heading of the live collaboration window before a session starts',
        id: 'mw.collaboration.startTitle'
    },
    startDescription: {
        defaultMessage: 'Start a session and share the link. Everyone sees each change as it happens.',
        description: 'Explains what starting a live session does',
        id: 'mw.collaboration.startDescription'
    },
    startSession: {
        defaultMessage: 'Start live session',
        description: 'Button that starts a live collaboration session',
        id: 'mw.collaboration.startSession'
    },
    appearAs: {
        defaultMessage: 'You will appear as {name}',
        description: 'Shows the name other people in the live session will see. {name} is that name.',
        id: 'mw.collaboration.appearAs'
    },
    changeName: {
        defaultMessage: 'Change name',
        description: 'Button that changes the name used in live collaboration',
        id: 'mw.collaboration.changeName'
    },
    joinTitle: {
        defaultMessage: 'Join a session',
        description: 'Heading above the field for joining a live session',
        id: 'mw.collaboration.joinTitle'
    },
    joinHint: {
        defaultMessage: 'Their project opens in place of yours. Yours is backed up on this device first.',
        description: 'Explains what joining a live session does to the open project',
        id: 'mw.collaboration.joinHint'
    },
    codeLabel: {
        defaultMessage: 'Invite link or code',
        description: 'Label of the field where someone pastes a live session invite link or code',
        id: 'mw.collaboration.codeLabel'
    },
    join: {
        defaultMessage: 'Join',
        description: 'Button that joins a live session',
        id: 'mw.collaboration.joinConfirmButton'
    },
    codeNeeded: {
        defaultMessage: 'Paste an invite link or type a code first.',
        description: 'Error shown when joining a live session without a link or code',
        id: 'mw.collaboration.codeNeeded'
    },
    startWithCode: {
        defaultMessage: 'Start a session with the code "{roomId}"',
        description: 'Button offered when nobody hosts the typed code. {roomId} is the code.',
        id: 'mw.collaboration.startWithCode'
    },
    storageNote: {
        defaultMessage: 'MistWarp keeps the project on its server while people are in the session, and removes it 15 minutes after everyone leaves.',
        description: 'Privacy note in the live collaboration window',
        id: 'mw.collaboration.storageNote'
    },
    tryAgain: {
        defaultMessage: 'Try again',
        description: 'Button that retries the last failed attempt to join or host a collaboration room',
        id: 'mw.collaboration.tryAgain'
    },
    invitedTitle: {
        defaultMessage: 'You are invited to a live session',
        description: 'Heading shown after opening an invite link',
        id: 'mw.collaboration.invitedTitle'
    },
    confirmTitle: {
        defaultMessage: 'Join "{roomId}"?',
        description: 'Heading asking to confirm joining a live session. {roomId} is its code.',
        id: 'mw.collaboration.confirmTitle'
    },
    consequenceReplace: {
        defaultMessage: 'The host\'s project opens in place of yours.',
        description: 'What happens when joining a live session: the open project is replaced',
        id: 'mw.collaboration.consequenceReplace'
    },
    consequenceBackup: {
        defaultMessage: 'Your project is backed up on this device first.',
        description: 'What happens when joining a live session: a backup is made',
        id: 'mw.collaboration.consequenceBackup'
    },
    consequenceSaving: {
        defaultMessage: 'It stops saving to MistWarp until you leave.',
        description: 'What happens when joining a live session: your own project is not saved online meanwhile',
        id: 'mw.collaboration.consequenceSaving'
    },
    consequenceProjectSaving: {
        defaultMessage: 'If you can edit, your changes can be saved to this MistWarp project.',
        description: 'What happens when joining a live session of a MistWarp project you are on the team of',
        id: 'mw.collaboration.consequenceProjectSaving'
    },
    consequenceViewer: {
        defaultMessage: 'You follow the presenter\'s view and cannot edit while you watch.',
        description: 'What happens when watching a Classroom presentation',
        id: 'mw.collaboration.consequenceViewer'
    },
    consequenceDrafts: {
        defaultMessage: 'Code changes that are not live yet are kept as drafts, but they are not part of the shared project.',
        description: 'Extra line in the join dialog when Code mode has text that was not applied',
        id: 'mw.collaboration.joinUnappliedCode'
    },
    joinSession: {
        defaultMessage: 'Join session',
        description: 'Main button that joins a live session',
        id: 'mw.collaboration.joinSession'
    },
    notNow: {
        defaultMessage: 'Not now',
        description: 'Button that declines an invitation to a live session',
        id: 'mw.collaboration.notNow'
    },
    cancel: {
        defaultMessage: 'Cancel',
        description: 'Button that cancels a live collaboration step',
        id: 'gui.collaboration.cancel'
    },
    connectingTitle: {
        defaultMessage: 'Joining "{roomId}"…',
        description: 'Shown while joining a live session. {roomId} is its code.',
        id: 'mw.collaboration.connectingTitle'
    },
    startingTitle: {
        defaultMessage: 'Starting your session…',
        description: 'Shown while a live session is being started',
        id: 'mw.collaboration.startingTitle'
    },
    waitingTitle: {
        defaultMessage: 'Waiting for the host',
        description: 'Title for pending approval state',
        id: 'gui.collaboration.waitingApproval'
    },
    waitingDescription: {
        defaultMessage: 'The host has been asked to let you in. You can keep working on your own project until then.',
        description: 'Shown while the host decides on a request to join',
        id: 'mw.collaboration.waitingDescription'
    },
    cancelRequest: {
        defaultMessage: 'Cancel request',
        description: 'Button to cancel join request',
        id: 'gui.collaboration.cancelRequest'
    },
    liveAlone: {
        defaultMessage: 'Your session is live',
        description: 'Heading of the live session window while nobody else is there',
        id: 'mw.collaboration.liveAlone'
    },
    liveWithOthers: {
        defaultMessage: 'Live with {count, plural, one {# other person} other {# other people}}',
        description: 'Heading of the live session window. {count} is how many other people are there.',
        id: 'mw.collaboration.liveWithOthers'
    },
    aloneHint: {
        defaultMessage: 'Share the link to bring people in.',
        description: 'Shown to the host while nobody else is in the live session',
        id: 'mw.collaboration.shareHint'
    },
    editingHint: {
        defaultMessage: 'Everyone\'s changes show up here as they happen.',
        description: 'Shown to people who can edit in a live session',
        id: 'mw.collaboration.editingHint'
    },
    watchingHint: {
        defaultMessage: 'You are watching. You can look around, but only the host and editors can make changes.',
        description: 'Shown to someone who can only watch the live session',
        id: 'mw.collaboration.watchingHint'
    },
    reconnecting: {
        defaultMessage: 'Reconnecting…',
        description: 'Heading of the live session window while the connection is being restored',
        id: 'mw.collaboration.reconnectingTitle'
    },
    reconnectingHint: {
        defaultMessage: 'Keep working. Your changes are sent once you are back.',
        description: 'Shown to an editor while the live session connection is being restored',
        id: 'mw.collaboration.reconnectingHint'
    },
    reconnectingWatchHint: {
        defaultMessage: 'You will see the latest changes once you are back.',
        description: 'Shown to a watcher while the live session connection is being restored',
        id: 'mw.collaboration.reconnectingWatchHint'
    },
    inviteTitle: {
        defaultMessage: 'Invite people',
        description: 'Heading above the live session invite link',
        id: 'mw.collaboration.inviteTitle'
    },
    inviteLinkLabel: {
        defaultMessage: 'Invite link',
        description: 'Accessible label of the read-only field holding the collaboration invite link',
        id: 'mw.collaboration.inviteLinkFieldLabel'
    },
    copyLink: {
        defaultMessage: 'Copy link',
        description: 'Button that copies the live session invite link',
        id: 'mw.collaboration.copyLink'
    },
    copied: {
        defaultMessage: 'Copied',
        description: 'Shown on the copy button right after copying',
        id: 'mw.collaboration.copied'
    },
    copyFailed: {
        defaultMessage: 'The link could not be copied. Select it and copy it yourself.',
        description: 'Error when the live session invite link could not be copied',
        id: 'mw.collaboration.copyFailed'
    },
    linkAccess: {
        defaultMessage: 'Anyone with the link can',
        description: 'Label of the control choosing what the invite link allows. Followed by Edit or Watch.',
        id: 'mw.collaboration.linkAccess'
    },
    accessEdit: {
        defaultMessage: 'Edit',
        description: 'Invite link option letting people edit the project',
        id: 'mw.collaboration.inviteRoleEdit'
    },
    accessWatch: {
        defaultMessage: 'Watch',
        description: 'Invite link option letting people only watch the session',
        id: 'mw.collaboration.inviteRoleWatch'
    },
    codeHint: {
        defaultMessage: 'Or give them the code {roomId}. You approve each person who uses it.',
        description: 'Explains the code of a live session to its host. {roomId} is the code.',
        id: 'mw.collaboration.codeHint'
    },
    teamHint: {
        defaultMessage: 'Your project\'s team can join without the link.',
        description: 'Explains to the host of a project session that collaborators need no invite link',
        id: 'mw.collaboration.teamHint'
    },
    peopleTitle: {
        defaultMessage: 'People here',
        description: 'Users section title',
        id: 'gui.collaboration.connectedUsers'
    },
    peopleTitleCount: {
        defaultMessage: 'People here ({count} / {max})',
        description: 'Users section title showing current count and maximum room capacity',
        id: 'mw.collaboration.peopleTitleCount'
    },
    roomFullNote: {
        defaultMessage: 'This session is full ({count} / {max}). Remove someone before letting another person in.',
        description: 'Shown to the host when pending join requests cannot be approved because the room is full',
        id: 'mw.collaboration.roomFullNote'
    },
    you: {
        defaultMessage: '{name} (you)',
        description: 'Your own name in the list of people in a live session',
        id: 'mw.collaboration.personYou'
    },
    host: {
        defaultMessage: 'Host',
        description: 'Host badge',
        id: 'gui.collaboration.host'
    },
    canEdit: {
        defaultMessage: 'Can edit',
        description: 'What someone in a live session may do',
        id: 'mw.collaboration.canEdit'
    },
    canWatch: {
        defaultMessage: 'Can watch',
        description: 'What someone in a live session may do',
        id: 'mw.collaboration.canWatch'
    },
    lookingAt: {
        defaultMessage: 'Looking at {sprite}',
        description: 'What someone who can only watch a live session has open. {sprite} is a sprite name.',
        id: 'mw.collaboration.lookingAt'
    },
    accessOf: {
        defaultMessage: 'What {name} can do',
        description: 'Accessible label of the menu that changes what someone in a live session may do',
        id: 'mw.collaboration.accessOf'
    },
    removePerson: {
        defaultMessage: 'Remove {name}',
        description: 'Accessible label of the button removing a named collaborator from the room',
        id: 'mw.collaboration.removeUser'
    },
    removeQuestion: {
        defaultMessage: 'Remove {name}? They keep a copy of the project and cannot rejoin for 10 minutes.',
        description: 'Asks the host to confirm removing someone from a live session',
        id: 'mw.collaboration.removeQuestion'
    },
    remove: {
        defaultMessage: 'Remove',
        description: 'Button confirming that the host wants to remove a collaborator from the live session',
        id: 'mw.collaboration.kickConfirmButton'
    },
    keep: {
        defaultMessage: 'Keep',
        description: 'Button that does not remove someone from the live session after all',
        id: 'mw.collaboration.keep'
    },
    requestsTitle: {
        defaultMessage: '{count, plural, one {# person wants to join} other {# people want to join}}',
        description: 'Heading above the requests to join a live session',
        id: 'mw.collaboration.requestsTitle'
    },
    letEdit: {
        defaultMessage: 'Let edit',
        description: 'Button that lets a watching collaborator edit the project',
        id: 'mw.collaboration.letEdit'
    },
    letWatch: {
        defaultMessage: 'Let watch',
        description: 'Button that approves a join request as a watcher',
        id: 'mw.collaboration.letWatch'
    },
    letPersonEdit: {
        defaultMessage: 'Let {name} edit',
        description: 'Accessible label of the button letting a named collaborator edit',
        id: 'mw.collaboration.letUserEdit'
    },
    letPersonWatch: {
        defaultMessage: 'Let {name} watch',
        description: 'Accessible label of the button approving a named join request as a watcher',
        id: 'mw.collaboration.letUserWatch'
    },
    denyPerson: {
        defaultMessage: 'Deny {name}',
        description: 'Accessible label of the button denying a named join request',
        id: 'mw.collaboration.denyUser'
    },
    answerFailed: {
        defaultMessage: 'Could not answer the request. Try again.',
        description: 'Error when letting someone into a live session or turning them away failed',
        id: 'mw.collaboration.answerFailed'
    },
    leave: {
        defaultMessage: 'Leave session',
        description: 'Button that leaves the live session',
        id: 'mw.collaboration.leave'
    },
    leaveTitle: {
        defaultMessage: 'Leave the live session?',
        description: 'Title of the dialog asking how the host wants to leave a collaboration session',
        id: 'mw.collaboration.leaveConfirmTitle'
    },
    leaveDescription: {
        defaultMessage: '{count, plural, one {# other person is} other {# other people are}} still here. Everyone keeps their own copy of the project.',
        description: 'Shown when the host of a live session wants to leave while others are there',
        id: 'mw.collaboration.leaveDescription'
    },
    leaveAlone: {
        defaultMessage: 'Leave, and let them continue',
        description: 'Button with which the host leaves while everyone else keeps working together',
        id: 'mw.collaboration.leaveAlone'
    },
    leaveAloneHint: {
        defaultMessage: 'Another editor becomes the host.',
        description: 'Explains what happens when the host leaves and others continue',
        id: 'mw.collaboration.leaveAloneHint'
    },
    endForEveryone: {
        defaultMessage: 'End for everyone',
        description: 'Button confirming that the collaboration host wants to end the session for everyone',
        id: 'mw.collaboration.endConfirmButton'
    },
    endHint: {
        defaultMessage: 'The session closes and everyone is disconnected.',
        description: 'Explains what happens when the host ends the live session',
        id: 'mw.collaboration.endHint'
    },
    stay: {
        defaultMessage: 'Stay',
        description: 'Button that keeps the host in the live session after all',
        id: 'mw.collaboration.stay'
    },
    projectDescription: {
        defaultMessage: 'Your project\'s team can join from this project. You can invite anyone else with a link.',
        description: 'Explains live sessions of a MistWarp project before one starts',
        id: 'mw.collaboration.projectDescription'
    },
    projectReadOnly: {
        defaultMessage: 'Someone who can edit this project has to start the session.',
        description: 'Shown to people on a project who may not start a live session',
        id: 'mw.collaboration.projectReadOnly'
    },
    projectNeeded: {
        defaultMessage: 'Open one of your class projects to work on it live with others.',
        description: 'Shown to a class account that opened live collaboration without a MistWarp project',
        id: 'mw.collaboration.projectNeeded'
    },
    projectLiveTitle: {
        defaultMessage: '{name} is live now',
        description: 'Heading when someone on the project has an open live session. {name} is their name.',
        id: 'mw.collaboration.projectLiveTitle'
    },
    projectPrivate: {
        defaultMessage: '{name} is working privately on this branch.',
        description: 'Shown when someone on the project has a session that is not open',
        id: 'mw.collaboration.projectPrivate'
    },
    branch: {
        defaultMessage: 'Branch: {branch}',
        description: 'Which branch of the project is open. {branch} is its name.',
        id: 'mw.collaboration.branch'
    },
    othersHere: {
        defaultMessage: '{count, plural, one {{names} has} other {{names} have}} this branch open too.',
        description: 'Shows who else has the same branch open. {names} lists their names.',
        id: 'mw.collaboration.othersHere'
    },
    workSeparately: {
        defaultMessage: 'Work on a separate branch',
        description: 'Button that opens the branches of the project',
        id: 'mw.collaboration.workSeparately'
    },
    projectLoading: {
        defaultMessage: 'Loading project…',
        description: 'Live collaboration status while the project loads',
        id: 'mw.collaboration.projectLoading'
    },
    projectChecking: {
        defaultMessage: 'Checking who is here…',
        description: 'Live collaboration status while looking for a live session of the project',
        id: 'mw.collaboration.projectChecking'
    },
    projectOldCommit: {
        defaultMessage: 'You are looking at an older version. Open a branch to use live collaboration.',
        description: 'Shown instead of live collaboration while an old commit is open',
        id: 'mw.collaboration.projectOldCommit'
    },
    projectJoining: {
        defaultMessage: 'Joining the session…',
        description: 'Shown while joining the live session of a project',
        id: 'mw.collaboration.projectJoining'
    },
    projectLeaving: {
        defaultMessage: 'Leaving the session…',
        description: 'Shown while leaving the live session of a project',
        id: 'mw.collaboration.projectLeaving'
    }
});
/* eslint-enable max-len */
