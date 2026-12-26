import React, {Component} from 'react';
import PropTypes from 'prop-types';
import {FormattedMessage, injectIntl, intlShape} from 'react-intl';

import Modal from '../../containers/windowed-modal.jsx';
import Button from '../button/button.jsx';
import CollaborationService from '../../lib/collaboration/index.js';
import {hasUnappliedCode} from '../../lib/code-mode/text-store.js';
import {formatCollabError} from '../../lib/collaboration/describe-error.js';
import {parseInvite} from '../../modules/collab-client';

import InvitationScreen from './invitation-screen.jsx';
import LeaveScreen from './leave-screen.jsx';
import LiveScreen from './live-screen.jsx';
import ProjectScreen from './project-screen.jsx';
import StartScreen from './start-screen.jsx';
import {ProgressScreen} from './screen.jsx';
import messages from './messages.js';
import styles from './collaboration-modal.css';

const ADJECTIVES = ['cool', 'fun', 'epic', 'wild', 'neat', 'rad', 'hot', 'ice', 'big', 'tiny'];
const NOUNS = ['cat', 'dog', 'owl', 'fox', 'bee', 'ant', 'fish', 'bird', 'frog', 'duck'];
const pick = list => list[Math.floor(Math.random() * list.length)];
const makeRoomCode = () =>
    `${pick(ADJECTIVES)}-${pick(NOUNS)}-${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`;

const NO_ERROR = {error: null, isJoinError: false, unopenedCode: null};

class CollaborationModal extends Component {
    constructor (props) {
        super(props);
        this.state = {
            step: props.isConnected ? 'connected' : 'start',
            code: '',
            linkRole: 'edit',
            invitation: null,
            connectingTo: null,
            isLeaving: false,
            pendingRequests: [],
            ...NO_ERROR
        };
        this.offeredRoom = null;
        this.closesWhenJoined = false;
        this.isJoiningProject = false;
        this.lastJoined = null;
        for (const name of [
            'handleApproval', 'handleApprove', 'handleCancel', 'handleChangeCode', 'handleChangeLinkRole',
            'handleDecline', 'handleDeny', 'handleDenied', 'handleEnd', 'handleJoinCode', 'handleJoinInvitation',
            'handleLeave', 'handleLeaveAlone', 'handlePending', 'handleRequests', 'handleRetry', 'handleStart',
            'handleStartWithCode', 'handleStay'
        ]) this[name] = this[name].bind(this);
    }

    componentDidMount () {
        const service = CollaborationService.getInstance();
        service.on('join-request-received', this.handleRequests);
        service.on('join-request-cancelled', this.handleRequests);
        service.on('join-pending', this.handlePending);
        service.on('join-approved', this.handleApproval);
        service.on('join-denied', this.handleDenied);
        this.offerInvitation();
        this.handleRequests();
    }

    componentDidUpdate (previous) {
        const {isConnected, roomId, connectionError, visible} = this.props;
        if (previous.isConnected !== isConnected) this.connectionChanged();
        if (previous.roomId !== roomId && !roomId) {
            this.offeredRoom = null;
            if (!isConnected) this.showStart();
        }
        if (previous.connectionError !== connectionError && connectionError) this.showStart();
        this.followProjectJoin();
        this.offerInvitation();
        if (visible && !previous.visible) this.handleRequests();
        if (this.state.isLeaving && !this.others().length) this.handleStay();
    }

    componentWillUnmount () {
        const service = CollaborationService.getInstance();
        service.off('join-request-received', this.handleRequests);
        service.off('join-request-cancelled', this.handleRequests);
        service.off('join-pending', this.handlePending);
        service.off('join-approved', this.handleApproval);
        service.off('join-denied', this.handleDenied);
    }

    connectionChanged () {
        const {isConnected, connectionError} = this.props;
        this.setState({
            step: isConnected ? 'connected' : 'start',
            isLeaving: false,
            ...NO_ERROR,
            error: isConnected ? null : (connectionError || null)
        });
        this.handleRequests();
        if (isConnected && this.closesWhenJoined) this.closeAfterJoining();
    }

    closeAfterJoining () {
        this.closesWhenJoined = false;
        this.props.onRequestClose();
    }

    followProjectJoin () {
        const {active, busy, isHost, phase} = this.props.projectSession || {};
        if (phase === 'joining') {
            this.isJoiningProject = true;
        } else if (this.isJoiningProject && active && !isHost && phase === 'live') {
            this.isJoiningProject = false;
            this.closeAfterJoining();
        } else if (!active && !busy) {
            this.isJoiningProject = false;
        }
    }

