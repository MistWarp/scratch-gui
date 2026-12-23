import React, {useRef} from 'react';
import PropTypes from 'prop-types';
import {AI_USES, toggleAiUse} from '../../modules/ai-disclosure';
import {useCommunityIntl} from '../i18n.jsx';
import styles from './AiDisclosureFields.module.css';

let nextFieldId = 0;

export const useAiUseLabels = () => {
    const {text} = useCommunityIntl();
    return {
        code: text('Code'),
        art: text('Art'),
        audio: text('Sound and music'),
        writing: text('Writing')
    };
};

export const AiUsePicker = ({disabled, label, onChange, uses}) => {
    const labels = useAiUseLabels();
    return (
        <div className={styles.uses} role="group" aria-label={label}>
            <span className={styles.usesLabel}>{label}</span>
            <div className={styles.chips}>
                {AI_USES.map(use => (
                    <button
                        key={use}
                        type="button"
                        className={styles.chip}
                        aria-pressed={uses.includes(use)}
                        disabled={disabled}
                        onClick={() => onChange(toggleAiUse(uses, use))}
                    >{labels[use]}</button>
                ))}
            </div>
        </div>
    );
};

AiUsePicker.propTypes = {
    disabled: PropTypes.bool,
    label: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired,
    uses: PropTypes.arrayOf(PropTypes.string).isRequired
};

const AiDisclosureFields = ({allowSkip = true, disabled = false, label, level, moderating = false, onChange, uses}) => {
    const {text} = useCommunityIntl();
    const name = useRef(`ai-disclosure-${++nextFieldId}`).current;
    const options = [
        {
            level: 'none',
            title: text('No AI'),
            detail: moderating ?
                text('The project page says a moderator found no AI.') :
                text('The project page says you didn\'t use AI.')
        },
        {level: 'assisted', title: text('Some AI'), detail: text('The thumbnail gets an "AI-assisted" tag.')},
        {level: 'generated', title: text('Mostly AI'), detail: text('The thumbnail gets an "AI-made" tag.')}
    ];
    if (allowSkip) {
        options.push({
            level: '',
            title: moderating ? text('No label') : text('Prefer not to say'),
            detail: moderating ?
                text('Lets the creator answer for themselves.') :
                text('The project page says you haven\'t said.')
        });
    }
    return (
        <div className={styles.fields}>
            <div className={styles.options} role="radiogroup" aria-label={label}>
                {options.map(option => (
                    <label
                        key={option.level}
                        className={level === option.level ? `${styles.option} ${styles.optionActive}` : styles.option}
                    >
                        <input
                            type="radio"
                            name={name}
                            value={option.level}
                            checked={level === option.level}
                            disabled={disabled}
                            onChange={() => onChange({level: option.level, uses})}
                        />
                        <span>
                            <strong>{option.title}</strong>
                            <small>{option.detail}</small>
                        </span>
                    </label>
                ))}
            </div>
            {level === 'assisted' || level === 'generated' ? (
                <AiUsePicker
                    disabled={disabled}
                    label={text('What did AI help with? (optional)')}
                    uses={uses}
                    onChange={next => onChange({level, uses: next})}
                />
            ) : null}
        </div>
    );
};

AiDisclosureFields.propTypes = {
    allowSkip: PropTypes.bool,
    disabled: PropTypes.bool,
    label: PropTypes.string.isRequired,
    level: PropTypes.string,
    moderating: PropTypes.bool,
    onChange: PropTypes.func.isRequired,
    uses: PropTypes.arrayOf(PropTypes.string).isRequired
};

export default AiDisclosureFields;
