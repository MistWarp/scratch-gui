import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage} from 'react-intl';
import {LogOut} from 'lucide-react';

import Button from '../button/button.jsx';

import InvitePanel from './invite-panel.jsx';
import {JoinRequests, PeopleList} from './people-list.jsx';
import {Notice, Screen} from './screen.jsx';
import messages from './messages.js';
import styles from './collaboration-modal.css';

const hintFor = ({isReconnecting, isWatching, isHost, others}) => {
    if (isReconnecting) return isWatching ? messages.reconnectingWatchHint : messages.reconnectingHint;
    if (isWatching) return messages.watchingHint;
    return isHost && !others ? messages.aloneHint : messages.editingHint;
};

const LiveScreen = ({
    users, maxMembers, myId, isHost, myRole, isReconnecting, isLeaving, roomId, branch, requests, error,
    inviteLink, inviteRole, onChangeInviteRole, onChangeUserRole, onRemoveUser,
    onApprove, onDeny, onLeave, vm, activity
}) => {
    const others = Math.max(0, users.length - 1);
    const isWatching = !isHost && myRole === 'watch';
    const isFull = typeof maxMembers === 'number' && users.length >= maxMembers;
    let title = others ? (
        <FormattedMessage
            {...messages.liveWithOthers}
            values={{count: others}}
        />
    ) : <FormattedMessage {...messages.liveAlone} />;
    if (isReconnecting) title = <FormattedMessage {...messages.reconnecting} />;
    return (
        <Screen
            title={title}
            description={<FormattedMessage {...hintFor({isReconnecting, isWatching, isHost, others})} />}
            tone={isReconnecting ? 'waiting' : 'live'}
            live
        >
            {error && <Notice>{error}</Notice>}
            {isHost && requests.length > 0 && isFull && (
                <Notice>
                    <FormattedMessage
                        {...messages.roomFullNote}
                        values={{count: users.length, max: maxMembers}}
                    />
                </Notice>
            )}
            {isHost && requests.length > 0 && (
                <JoinRequests
                    requests={requests}
                    isFull={isFull}
                    onApprove={onApprove}
                    onDeny={onDeny}
                />
            )}
            {isHost && inviteLink && (
                <InvitePanel
                    link={inviteLink}
                    role={inviteRole || 'watch'}
                    onChangeRole={onChangeInviteRole}
                    roomId={roomId}
                />
            )}
            <PeopleList
                users={users}
                maxMembers={maxMembers}
                myId={myId}
                isHost={isHost}
                vm={vm}
                activity={activity}
                onChangeRole={onChangeUserRole}
                onRemove={onRemoveUser}
            />
            <div className={styles.footer}>
                {branch && (
                    <span className={styles.footerText}>
                        <FormattedMessage
                            {...messages.branch}
                            values={{branch}}
                        />
                    </span>
                )}
                <Button
                    variant="secondary"
                    className={styles.leaveButton}
                    iconElem={LogOut}
                    disabled={isLeaving}
                    onClick={onLeave}
                >
                    <FormattedMessage {...messages.leave} />
                </Button>
            </div>
        </Screen>
    );
};

LiveScreen.propTypes = {
    users: PropTypes.arrayOf(PropTypes.object).isRequired,
    maxMembers: PropTypes.number,
    myId: PropTypes.string,
    isHost: PropTypes.bool,
    myRole: PropTypes.oneOf(['watch', 'edit']),
    isReconnecting: PropTypes.bool,
    isLeaving: PropTypes.bool,
    roomId: PropTypes.string,
    branch: PropTypes.string,
    requests: PropTypes.arrayOf(PropTypes.object),
    error: PropTypes.string,
    inviteLink: PropTypes.string,
    inviteRole: PropTypes.oneOf(['watch', 'edit']),
    onChangeInviteRole: PropTypes.func.isRequired,
    onChangeUserRole: PropTypes.func.isRequired,
    onRemoveUser: PropTypes.func.isRequired,
    onApprove: PropTypes.func,
    onDeny: PropTypes.func,
    onLeave: PropTypes.func.isRequired,
    // eslint-disable-next-line react/forbid-prop-types
    vm: PropTypes.object,
    // eslint-disable-next-line react/forbid-prop-types
    activity: PropTypes.object
};

LiveScreen.defaultProps = {requests: []};

export default LiveScreen;
