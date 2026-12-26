/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React from 'react';
import {MoreHorizontal} from 'lucide-react';

import Dropdown, {DropdownItem} from '../dropdown/dropdown.jsx';
import styles from './extension-dev.css';

const ActionMenu = props => {
    const items = props.items.filter(Boolean);
    if (!items.length) return null;

    return (
        <Dropdown
            className={styles.actionMenu}
            label={props.label}
            renderTrigger={({open, toggle}) => (
                <button
                    aria-expanded={open}
                    aria-haspopup="menu"
                    aria-label={props.label}
                    className={styles.iconButton}
                    title={props.label}
                    type="button"
                    onClick={event => {
                        event.stopPropagation();
                        toggle();
                    }}
                >
                    <MoreHorizontal size={16} />
                </button>
            )}
        >
            {({close}) => items.map(item => {
                const Icon = item.icon;
                return (
                    <DropdownItem
                        danger={item.danger}
                        disabled={item.disabled}
                        key={item.id}
                        title={item.title}
                        onClick={event => {
                            event.stopPropagation();
                            close();
                            item.onClick();
                        }}
                    >
                        {Icon ? <Icon size={15} /> : null}
                        <span>{item.label}</span>
                    </DropdownItem>
                );
            })}
        </Dropdown>
    );
};

ActionMenu.propTypes = {
    items: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.bool, PropTypes.shape({
        id: PropTypes.string.isRequired,
        label: PropTypes.node.isRequired,
        icon: PropTypes.elementType,
        danger: PropTypes.bool,
        disabled: PropTypes.bool,
        title: PropTypes.string,
        onClick: PropTypes.func.isRequired
    })])).isRequired,
    label: PropTypes.string.isRequired
};

export default ActionMenu;
