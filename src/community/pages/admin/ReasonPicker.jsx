import PropTypes from 'prop-types';
import React from 'react';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import {toggleReason} from './reason-templates.js';
import styles from '../Admin.module.css';

const ReasonPicker = ({disabled, maxLength, onChange, reasons, value}) => {
    const {text: communityText} = useCommunityText();
    const label = communityText('Common reasons');
    return (
        <div className={styles.reasonPicker} role="group" aria-label={label}>
            <span className={styles.reasonPickerLabel}>{label}</span>
            <div className={styles.reasonChips}>
                {reasons.map(reason => {
                    const next = toggleReason(value, reason.text);
                    return (
                        <button
                            key={reason.id}
                            type="button"
                            className={styles.reasonChip}
                            title={reason.text}
                            aria-pressed={value.includes(reason.text)}
                            disabled={disabled || (next.length > maxLength && next.length > value.length)}
                            onClick={() => onChange(next)}
                        >{reason.label}</button>
                    );
                })}
            </div>
        </div>
    );
};

ReasonPicker.propTypes = {
    disabled: PropTypes.bool,
    maxLength: PropTypes.number,
    onChange: PropTypes.func.isRequired,
    reasons: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string.isRequired,
        label: PropTypes.string.isRequired,
        text: PropTypes.string.isRequired
    })).isRequired,
    value: PropTypes.string.isRequired
};

ReasonPicker.defaultProps = {
    disabled: false,
    maxLength: 1000
};

export default ReasonPicker;
