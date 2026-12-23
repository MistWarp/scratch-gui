import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {Link} from 'react-router-dom';

import styles from './Menu.module.css';

const MenuLink = ({children, className, danger, disabled, href, to, ...props}) => {
    const classes = classNames(className || styles.menuItem, {[styles.menuDanger]: danger});
    if (href) return <a role="menuitem" className={classes} href={href} {...props}>{children}</a>;
    if (to) return <Link role="menuitem" className={classes} to={to} {...props}>{children}</Link>;
    return (
        <button
            type="button"
            role="menuitem"
            className={classes}
            disabled={disabled}
            {...props}
        >{children}</button>
    );
};

MenuLink.propTypes = {
    children: PropTypes.node,
    className: PropTypes.string,
    danger: PropTypes.bool,
    disabled: PropTypes.bool,
    href: PropTypes.string,
    to: PropTypes.string
};

const MenuTiles = ({children}) => <div className={styles.tiles} role="none">{children}</div>;

MenuTiles.propTypes = {
    children: PropTypes.node
};

const MenuTile = props => <MenuLink className={styles.tile} {...props} />;

const MenuSeparator = () => <span className={styles.menuSeparator} role="separator" />;

export {MenuLink, MenuSeparator, MenuTile, MenuTiles};