    showStart () {
        this.setState(({isJoinError, unopenedCode}) => ({
            step: 'start',
            error: this.props.connectionError || null,
            isJoinError: Boolean(this.props.connectionError) && isJoinError,
            unopenedCode
        }));
    }

    offerInvitation () {
        const {roomId, currentUsername, isConnected, isStudent, projectSessionActive} = this.props;
        if (isStudent || projectSessionActive || !roomId || !currentUsername || isConnected) return;
        if (this.offeredRoom === roomId || CollaborationService.getInstance().roomId) return;
        this.offeredRoom = roomId;
        this.setState({
            step: 'invitation',
            invitation: {roomId, invite: this.props.pendingInvite || null, isInvited: true},
            ...NO_ERROR
        });
    }

    async attempt (connect, {roomId = null, isJoinError = false} = {}) {
        this.setState({step: 'connecting', connectingTo: roomId, ...NO_ERROR, isJoinError});
        try {
            await connect();
        } catch (error) {
            this.closesWhenJoined = false;
            if (error && error.cancelled) {
                this.setState({step: 'start', ...NO_ERROR});
                return;
            }
            this.setState({
                step: 'start',
                error: formatCollabError(this.props.intl, error.collabCode, error.message, {roomId}),
                isJoinError,
                unopenedCode: isJoinError && error.collabCode === 'ROOM_NOT_FOUND' ? roomId : null
            });
        }
    }

    joinRoom (room) {
        const {roomId, invite, isInvited} = room;
        this.lastJoined = room;
        this.offeredRoom = roomId;
        this.closesWhenJoined = true;
        return this.attempt(() => this.props.onJoinRoom(
            roomId, this.props.currentUsername, null, {confirmed: true, ...(invite ? {invite} : {})}
        ), {roomId, isJoinError: !isInvited});
    }

    startRoom (roomId) {
        this.lastJoined = null;
        this.offeredRoom = roomId;
        this.closesWhenJoined = false;
        return this.attempt(() => this.props.onCreateRoom(
            roomId, this.props.currentUsername, 'private', null, {inviteRole: this.state.linkRole}
        ));
    }

    handleStart () {
        return this.startRoom(makeRoomCode());
    }

    handleStartWithCode () {
        return this.startRoom(this.state.unopenedCode);
    }

    handleChangeCode (code) {
        this.setState(({isJoinError}) => ({code, ...(isJoinError ? NO_ERROR : {})}));
    }

    handleChangeLinkRole (linkRole) {
        this.setState({linkRole});
    }

    handleJoinCode () {
        const typed = parseInvite(this.state.code);
        if (!typed.roomId) {
            this.setState({
                error: this.props.intl.formatMessage(messages.codeNeeded), isJoinError: true, unopenedCode: null
            });
            return;
        }
        const {invitation} = this.state;
        const known = invitation && invitation.roomId === typed.roomId ? invitation.invite : null;
        return this.joinSafely({roomId: typed.roomId, invite: typed.invite || known, isInvited: false});
    }

    joinSafely (room) {
        if (!this.props.hasUnsavedChanges && !hasUnappliedCode()) return this.joinRoom(room);
        this.setState({step: 'invitation', invitation: room, ...NO_ERROR});
    }

    handleJoinInvitation () {
        return this.joinRoom(this.state.invitation);
    }

    handleDecline () {
        this.setState(({invitation}) => ({step: 'start', code: invitation.roomId, ...NO_ERROR}));
    }

    handleRetry () {
        if (this.lastJoined) return this.joinSafely(this.lastJoined);
        return this.attempt(() => this.props.onRetry({inviteRole: this.state.linkRole}));
    }

    handleCancel () {
        this.closesWhenJoined = false;
        const cancel = this.state.step === 'waiting' ? this.props.onCancelJoinRequest : this.props.onCancelConnection;
        this.setState({step: 'start', ...NO_ERROR});
        cancel();
    }

    handlePending () {
        if (CollaborationService.getInstance().scope || this.props.isConnected) return;
        this.setState({step: 'waiting', ...NO_ERROR});
    }

    handleApproval () {
        if (CollaborationService.getInstance().scope) return;
        this.setState({step: this.props.isConnected ? 'connected' : 'connecting', ...NO_ERROR});
    }

