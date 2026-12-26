import React from 'react';
import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import CollaborationModal from '../../../src/components/collaboration-modal/collaboration-modal.jsx';
import {chooseOption, findSelect} from '../../helpers/select-menu.js';

const serviceState = {roomId: null, pendingRequests: [], handlers: {}};

jest.mock('../../../src/lib/code-mode/text-store.js', () => ({hasUnappliedCode: jest.fn(() => false)}));
jest.mock('../../../src/lib/collaboration/index.js', () => ({
    getInstance: () => ({
        on: (event, handler) => {
            serviceState.handlers[event] = handler;
        },
        off: (event, handler) => {
            if (serviceState.handlers[event] === handler) delete serviceState.handlers[event];
        },
        disconnect: () => {},
        get roomId () {
            return serviceState.roomId;
        },
        getPendingJoinRequests: () => serviceState.pendingRequests
    })
}));

const defaultProps = () => ({
    visible: true,
    currentUsername: 'TestUser',
    currentUserId: 'user-1',
    isConnected: false,
    roomId: null,
    connectedUsers: [],
    connectionError: null,
    onRequestClose: jest.fn(),
    onJoinRoom: jest.fn(() => Promise.resolve()),
    onCreateRoom: jest.fn(() => Promise.resolve()),
    onLeaveRoom: jest.fn(),
    onKickUser: jest.fn(),
    onCancelConnection: jest.fn(),
    onCancelJoinRequest: jest.fn()
});

const mountModal = props => mountWithIntl(<CollaborationModal {...props} />);

const buttonWithText = (wrapper, text) => wrapper.find('ButtonComponent')
    .filterWhere(button => button.text().includes(text))
    .first();

const {hasUnappliedCode} = require('../../../src/lib/code-mode/text-store.js');

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const typeCode = (wrapper, value) => wrapper.find('input#collaborationRoomId').simulate('change', {target: {value}});

const submitCode = async wrapper => {
    wrapper.find('form').simulate('submit');
    await flush();
    wrapper.update();
};

const click = async (wrapper, text) => {
    buttonWithText(wrapper, text).find('button')
        .simulate('click');
    await flush();
    wrapper.update();
};

const failWith = (message, collabCode) => jest.fn(() => {
    const error = new Error(message);
    error.collabCode = collabCode;
    return Promise.reject(error);
});

const cancelledJoin = () => jest.fn(() => {
    const error = new Error('cancelled');
    error.cancelled = true;
    return Promise.reject(error);
});

beforeEach(() => {
    hasUnappliedCode.mockReturnValue(false);
    serviceState.roomId = null;
    serviceState.pendingRequests = [];
    serviceState.handlers = {};
});

