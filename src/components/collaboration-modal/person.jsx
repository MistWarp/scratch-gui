import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage} from 'react-intl';

import {avatarForCollabUser, colorForCollabUser} from '../../lib/collaboration/avatar.js';

import messages from './messages.js';
import styles from './collaboration-modal.css';

const initialOf = username => (username || '?').replace(/^@/, '').charAt(0)
    .toUpperCase();

export const Avatar = ({user}) => {
    const url = avatarForCollabUser(user);
    const ring = {backgroundColor: colorForCollabUser(user.username)};
    return (
        <span
            className={styles.avatar}
            style={ring}
            aria-hidden="true"
        >
            {url ? (
                <img
                    className={styles.avatarImage}
                    src={url}
                    alt=""
                    draggable={false}
                />
            ) : initialOf(user.username)}
        </span>
    );
};

Avatar.propTypes = {
    user: PropTypes.shape({
        username: PropTypes.string,
        handle: PropTypes.string
    }).isRequired
};

export const Identity = ({username, handle, onChangeName}) => (
    <div className={styles.identity}>
        <Avatar user={{username, handle}} />
        <span className={styles.identityName}>
            <FormattedMessage
                {...messages.appearAs}
                values={{name: <strong>{username}</strong>}}
            />
        </span>
        {!handle && onChangeName && (
            <button
                type="button"
                className={styles.textButton}
                onClick={onChangeName}
            >
                <FormattedMessage {...messages.changeName} />
            </button>
        )}
    </div>
);

Identity.propTypes = {
    username: PropTypes.string,
    handle: PropTypes.string,
    onChangeName: PropTypes.func
};
