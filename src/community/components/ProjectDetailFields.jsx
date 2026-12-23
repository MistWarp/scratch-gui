import PropTypes from 'prop-types';
import React from 'react';
import {Plus, X} from 'lucide-react';

import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import {CONTROL_TYPES} from './ProjectCompatibility.jsx';
import Button from './ui/Button.jsx';
import IconButton from './ui/IconButton.jsx';
import styles from './ProjectDetailFields.module.css';

const CreditEditor = ({credits, disabled, onChange}) => {
    const {text: communityText} = useCommunityText();
    const updateCredit = (i, field, value) => {
        onChange(credits.map((c, idx) => (idx === i ? {...c, [field]: value} : c)));
    };
    const addCredit = () => onChange([...credits, {who: '', role: '', url: ''}]);
    const removeCredit = i => onChange(credits.filter((c, idx) => idx !== i));
    return (
        <div className={styles.creditEditor}>
            {credits.map((c, i) => (
                <div
                    key={i}
                    className={styles.creditEditRow}
                >
                    <div className={styles.creditFields}>
                        <input
                            className={styles.creditWho}
                            value={c.who}
                            disabled={disabled}
                            maxLength={60}
                            placeholder={communityText('name or MistWarp username')}
                            aria-label={communityText('Name or MistWarp username')}
                            onChange={e => updateCredit(i, 'who', e.target.value)}
                        />
                        <input
                            className={styles.creditRole}
                            value={c.role}
                            disabled={disabled}
                            maxLength={120}
                            placeholder={communityText('what they did')}
                            aria-label={communityText('Contribution')}
                            onChange={e => updateCredit(i, 'role', e.target.value)}
                        />
                        <input
                            className={styles.creditUrl}
                            type="url"
                            value={c.url || ''}
                            disabled={disabled}
                            maxLength={500}
                            placeholder={communityText('external profile URL (optional)')}
                            aria-label={communityText('External profile URL')}
                            onChange={e => updateCredit(i, 'url', e.target.value)}
                        />
                    </div>
                    <IconButton
                        className={styles.creditRemove}
                        disabled={disabled}
                        onClick={() => removeCredit(i)}
                        label={communityText('Remove credit for {value1}', {value1: c.who || 'unnamed contributor'})}
                    >
                        <X size={14} />
                    </IconButton>
                </div>
            ))}
            <Button
                variant="secondary"
                className={styles.creditAdd}
                disabled={disabled}
                onClick={addCredit}
            >
                <Plus size={14} />{communityText('Add credit')}</Button>
        </div>
    );
};

CreditEditor.propTypes = {
    credits: PropTypes.arrayOf(PropTypes.object).isRequired,
    disabled: PropTypes.bool,
    onChange: PropTypes.func.isRequired
};

const ControlEditor = ({compatibility, disabled, onChange}) => (
    <div className={styles.controlEditor}>
        {CONTROL_TYPES.map(({key, label, detail, Icon}) => (
            <label key={key} className={compatibility[key] ? styles.controlOptionActive : styles.controlOption}>
                <input
                    type="checkbox"
                    checked={Boolean(compatibility[key])}
                    disabled={disabled}
                    onChange={event => {
                        const {checked} = event.target;
                        onChange({...compatibility, [key]: checked});
                    }}
                />
                <Icon size={19} />
                <span><strong>{label}</strong><small>{detail}</small></span>
            </label>
        ))}
    </div>
);

ControlEditor.propTypes = {
    compatibility: PropTypes.object.isRequired,
    disabled: PropTypes.bool,
    onChange: PropTypes.func.isRequired
};

export {ControlEditor, CreditEditor};