describe('before a session', () => {
    test('renders nothing when not visible', () => {
        const wrapper = mountModal({...defaultProps(), visible: false});
        expect(wrapper.text()).toBe('');
        wrapper.unmount();
    });

    test('offers to start a session or join one, under the name others will see', () => {
        const wrapper = mountModal(defaultProps());
        expect(wrapper.text()).toContain('Start live session');
        expect(wrapper.text()).toContain('Join a session');
        expect(wrapper.text()).toContain('TestUser');
        expect(wrapper.find('label[htmlFor="collaborationRoomId"]').exists()).toBe(true);
        wrapper.unmount();
    });

    test('starting makes up a code and lets people with the link edit', async () => {
        const props = defaultProps();
        const wrapper = mountModal(props);
        await click(wrapper, 'Start live session');
        expect(props.onCreateRoom).toHaveBeenCalledWith(
            expect.stringMatching(/^[a-z]+-[a-z]+-\d{3}$/), 'TestUser', 'private', null, {inviteRole: 'edit'});
        wrapper.unmount();
    });

    test('people with the link can be limited to watching before the session starts', async () => {
        const props = defaultProps();
        const wrapper = mountModal(props);
        wrapper.find('button[data-role="watch"]').simulate('click');
        await click(wrapper, 'Start live session');
        expect(props.onCreateRoom.mock.calls[0][4]).toEqual({inviteRole: 'watch'});
        wrapper.unmount();
    });

    test('a session that cannot start says why', async () => {
        const wrapper = mountModal({...defaultProps(), onCreateRoom: failWith('cannot host')});
        await click(wrapper, 'Start live session');
        expect(wrapper.find('[role="alert"]').text()).toBe('cannot host');
        wrapper.unmount();
    });

    test.each([
        ['  spaced  ', 'spaced', {confirmed: true}],
        ['https://mistwarp.org/editor?room=cool-cat-1&invite=key', 'cool-cat-1', {confirmed: true, invite: 'key'}]
    ])('joining accepts a code or a whole invite link: %s', async (typed, roomId, options) => {
        const props = defaultProps();
        const wrapper = mountModal(props);
        typeCode(wrapper, typed);
        await submitCode(wrapper);
        expect(props.onJoinRoom).toHaveBeenCalledWith(roomId, 'TestUser', null, options);
        wrapper.unmount();
    });

    test('joining without a code asks for one next to the field', async () => {
        const props = defaultProps();
        const wrapper = mountModal(props);
        await submitCode(wrapper);
        expect(props.onJoinRoom).not.toHaveBeenCalled();
        expect(wrapper.find('#collaborationJoinError[role="alert"]').text()).toContain('type a code first');
        expect(wrapper.find('input#collaborationRoomId').prop('aria-invalid')).toBe(true);
        typeCode(wrapper, 'x');
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);
        wrapper.unmount();
    });

    test.each([
        ['unsaved changes', {hasUnsavedChanges: true}, false],
        ['code drafts', {}, true]
    ])('someone with %s confirms before their project is replaced', async (_name, extra, drafts) => {
        hasUnappliedCode.mockReturnValue(drafts);
        const props = {...defaultProps(), ...extra};
        const wrapper = mountModal(props);
        typeCode(wrapper, 'room');
        await submitCode(wrapper);
        expect(props.onJoinRoom).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('Join "room"?');
        expect(wrapper.text()).toContain('backed up on this device');
        expect(wrapper.text().includes('kept as drafts')).toBe(drafts);
        await click(wrapper, 'Join session');
        expect(props.onJoinRoom).toHaveBeenCalledWith('room', 'TestUser', null, {confirmed: true});
        wrapper.unmount();
    });

    test('a code nobody hosts can be used to start a session', async () => {
        const props = {...defaultProps(), onJoinRoom: failWith('nope', 'ROOM_NOT_FOUND')};
        const wrapper = mountModal(props);
        typeCode(wrapper, 'test-room');
        await submitCode(wrapper);
        expect(wrapper.find('[role="alert"]').text()).toContain('No session with the code "test-room" is open');
        await click(wrapper, 'Start a session with the code');
        expect(props.onCreateRoom.mock.calls[0][0]).toBe('test-room');
        wrapper.unmount();
    });

    test('a cancelled join goes back without an error', async () => {
        const wrapper = mountModal({...defaultProps(), onJoinRoom: cancelledJoin()});
        typeCode(wrapper, 'room');
        await submitCode(wrapper);
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);
        expect(wrapper.text()).toContain('Join a session');
        wrapper.unmount();
    });

    test('a retryable failure offers Try again, which repeats the attempt and shows a new reason', async () => {
        const onRetry = failWith('raw', 'SERVER_UNREACHABLE');
        const wrapper = mountModal({...defaultProps(), canRetry: true, onRetry, onCreateRoom: failWith('no')});
        await click(wrapper, 'Start live session');
        wrapper.setProps({canRetry: false});
        wrapper.update();
        expect(buttonWithText(wrapper, 'Try again').exists()).toBe(false);
        wrapper.setProps({canRetry: true, connectionError: 'It broke.'});
        wrapper.update();
        wrapper.find('button[data-role="watch"]').simulate('click');
        await click(wrapper, 'Try again');
        expect(onRetry).toHaveBeenCalledWith({inviteRole: 'watch'});
        expect(wrapper.find('[role="alert"]').text()).toContain('Could not reach the collaboration server');
        wrapper.setProps({canRetry: false});
        wrapper.update();
        expect(buttonWithText(wrapper, 'Try again').exists()).toBe(false);
        wrapper.unmount();
    });
});

