/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React from 'react';
import classNames from 'classnames';
import {FormattedMessage} from 'react-intl';
import {Eye, Pencil} from 'lucide-react';

import messages from './messages.js';
import styles from './collaboration-modal.css';

const OPTIONS = [
    {role: 'edit', icon: Pencil, message: messages.accessEdit},
    {role: 'watch', icon: Eye, message: messages.accessWatch}
];
const STEPS = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1};

const AccessSwitch = ({id, role, onChange}) => {
    const select = next => {
        if (next !== role) onChange(next);
    };
    const handleKeyDown = event => {
        const step = STEPS[event.key];
        if (!step) return;
        event.preventDefault();
        const current = OPTIONS.findIndex(option => option.role === role);
        const next = OPTIONS[(current + step + OPTIONS.length) % OPTIONS.length].role;
        select(next);
        const target = event.currentTarget.querySelector(`[data-role="${next}"]`);
        if (target) target.focus();
    };
    const handleClick = event => select(event.currentTarget.dataset.role);
    return (
        <div className={styles.access}>
            <span id={id}>
                <FormattedMessage {...messages.linkAccess} />
            </span>
            <div
                className={styles.segmented}
                role="radiogroup"
                aria-labelledby={id}
                onKeyDown={handleKeyDown}
            >
                {OPTIONS.map(option => (
                    <button
                        key={option.role}
                        className={classNames(styles.segment, {[styles.segmentActive]: option.role === role})}
                        type="button"
                        role="radio"
                        data-role={option.role}
                        aria-checked={option.role === role}
                        tabIndex={option.role === role ? 0 : -1}
                        onClick={handleClick}
                    >
                        <option.icon
                            size={14}
                            aria-hidden="true"
                        />
                        <FormattedMessage {...option.message} />
                    </button>
                ))}
            </div>
        </div>
    );
};

AccessSwitch.propTypes = {
    id: PropTypes.string.isRequired,
    role: PropTypes.oneOf(['edit', 'watch']).isRequired,
    onChange: PropTypes.func.isRequired
};

export default AccessSwitch;