    handleDenied (reason) {
        if (CollaborationService.getInstance().scope) return;
        this.closesWhenJoined = false;
        this.setState({step: 'start', ...NO_ERROR, error: reason || this.props.connectionError || null});
    }

    handleRequests () {
        const service = CollaborationService.getInstance();
        if (service.scope || !service.getPendingJoinRequests) return;
        this.setState({pendingRequests: service.getPendingJoinRequests()});
    }

    async answer (reply) {
        try {
            await reply();
            this.setState({error: null});
        } catch {
            this.setState({error: this.props.intl.formatMessage(messages.answerFailed)});
        }
        this.handleRequests();
    }

    handleApprove (id, username, role) {
        return this.answer(() => this.props.onApproveJoinRequest(id, username, role));
    }

    handleDeny (id) {
        return this.answer(() => this.props.onDenyJoinRequest(id));
    }

    others () {
        return this.props.connectedUsers.filter(user => user.id !== this.props.currentUserId);
    }

    isHosting () {
        const {projectSession} = this.props;
        if (projectSession && projectSession.active) return Boolean(projectSession.isHost);
        return this.props.connectedUsers.some(user => user.id === this.props.currentUserId && user.isHost);
    }

    leave (options) {
        const {projectSession} = this.props;
        this.setState({isLeaving: false});
        if (projectSession && projectSession.active) {
            projectSession.onLeave(options);
            return;
        }
        this.setState({step: 'start', code: '', invitation: null, ...NO_ERROR});
        this.props.onLeaveRoom(options);
    }

    handleLeave () {
        if (this.isHosting() && this.others().length) this.setState({isLeaving: true});
        else this.leave();
    }

    handleLeaveAlone () {
        this.leave({forEveryone: false});
    }

    handleEnd () {
        this.leave({forEveryone: true});
    }

    handleStay () {
        this.setState({isLeaving: false});
    }

    renderLeave () {
        const others = this.others();
        return (
            <LeaveScreen
                others={others.length}
                canContinue={others.some(user => user.role !== 'watch')}
                onLeave={this.handleLeaveAlone}
                onEnd={this.handleEnd}
                onStay={this.handleStay}
            />
        );
    }

    renderLive (project) {
        const {props} = this;
        const known = props.projectPeerIds || [];
        return (
            <LiveScreen
                users={props.connectedUsers}
                maxMembers={props.maxMembers}
                myId={props.currentUserId}
                isHost={this.isHosting()}
                myRole={props.myRole}
                isReconnecting={project ? project.phase === 'reconnecting' : props.isReconnecting}
                isLeaving={Boolean(project && project.busy)}
                roomId={project ? null : props.roomId}
                branch={project ? project.branch : null}
                requests={project ? [] : this.state.pendingRequests.filter(({id}) => !known.includes(id))}
                error={project ? project.error : this.state.error}
                inviteLink={props.inviteLink}
                inviteRole={props.inviteRole}
                onChangeInviteRole={props.onChangeInviteRole}
                onChangeUserRole={props.onChangeUserRole}
                onRemoveUser={props.onKickUser}
                onApprove={this.handleApprove}
                onDeny={this.handleDeny}
                onLeave={this.handleLeave}
                vm={props.vm}
                activity={props.userActivity}
            />
        );
    }

    renderProject () {
        const project = this.props.projectSession || {};
        if (project.active && !['joining', 'leaving', 'opening'].includes(project.phase)) {
            return this.state.isLeaving ? this.renderLeave() : this.renderLive(project);
        }
        return (
            <ProjectScreen
                project={project}
                error={this.props.connectionError}
                hasDrafts={hasUnappliedCode()}
                onCancelJoin={this.handleLeave}
                onOpenBranches={this.props.onOpenBranches}
            />
        );
    }

    renderProgress () {
        const {step, connectingTo} = this.state;
        const isWaiting = step === 'waiting';
        let title = <FormattedMessage {...messages.startingTitle} />;
        if (isWaiting) {
            title = <FormattedMessage {...messages.waitingTitle} />;
        } else if (connectingTo) {
            title = (
                <FormattedMessage
                    {...messages.connectingTitle}
                    values={{roomId: connectingTo}}
                />
            );
        }
        return (
            <ProgressScreen
                title={title}
                description={isWaiting ? <FormattedMessage {...messages.waitingDescription} /> : null}
            >
                <Button
                    variant="secondary"
                    onClick={this.handleCancel}
                >
                    <FormattedMessage {...(isWaiting ? messages.cancelRequest : messages.cancel)} />
                </Button>
            </ProgressScreen>
        );
    }

