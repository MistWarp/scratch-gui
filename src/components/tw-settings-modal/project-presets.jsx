import React from 'react';
import PropTypes from 'prop-types';
import {FormattedMessage} from 'react-intl';
import styles from './settings-modal.css';

const ProjectPresets = ({name, title, options, value, onSelect, children, hint, helpButton}) => {
    const [editing, setEditing] = React.useState(() => !options.some(option => option.value === value));
    const custom = editing || !options.some(option => option.value === value);
    const select = React.useCallback(event => {
        const choice = event.currentTarget.value;
        setEditing(choice === 'custom');
        if (choice !== 'custom') onSelect(Number(choice));
    }, [onSelect]);
    const edit = React.useCallback(() => setEditing(true), []);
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
                    <button
                        key={option.value}
                        type="button"
                        name={name}
                        aria-pressed={(custom ? 'custom' : value) === option.value}
                        value={option.value}
                        onClick={select}
                    >
                        {option.label}
                    </button>
                ))}
            </div>
            {custom && <div
                className={styles.dimensions}
                onFocus={edit}
            >
                {children}
            </div>}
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
