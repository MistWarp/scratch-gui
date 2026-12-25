import PropTypes from 'prop-types';
import React from 'react';
import classNames from 'classnames';
import {CircleAlert} from 'lucide-react';

import styles from './collaboration-modal.css';

export const Screen = ({title, description, live, tone, takesFocus, children}) => {
    const heading = React.useRef(null);
    React.useEffect(() => {
        if (takesFocus && heading.current) heading.current.focus();
    }, [takesFocus]);
    return (
        <div className={styles.screen}>
            <div
                className={styles.intro}
                role={live ? 'status' : null}
                aria-live={live ? 'polite' : null}
            >
                <h2
                    className={styles.title}
                    ref={heading}
                    tabIndex={takesFocus ? -1 : null}
                >
                    {tone && (
                        <span
                            className={classNames(styles.dot, {[styles.dotWaiting]: tone === 'waiting'})}
                            aria-hidden="true"
                        />
                    )}
                    {title}
                </h2>
                {description && <p className={styles.lead}>{description}</p>}
            </div>
            {children}
        </div>
    );
};

Screen.propTypes = {
    title: PropTypes.node.isRequired,
    description: PropTypes.node,
    live: PropTypes.bool,
    tone: PropTypes.oneOf(['live', 'waiting']),
    takesFocus: PropTypes.bool,
    children: PropTypes.node
};

export const ProgressScreen = ({title, description, children}) => (
    <div
        className={styles.progress}
        role="status"
        aria-live="polite"
    >
        <div
            className={styles.spinner}
            aria-hidden="true"
        />
        <h2 className={styles.title}>{title}</h2>
        {description && <p className={styles.lead}>{description}</p>}
        {children && <div className={styles.progressActions}>{children}</div>}
    </div>
);

ProgressScreen.propTypes = {
    title: PropTypes.node.isRequired,
    description: PropTypes.node,
    children: PropTypes.node
};

export const Notice = ({id, children, action}) => (
    <div className={styles.notice}>
        <CircleAlert
            className={styles.noticeIcon}
            size={18}
            aria-hidden="true"
        />
        <div className={styles.noticeBody}>
            <div
                id={id}
                role="alert"
            >{children}</div>
            {action}
        </div>
    </div>
);

Notice.propTypes = {
    id: PropTypes.string,
    children: PropTypes.node.isRequired,
    action: PropTypes.node
};