    renderStart () {
        const {props, state} = this;
        return (
            <StartScreen
                username={props.currentUsername}
                handle={props.roturHandle}
                onChangeName={props.onOpenChangeUsername}
                linkRole={state.linkRole}
                onChangeLinkRole={this.handleChangeLinkRole}
                onStart={this.handleStart}
                code={state.code}
                onChangeCode={this.handleChangeCode}
                onJoin={this.handleJoinCode}
                unopenedCode={state.unopenedCode}
                onStartWithCode={this.handleStartWithCode}
                error={state.error}
                isJoinError={state.isJoinError && Boolean(state.error)}
                onRetry={props.canRetry && state.error ? this.handleRetry : null}
            />
        );
    }

    renderContent () {
        const {props, state} = this;
        if (props.isStudent || props.projectSessionActive ||
            (props.projectSession && state.step === 'start')) return this.renderProject();
        if (state.step === 'connected') return state.isLeaving ? this.renderLeave() : this.renderLive();
        if (state.step === 'connecting' || state.step === 'waiting') return this.renderProgress();
        if (state.step === 'invitation') {
            return (
                <InvitationScreen
                    roomId={state.invitation.roomId}
                    isInvited={state.invitation.isInvited}
                    hasDrafts={hasUnappliedCode()}
                    username={props.currentUsername}
                    handle={props.roturHandle}
                    onChangeName={props.onOpenChangeUsername}
                    onJoin={this.handleJoinInvitation}
                    onDecline={this.handleDecline}
                />
            );
        }
        return this.renderStart();
    }

    render () {
        return (
            <Modal
                visible={this.props.visible}
                onRequestClose={this.props.onRequestClose}
                contentLabel={this.props.intl.formatMessage(messages.windowTitle)}
                id="collaborationModal"
                width={480}
                maximizable={false}
                fitContent
            >
                <div className={styles.body}>
                    {this.props.visible && this.renderContent()}
                </div>
            </Modal>
        );
    }
}

CollaborationModal.propTypes = {
    intl: intlShape.isRequired,
    projectSession: PropTypes.object,
    onOpenBranches: PropTypes.func,
    projectSessionActive: PropTypes.bool,
    isStudent: PropTypes.bool,
    projectPeerIds: PropTypes.arrayOf(PropTypes.string),
    visible: PropTypes.bool,
    hasUnsavedChanges: PropTypes.bool,
    currentUsername: PropTypes.string,
    currentUserId: PropTypes.string,
    isConnected: PropTypes.bool,
    isReconnecting: PropTypes.bool,
    canRetry: PropTypes.bool,
    onRetry: PropTypes.func,
    roomId: PropTypes.string,
    inviteLink: PropTypes.string,
    inviteRole: PropTypes.oneOf(['watch', 'edit']),
    myRole: PropTypes.oneOf(['watch', 'edit']),
    maxMembers: PropTypes.number,
    pendingInvite: PropTypes.string,
    connectedUsers: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string.isRequired,
        username: PropTypes.string.isRequired,
        handle: PropTypes.string,
        isHost: PropTypes.bool,
        role: PropTypes.oneOf(['watch', 'edit'])
    })),
    connectionError: PropTypes.string,
    roturHandle: PropTypes.string,
    // eslint-disable-next-line react/forbid-prop-types
    userActivity: PropTypes.object,
    // eslint-disable-next-line react/forbid-prop-types
    vm: PropTypes.object,
    onRequestClose: PropTypes.func.isRequired,
    onJoinRoom: PropTypes.func.isRequired,
    onCreateRoom: PropTypes.func.isRequired,
    onLeaveRoom: PropTypes.func.isRequired,
    onKickUser: PropTypes.func.isRequired,
    onCancelConnection: PropTypes.func.isRequired,
    onCancelJoinRequest: PropTypes.func,
    onApproveJoinRequest: PropTypes.func,
    onDenyJoinRequest: PropTypes.func,
    onChangeInviteRole: PropTypes.func,
    onChangeUserRole: PropTypes.func,
    onOpenChangeUsername: PropTypes.func
};

CollaborationModal.defaultProps = {connectedUsers: []};

export default injectIntl(CollaborationModal);
