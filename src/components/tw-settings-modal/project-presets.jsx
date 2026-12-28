import React from 'react';
import PropTypes from 'prop-types';
import {FormattedMessage} from 'react-intl';
import styles from './settings-modal.css';

const ProjectPresets = ({name, title, options, value, onSelect, children, hint, helpButton}) => {
    const [editing, setEditing] = React.useState(false);
    const custom = editing || !options.some(option => option.value === value);
    const select = React.useCallback(event => {
        const choice = event.target.value;
        setEditing(choice === 'custom');
        if (choice !== 'custom') onSelect(Number(choice));
    }, [onSelect]);
    return (
        <fieldset className={styles.presets}>
            <legend>{title}{helpButton}</legend>
            <div className={styles.choices}>
                {options.concat({
                    value: 'custom',
                    label: <FormattedMessage
                        id="mw.presets.custom"
                        defaultMessage="Custom"
                    />
                }).map(option => (
                    <label key={option.value}>
                        <input
                            type="radio"
                            name={name}
                            checked={(custom ? 'custom' : value) === option.value}
                            value={option.value}
                            onChange={select}
                        />
                        <span>{option.label}</span>
                    </label>
                ))}
            </div>
            {custom && <div className={styles.dimensions}>{children}</div>}
            <p className={styles.detail}>{hint}</p>
        </fieldset>
    );
};

ProjectPresets.propTypes = {
    name: PropTypes.string.isRequired,
    title: PropTypes.node.isRequired,
    helpButton: PropTypes.node,
    options: PropTypes.array.isRequired,
    value: PropTypes.number,
    onSelect: PropTypes.func.isRequired,
    children: PropTypes.node.isRequired,
    hint: PropTypes.node.isRequired
};

export default ProjectPresets;
