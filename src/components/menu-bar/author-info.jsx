import PropTypes from 'prop-types';
import React from 'react';
import classNames from 'classnames';
import {FormattedMessage} from 'react-intl';

import styles from './author-info.css';

const AuthorInfo = ({className, projectId, projectTitle, username}) => (
    <div className={classNames(className, styles.authorInfo)}>
        <h1 className={styles.projectTitle}>
            <a
                className={styles.link}
                href={`https://scratch.mit.edu/projects/${projectId}/`}
                target="_blank"
                rel="noreferrer"
            >
                {projectTitle}
            </a>
        </h1>
        <span className={styles.usernameLine}>
            <FormattedMessage
                defaultMessage="by {username}"
                description="Shows that a project was created by this user"
                id="gui.authorInfo.byUser"
                values={{
                    username: (
                        <a
                            className={classNames(styles.link, styles.username)}
                            href={`https://scratch.mit.edu/users/${encodeURIComponent(username)}/`}
                            target="_blank"
                            rel="noreferrer"
                        >
                            {username}
                        </a>
                    )
                }}
            />
        </span>
    </div>
);

AuthorInfo.propTypes = {
    className: PropTypes.string,
    projectId: PropTypes.string.isRequired,
    projectTitle: PropTypes.string,
    username: PropTypes.string.isRequired
};

export default AuthorInfo;
