import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage} from 'react-intl';

import Button from '../button/button.jsx';

import Consequences from './consequences.jsx';
import {Identity} from './person.jsx';
import {Screen} from './screen.jsx';
import messages from './messages.js';
import styles from './collaboration-modal.css';

const InvitationScreen = ({
    roomId, isInvited, hasDrafts, username, handle, onChangeName, onJoin, onDecline
}) => (
    <Screen
        title={isInvited ? (
            <FormattedMessage {...messages.invitedTitle} />
        ) : (
            <FormattedMessage
                {...messages.confirmTitle}
                values={{roomId}}
            />
        )}
        takesFocus
    >
        <Consequences hasDrafts={hasDrafts} />
        <Identity
            username={username}
            handle={handle}
            onChangeName={onChangeName}
        />
        <div className={styles.actions}>
            <Button
                variant="secondary"
                onClick={onDecline}
            >
                <FormattedMessage {...(isInvited ? messages.notNow : messages.cancel)} />
            </Button>
            <Button
                variant="primary"
                onClick={onJoin}
            >
                <FormattedMessage {...messages.joinSession} />
            </Button>
        </div>
    </Screen>
);

InvitationScreen.propTypes = {
    roomId: PropTypes.string.isRequired,
    isInvited: PropTypes.bool,
    hasDrafts: PropTypes.bool,
    username: PropTypes.string,
    handle: PropTypes.string,
    onChangeName: PropTypes.func,
    onJoin: PropTypes.func.isRequired,
    onDecline: PropTypes.func.isRequired
};

export default InvitationScreen;
