import PropTypes from 'prop-types';
import React from 'react';
import {useCommunityIntl} from '../../i18n.jsx';
import {TIERS} from './tiers.js';
import styles from './PowerPicker.module.css';

const barClass = (index, selected) => {
    if (index === selected) return `${styles.bar} ${styles.selected}`;
    return index < selected ? `${styles.bar} ${styles.charged}` : styles.bar;
};

const PowerPicker = ({value, onChange}) => {
    const {text: communityText} = useCommunityIntl();
    const selected = TIERS.indexOf(value);
    return (
        <fieldset className={styles.picker}>
            <legend>{communityText('Pick a power level')}</legend>
            <div className={styles.bars}>
                {TIERS.map((tier, index) => (
                    <label key={tier} className={barClass(index, selected)} style={{'--step': index}}>
                        <input
                            type="radio"
                            name="perks-power"
                            value={tier}
                            checked={tier === value}
                            onChange={() => onChange(tier)}
                        />
                        <span>{tier}</span>
                    </label>
                ))}
            </div>
        </fieldset>
    );
};

PowerPicker.propTypes = {
    value: PropTypes.oneOf(TIERS).isRequired,
    onChange: PropTypes.func.isRequired
};

export default PowerPicker;
