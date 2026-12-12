import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {UserCheck, UserMinus, UserPlus, UserX, Users} from 'lucide-react';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import rotur from '../rotur';
import Button from './ui/Button.jsx';
import ConfirmModal from './ui/ConfirmModal.jsx';

const FriendButton = ({className, username, onError}) => {
    const {text: communityText} = useCommunityText();
    const [state, setState] = useState(null);
    const [busy, setBusy] = useState(false);
    const [confirmRemove, setConfirmRemove] = useState(false);
    const current = useRef(username);
    current.current = username;

    useEffect(() => {
        let active = true;
        setState(null);
        rotur.friendState(username)
            .then(next => {
                if (active) setState(next);
            })
            .catch(() => {
                if (active) setState(null);
            });
        return () => {
            active = false;
        };
    }, [username]);

    const refresh = target => rotur.friendState(target)
        .then(fresh => {
            if (fresh && current.current === target) setState(fresh);
        })
        .catch(() => {});

    const run = async (action, nextState) => {
        if (busy) return;
        const target = username;
        setBusy(true);
        onError(null);
        try {
            await action(target);
            if (current.current !== target) return;
            setState(nextState);
            refresh(target);
        } catch (e) {
            if (current.current !== target) return;
            onError(e.message || communityText('Could not update friends.'));
            refresh(target);
        } finally {
            if (current.current === target) setBusy(false);
        }
    };

    if (state === 'incoming') {
        return (
            <React.Fragment>
                <Button
                    variant="primary"
                    className={className}
                    busy={busy}
                    busyLabel={communityText('Saving…')}
                    onClick={() => run(rotur.acceptFriend, 'friends')}
                >
                    <UserCheck size={16} />
                    {communityText('Accept request')}
                </Button>
                <Button
                    variant="secondary"
                    className={className}
                    disabled={busy}
                    onClick={() => run(rotur.declineFriend, 'none')}
                >
                    <UserX size={16} />
                    {communityText('Decline')}
                </Button>
            </React.Fragment>
        );
    }
    if (state === 'outgoing') {
        return (
            <Button
                variant="secondary"
                className={className}
                busy={busy}
                busyLabel={communityText('Saving…')}
                title={communityText('Cancel your friend request')}
                onClick={() => run(rotur.cancelFriendRequest, 'none')}
            >
                <UserMinus size={16} />
                {communityText('Request sent')}
            </Button>
        );
    }
    if (state === 'friends') {
        return (
            <React.Fragment>
                <Button
                    variant="secondary"
                    className={className}
                    busy={busy}
                    busyLabel={communityText('Saving…')}
                    title={communityText('Remove friend')}
                    onClick={() => setConfirmRemove(true)}
                >
                    <Users size={16} />
                    {communityText('Friends')}
                </Button>
                {confirmRemove ? (
                    <ConfirmModal
                        icon={UserMinus}
                        destructive
                        title={communityText('Remove {value1} as a friend?', {value1: username})}
                        confirmLabel={communityText('Remove friend')}
                        busy={busy}
                        busyLabel={communityText('Saving…')}
                        onConfirm={() => run(rotur.removeFriend, 'none').then(() => setConfirmRemove(false))}
                        onCancel={() => setConfirmRemove(false)}
                    >{communityText('You can send them a new friend request later.')}</ConfirmModal>
                ) : null}
            </React.Fragment>
        );
    }
    return (
        <Button
            variant="secondary"
            className={className}
            busy={busy}
            busyLabel={communityText('Sending…')}
            onClick={() => run(rotur.requestFriend, 'outgoing')}
        >
            <UserPlus size={16} />
            {communityText('Add friend')}
        </Button>
    );
};

FriendButton.propTypes = {
    className: PropTypes.string,
    onError: PropTypes.func.isRequired,
    username: PropTypes.string.isRequired
};

export default FriendButton;
