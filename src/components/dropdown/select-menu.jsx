/* eslint-disable react/jsx-no-bind */
import classNames from 'classnames';
import {ChevronDown} from 'lucide-react';
import PropTypes from 'prop-types';
import React from 'react';

import Dropdown, {DropdownOption} from './dropdown.jsx';
import styles from './dropdown.css';

const longestLabel = options => options.reduce((longest, {label}) => (
    typeof label === 'string' && label.length > longest.length ? label : longest
), '');

const SelectMenu = ({
    align, ariaLabel, className, compact, disabled, id, menuClassName,
    onChange, options, plain, triggerRef, value, width
}) => {
    const selected = options.find(option => option.value === value) || options[0];
    const SelectedIcon = selected && selected.icon;

    return (
        <Dropdown
            align={align}
            className={classNames(styles.select, className)}
            label={ariaLabel}
            matchAnchor
            menuClassName={classNames(styles.selectSurface, menuClassName)}
            role="listbox"
            width={width}
            renderTrigger={({open, toggle}) => (
                <button
                    type="button"
                    role="combobox"
                    className={classNames(styles.trigger, {
                        [styles.compact]: compact,
                        [styles.plain]: plain
                    })}
                    disabled={disabled || !options.length}
                    id={id}
                    ref={triggerRef}
                    aria-label={ariaLabel}
                    aria-haspopup="listbox"
                    aria-expanded={open}
                    onClick={toggle}
                    onKeyDown={event => {
                        if (open || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
                        event.preventDefault();
                        toggle();
                    }}
                >
                    {SelectedIcon ? (
                        <SelectedIcon
                            aria-hidden="true"
                            size={16}
                        />
                    ) : null}
                    <span
                        className={styles.value}
                        data-longest={longestLabel(options)}
                    >
                        <span className={styles.valueText}>{selected ? selected.label : ''}</span>
                    </span>
                    <ChevronDown
                        aria-hidden="true"
                        className={styles.chevron}
                        size={15}
                    />
                </button>
            )}
        >
            {({close}) => options.map((option, index) => {
                const OptionIcon = option.icon;
                const startsGroup = option.group && option.group !== (index ? options[index - 1].group : null);
                return (
                    <React.Fragment key={option.value}>
                        {startsGroup ? (
                            <span
                                className={styles.group}
                                role="presentation"
                            >{option.group}</span>
                        ) : null}
                        <DropdownOption
                            disabled={option.disabled}
                            selected={option.value === value}
                            onClick={() => {
                                close();
                                if (option.value !== value) onChange(option.value);
                            }}
                        >
                            {OptionIcon ? (
                                <OptionIcon
                                    aria-hidden="true"
                                    size={15}
                                />
                            ) : null}
                            {option.label}
                        </DropdownOption>
                    </React.Fragment>
                );
            })}
        </Dropdown>
    );
};

const valueType = PropTypes.oneOfType([PropTypes.number, PropTypes.string]);

SelectMenu.propTypes = {
    align: PropTypes.oneOf(['left', 'right']),
    ariaLabel: PropTypes.string,
    className: PropTypes.string,
    compact: PropTypes.bool,
    disabled: PropTypes.bool,
    id: PropTypes.string,
    menuClassName: PropTypes.string,
    onChange: PropTypes.func.isRequired,
    options: PropTypes.arrayOf(PropTypes.shape({
        disabled: PropTypes.bool,
        group: PropTypes.string,
        icon: PropTypes.elementType,
        label: PropTypes.node.isRequired,
        value: valueType.isRequired
    })).isRequired,
    plain: PropTypes.bool,
    triggerRef: PropTypes.oneOfType([PropTypes.func, PropTypes.shape({current: PropTypes.object})]),
    value: valueType,
    width: PropTypes.oneOfType([PropTypes.number, PropTypes.string])
};

SelectMenu.defaultProps = {
    align: 'left',
    compact: false,
    disabled: false,
    plain: false
};

export default SelectMenu;