test('trying to join again asks first when there is unsaved work by then', async () => {
    const props = {...defaultProps(), canRetry: true, onJoinRoom: failWith('raw', 'SERVER_UNREACHABLE')};
    const wrapper = mountModal(props);
    typeCode(wrapper, 'room');
    await submitCode(wrapper);
    await click(wrapper, 'Try again');
    expect(props.onJoinRoom).toHaveBeenCalledTimes(2);
    wrapper.setProps({hasUnsavedChanges: true});
    await click(wrapper, 'Try again');
    expect(props.onJoinRoom).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('Join "room"?');
    wrapper.unmount();
});

describe('invite links', () => {
    const invited = () => ({...defaultProps(), roomId: 'from-url', pendingInvite: 'key'});

    test('are offered first and joined with their key', async () => {
        const props = invited();
        const wrapper = mountModal(props);
        await flush();
        wrapper.update();
        expect(props.onJoinRoom).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('You are invited to a live session');
        await click(wrapper, 'Join session');
        expect(props.onJoinRoom).toHaveBeenCalledWith('from-url', 'TestUser', null, {confirmed: true, invite: 'key'});
        wrapper.unmount();
    });

    test('are offered while a community project is open, but not during its session', () => {
        const project = {editors: [], canHost: true, username: 'me'};
        let wrapper = mountModal({...invited(), projectSession: project});
        expect(wrapper.text()).toContain('You are invited');
        wrapper.unmount();
        wrapper = mountModal({
            ...invited(), projectSessionActive: true, projectSession: {...project, active: true, phase: 'live'}
        });
        expect(wrapper.text()).not.toContain('You are invited');
        wrapper.unmount();
    });

    test('declining keeps the link usable and does not ask again', async () => {
        const props = invited();
        const wrapper = mountModal(props);
        wrapper.update();
        await click(wrapper, 'Not now');
        wrapper.setProps({currentUsername: 'Renamed'});
        wrapper.update();
        expect(wrapper.find('input#collaborationRoomId').prop('value')).toBe('from-url');
        await submitCode(wrapper);
        expect(props.onJoinRoom).toHaveBeenCalledWith('from-url', 'Renamed', null, {confirmed: true, invite: 'key'});
        wrapper.unmount();
    });
});

describe('getting in', () => {
    const joining = () => {
        const props = {...defaultProps(), onJoinRoom: jest.fn(() => new Promise(() => {}))};
        const wrapper = mountModal(props);
        typeCode(wrapper, 'room');
        wrapper.find('form').simulate('submit');
        wrapper.update();
        return {props, wrapper};
    };

    test('only a real approval request shows the waiting step, and joining closes the window', () => {
        const {props, wrapper} = joining();
        expect(wrapper.text()).toContain('Joining "room"');
        serviceState.handlers['join-pending']();
        wrapper.update();
        expect(wrapper.text()).toContain('Waiting for the host');
        serviceState.handlers['join-approved']();
        wrapper.setProps({
            isConnected: true, roomId: 'room', connectedUsers: [{id: 'user-1', username: 'TestUser', role: 'edit'}]
        });
        expect(props.onRequestClose).toHaveBeenCalledTimes(1);
        serviceState.handlers['join-pending']();
        wrapper.update();
        expect(wrapper.text()).toContain('People here');
        wrapper.unmount();
    });

    test('cancelling takes back the request when waiting, and the connection before that', async () => {
        const {props, wrapper} = joining();
        await click(wrapper, 'Cancel');
        expect(props.onCancelConnection).toHaveBeenCalledTimes(1);
        expect(wrapper.text()).toContain('Join a session');
        serviceState.handlers['join-pending']();
        wrapper.update();
        await click(wrapper, 'Cancel request');
        expect(props.onCancelJoinRequest).toHaveBeenCalledTimes(1);
        expect(wrapper.text()).toContain('Join a session');
        wrapper.unmount();
    });

    test('a denial says so', () => {
        const {wrapper} = joining();
        serviceState.handlers['join-denied']('Not today.');
        wrapper.update();
        expect(wrapper.find('[role="alert"]').text()).toBe('Not today.');
        wrapper.unmount();
    });
});

const liveProps = () => ({
    ...defaultProps(),
    isConnected: true,
    roomId: 'abc',
    inviteLink: 'https://example.test/?room=abc&invite=key',
    inviteRole: 'watch',
    myRole: 'edit',
    onChangeInviteRole: jest.fn(),
    onChangeUserRole: jest.fn(),
    onApproveJoinRequest: jest.fn(() => Promise.resolve()),
    onDenyJoinRequest: jest.fn(() => Promise.resolve()),
    connectedUsers: [
        {id: 'user-1', username: 'TestUser', isHost: true, role: 'edit'},
        {id: 'user-2', username: 'Alice', role: 'watch'}
    ]
});

