import PropTypes from 'prop-types';
import React from 'react';

import styles from './ChoiceList.module.css';

const ChoiceList = ({disabled, label, name, onChange, options, value}) => (
    <div className={styles.options} role="radiogroup" aria-label={label}>
        {options.map(option => (
            <label
                key={option.value}
                className={value === option.value ? `${styles.option} ${styles.optionActive}` : styles.option}
            >
                <input
                    type="radio"
                    name={name}
                    value={option.value}
                    checked={value === option.value}
                    disabled={disabled}
                    onChange={() => onChange(option.value)}
                />
                <span>
                    <strong>{option.title}</strong>
                    <small>{option.detail}</small>
                </span>
            </label>
        ))}
    </div>
);

ChoiceList.propTypes = {
    disabled: PropTypes.bool,
    label: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired,
    options: PropTypes.arrayOf(PropTypes.shape({
        detail: PropTypes.node,
        title: PropTypes.node.isRequired,
        value: PropTypes.string.isRequired
    })).isRequired,
    value: PropTypes.string
};

export default ChoiceList;
