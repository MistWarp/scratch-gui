import React from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import styles from './monitor.css';

const formatValue = value => {
    // Avoid rendering objects directly as React children which throws.
    if (value === null || typeof value === 'undefined') return String(value);
    if (Array.isArray(value)) return '[Array]';
    if (typeof value === 'object') return '[Object]';
    return value;
};

const DefaultMonitor = ({categoryColor, label, value}) => (
    <div className={styles.defaultMonitor}>
        <div className={styles.row}>
            <div
                className={styles.label}
                title={label}
            >
                {label}
            </div>
            <div
                className={classNames(styles.value, {
                    [styles.unbrokenValue]: !/\s/.test(formatValue(value))
                })}
                style={{
                    background: categoryColor.background,
                    color: categoryColor.text
                }}
            >
                {formatValue(value)}
            </div>
        </div>
    </div>
);

DefaultMonitor.propTypes = {
    categoryColor: PropTypes.shape({
        background: PropTypes.string.isRequired,
        text: PropTypes.string.isRequired
    }).isRequired,
    label: PropTypes.string.isRequired,
    value: PropTypes.oneOfType([
        PropTypes.string,
        PropTypes.number,
        PropTypes.object
    ])
};

export default DefaultMonitor;