describe('during a session', () => {
    test('shows who is here and what they can do', () => {
        const wrapper = mountModal(liveProps());
        expect(wrapper.text()).toContain('Live with 1 other person');
        expect(wrapper.text()).toContain('TestUser (you)Host');
        expect(findSelect(wrapper, 'What Alice can do').prop('value')).toBe('watch');
        wrapper.unmount();
    });

    test('a host alone is told to share the link and leaves without a question', async () => {
        const props = {...liveProps(), connectedUsers: liveProps().connectedUsers.slice(0, 1)};
        const wrapper = mountModal(props);
        expect(wrapper.text()).toContain('Your session is live');
        expect(wrapper.text()).toContain('Share the link');
        await click(wrapper, 'Leave session');
        expect(props.onLeaveRoom).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test('a guest has no host controls and leaves without a question', async () => {
        const props = {...liveProps(), currentUserId: 'user-2', inviteLink: null, inviteRole: null};
        const wrapper = mountModal(props);
        expect(wrapper.text()).not.toContain('Invite people');
        expect(findSelect(wrapper).exists()).toBe(false);
        expect(wrapper.find('button[aria-label="Remove TestUser"]').exists()).toBe(false);
        await click(wrapper, 'Leave session');
        expect(props.onLeaveRoom).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test('a host with editors chooses between leaving alone and ending it for everyone', async () => {
        const props = liveProps();
        props.connectedUsers[1].role = 'edit';
        const wrapper = mountModal(props);
        await click(wrapper, 'Leave session');
        expect(props.onLeaveRoom).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('1 other person is still here');
        await click(wrapper, 'Stay');
        expect(wrapper.text()).toContain('People here');
        await click(wrapper, 'Leave session');
        wrapper.find('button').filterWhere(button => button.text().includes('End for everyone'))
            .simulate('click');
        expect(props.onLeaveRoom).toHaveBeenLastCalledWith({forEveryone: true});
        wrapper.unmount();
    });

    test('a host with only watchers can only end it', async () => {
        const wrapper = mountModal(liveProps());
        await click(wrapper, 'Leave session');
        expect(wrapper.text()).toContain('End for everyone');
        expect(wrapper.text()).not.toContain('let them continue');
        wrapper.unmount();
    });

    test('requests do not carry over into the next session', () => {
        serviceState.pendingRequests = [{id: 'req-1', username: 'Bob'}];
        const wrapper = mountModal(liveProps());
        serviceState.pendingRequests = [];
        wrapper.setProps({isConnected: false, roomId: null});
        wrapper.setProps({isConnected: true, roomId: 'next'});
        wrapper.update();
        expect(wrapper.text()).not.toContain('wants to join');
        wrapper.unmount();
    });

    test('a dropped connection shows as reconnecting', () => {
        const wrapper = mountModal({...liveProps(), isReconnecting: true});
        expect(wrapper.text()).toContain('Reconnecting…');
        expect(wrapper.text()).not.toContain('Live with');
        wrapper.setProps({isReconnecting: false});
        expect(wrapper.text()).toContain('Live with');
        wrapper.unmount();
    });

    test('the reason a session ended survives in whatever order it arrives', () => {
        const wrapper = mountModal(liveProps());
        wrapper.setProps({isConnected: false});
        wrapper.setProps({roomId: null});
        wrapper.setProps({connectionError: 'Removed.'});
        wrapper.update();
        expect(wrapper.find('[role="alert"]').text()).toBe('Removed.');
        wrapper.setProps({connectionError: null, isConnected: true, roomId: 'abc'});
        wrapper.setProps({connectionError: 'Denied.'});
        wrapper.setProps({isConnected: false, roomId: null});
        wrapper.update();
        expect(wrapper.find('[role="alert"]').text()).toBe('Denied.');
        wrapper.unmount();
    });

    test('removing someone asks first, naming them', async () => {
        const props = liveProps();
        const wrapper = mountModal(props);
        wrapper.find('button[aria-label="Remove Alice"]').simulate('click');
        expect(wrapper.text()).toContain('Remove Alice?');
        await click(wrapper, 'Keep');
        expect(wrapper.text()).not.toContain('Remove Alice?');
        wrapper.find('button[aria-label="Remove Alice"]').simulate('click');
        await click(wrapper, 'Remove');
        expect(props.onKickUser).toHaveBeenCalledWith('user-2');
        wrapper.unmount();
    });

    test('the host changes what a person and the link can do', () => {
        const props = liveProps();
        const wrapper = mountModal(props);
        chooseOption(wrapper, 'edit');
        expect(props.onChangeUserRole).toHaveBeenCalledWith('user-2', 'edit');
        expect(wrapper.find('input[readOnly]').prop('value')).toBe(props.inviteLink);
        expect(wrapper.find('button[data-role="watch"]').prop('aria-checked')).toBe(true);
        wrapper.find('[role="radiogroup"]').simulate('keydown', {key: 'ArrowRight'});
        expect(props.onChangeInviteRole).toHaveBeenLastCalledWith('edit');
        wrapper.setProps({inviteRole: 'edit'});
        wrapper.find('button[data-role="watch"]').simulate('click');
        expect(props.onChangeInviteRole).toHaveBeenLastCalledWith('watch');
        wrapper.unmount();
    });

    test('copying the link confirms on the button', async () => {
        const writeText = jest.fn(() => Promise.resolve());
        Object.defineProperty(navigator, 'clipboard', {value: {writeText}, configurable: true});
        const props = liveProps();
        const wrapper = mountModal(props);
        await click(wrapper, 'Copy link');
        expect(writeText).toHaveBeenCalledWith(props.inviteLink);
        expect(wrapper.text()).toContain('Copied');
        delete navigator.clipboard;
        wrapper.unmount();
    });

    test('a watcher sees a calm notice', () => {
        const wrapper = mountModal({...liveProps(), currentUserId: 'user-2', myRole: 'watch', inviteLink: null});
        expect(wrapper.text()).toContain('You are watching.');
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);
        wrapper.setProps({myRole: 'edit'});
        expect(wrapper.text()).not.toContain('You are watching.');
        wrapper.unmount();
    });

    test('requests can be let in as a watcher or editor, or denied', () => {
        const props = liveProps();
        serviceState.pendingRequests = [{id: 'req-1', username: 'Bob'}];
        const wrapper = mountModal(props);
        wrapper.update();
        expect(wrapper.text()).toContain('1 person wants to join');
        wrapper.find('button[aria-label="Let Bob watch"]').simulate('click');
        expect(props.onApproveJoinRequest).toHaveBeenLastCalledWith('req-1', 'Bob', 'watch');
        wrapper.find('button[aria-label="Let Bob edit"]').simulate('click');
        expect(props.onApproveJoinRequest).toHaveBeenLastCalledWith('req-1', 'Bob', 'edit');
        wrapper.find('button[aria-label="Deny Bob"]').simulate('click');
        expect(props.onDenyJoinRequest).toHaveBeenCalledWith('req-1');
        serviceState.pendingRequests = [];
        serviceState.handlers['join-request-cancelled']({requesterId: 'req-1'});
        wrapper.update();
        expect(wrapper.text()).not.toContain('wants to join');
        wrapper.unmount();
    });
});

describe('sessions of a MistWarp project', () => {
    const project = extra => ({editors: [], username: 'Mist', branch: 'main', phase: '', ...extra});
    const mountProject = (session, extra = {}) =>
        mountModal({...defaultProps(), projectSession: project(session), ...extra});

    test('live sessions use the same screen as rooms, without a code', async () => {
        const onLeave = jest.fn();
        const wrapper = mountProject({active: true, isHost: true, phase: 'live', onLeave}, {
            projectSessionActive: true,
            inviteLink: 'https://example.test/?room=abc&invite=key',
            connectedUsers: [{id: 'user-1', username: 'Mist', isHost: true}, {id: 'user-2', username: 'Alex'}]
        });
        expect(wrapper.text()).toContain('Live with 1 other person');
        expect(wrapper.text()).toContain('team can join without the link');
        expect(wrapper.text()).toContain('Branch: main');
        await click(wrapper, 'Leave session');
        expect(onLeave).not.toHaveBeenCalled();
        wrapper.find('button').filterWhere(button => button.text().includes('let them continue'))
            .simulate('click');
        expect(onLeave).toHaveBeenCalledWith({forEveryone: false});
        wrapper.unmount();
    });

    test('joining explains itself and needs no second confirmation', async () => {
        const onJoin = jest.fn();
        const wrapper = mountProject({session: {id: 'live', host: 'friend', public: true}, canJoin: true, onJoin});
        expect(wrapper.text()).toContain('friend is live now');
        expect(wrapper.text()).toContain('opens in place of yours');
        await click(wrapper, 'Join session');
        expect(onJoin).toHaveBeenCalledWith({confirmed: true});
        wrapper.unmount();
    });

    test('joining closes the window once the project is there', () => {
        const onRequestClose = jest.fn();
        const wrapper = mountProject({active: true, phase: 'joining'}, {onRequestClose, projectSessionActive: true});
        expect(wrapper.text()).toContain('Joining the session');
        expect(wrapper.text()).toContain('Cancel');
        wrapper.setProps({projectSession: project({active: true, phase: 'live'})});
        expect(onRequestClose).toHaveBeenCalledTimes(1);
        wrapper.setProps({projectSession: project({active: true, phase: 'reconnecting'})});
        wrapper.setProps({projectSession: project({active: true, phase: 'live'})});
        expect(onRequestClose).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test('joining still closes the window when the project arrives before the listing', () => {
        const onRequestClose = jest.fn();
        const wrapper = mountProject({busy: true, phase: 'joining'}, {onRequestClose});
        wrapper.setProps({projectSession: project({busy: true, phase: 'live'})});
        expect(onRequestClose).not.toHaveBeenCalled();
        wrapper.setProps({projectSession: project({active: true, phase: 'live'})});
        expect(onRequestClose).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test('starting keeps showing progress until the session is listed', () => {
        const wrapper = mountProject({busy: true, phase: 'live'});
        expect(wrapper.text()).toContain('Starting your session');
        wrapper.unmount();
    });

    test('an old commit leads to the branches', () => {
        const onOpenBranches = jest.fn();
        const wrapper = mountProject({viewingCommit: true, branch: null}, {onOpenBranches});
        buttonWithText(wrapper, 'separate branch').find('button')
            .simulate('click');
        expect(onOpenBranches).toHaveBeenCalled();
        wrapper.unmount();
    });

    test.each([
        ['checking', {checking: true}, 'Checking who is here'],
        ['loading', {loadingProject: true}, 'Loading project'],
        ['an old commit', {viewingCommit: true}, 'older version'],
        ['a failed check', {discoveryError: 'Could not check who is online.'}, 'Could not check']
    ])('cannot start during %s', (_name, extra, text) => {
        const wrapper = mountProject({canHost: true, ...extra});
        expect(wrapper.text()).toContain(text);
        expect(buttonWithText(wrapper, 'Start live session').prop('disabled')).toBe(true);
        wrapper.unmount();
    });

    test('shows why the last session ended and who shares the branch', () => {
        const wrapper = mountProject({canHost: true, editors: [{username: 'mist'}, {username: 'alex'}]},
            {connectionError: 'The host ended the live session.'});
        expect(wrapper.find('[role="alert"]').text()).toBe('The host ended the live session.');
        expect(wrapper.text()).toContain('alex has this branch open too');
        wrapper.unmount();
    });

    test('shows room capacity and disables approvals when the room is full', () => {
        serviceState.pendingRequests = [{id: 'req-1', username: 'Waiting'}];
        const wrapper = mountModal({
            ...defaultProps(),
            isConnected: true,
            roomId: 'cool-cat-001',
            maxMembers: 2,
            connectedUsers: [
                {id: 'user-1', username: 'Host', isHost: true, role: 'edit'},
                {id: 'user-2', username: 'Guest', isHost: false, role: 'edit'}
            ]
        });
        expect(wrapper.text()).toContain('People here (2 / 2)');
        expect(wrapper.text()).toContain('This session is full (2 / 2)');
        expect(buttonWithText(wrapper, 'Let edit').prop('disabled')).toBe(true);
        expect(buttonWithText(wrapper, 'Let watch').prop('disabled')).toBe(true);
        expect(buttonWithText(wrapper, 'Deny').prop('disabled')).toBeFalsy();
        wrapper.unmount();
    });
});
