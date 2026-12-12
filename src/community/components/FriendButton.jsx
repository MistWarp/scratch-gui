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
    const generation = useRef(0);

    const load = (target, mine) => rotur.friendState(target)
        .then(next => {
            if (next && generation.current === mine) setState(next);
        })
        .catch(() => {});

    useEffect(() => {
        const mine = ++generation.current;
        setState(null);
        setBusy(false);
        setConfirmRemove(false);
        load(username, mine);
        return () => {
            generation.current++;
        };
    }, [username]);

    const run = async (action, nextState) => {
        if (busy) return;
        const target = username;
        const mine = ++generation.current;
        setBusy(true);
        onError(null);
        try {
            await action(target);
            if (generation.current !== mine) return;
            setState(nextState);
        } catch (e) {
            if (generation.current !== mine) return;
            onError(e.message || communityText('Could not update friends.'));
        }
        setBusy(false);
        load(target, mine);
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
                        onConfirm={() => {
                            setConfirmRemove(false);
                            run(rotur.removeFriend, 'none');
                        }}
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
