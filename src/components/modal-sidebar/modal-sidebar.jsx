import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {ChevronDown, ChevronRight} from 'lucide-react';

import styles from './modal-sidebar.css';

const ModalSidebarLayout = ({children, className, mobileView}) => (
    <div
        className={classNames(styles.layout, className, {
            [styles.mobileContent]: mobileView === 'content',
            [styles.mobileList]: mobileView === 'list'
        })}
    >
        {children}
    </div>
);

ModalSidebarLayout.propTypes = {
    children: PropTypes.node,
    className: PropTypes.string,
    mobileView: PropTypes.oneOf(['list', 'content'])
};

const ModalSidebar = ({
    ariaLabel,
    children,
    className,
    footer,
    header,
    width = 'default'
}) => {
    const widthClass = width === 'wide' ?
        styles.sidebarWide :
        width === 'narrow' ?
            styles.sidebarNarrow :
            null;

    return (
        <div className={classNames(styles.sidebar, widthClass, className)}>
            {header}
            <nav
                aria-label={ariaLabel}
                className={styles.items}
            >
                {children}
            </nav>
            {footer}
        </div>
    );
};

ModalSidebar.propTypes = {
    ariaLabel: PropTypes.string,
    children: PropTypes.node,
    className: PropTypes.string,
    footer: PropTypes.node,
    header: PropTypes.node,
    width: PropTypes.oneOf(['default', 'wide', 'narrow'])
};

const sidebarLabel = (label, breadcrumb) => {
    if (!breadcrumb || typeof label !== 'string') return label;
    const parts = label.split(/\s*[›»→]\s*/u);
    if (parts.length !== 2) return label;
    return (
        <span>
            {parts[0]}
            <ChevronRight
                aria-hidden="true"
                className={styles.breadcrumb}
                size={14}
            />
            {parts[1]}
        </span>
    );
};

const ModalSidebarItem = ({
    badge,
    breadcrumb,
    count,
    description,
    icon: Icon,
    iconSize = 18,
    label,
    onClick,
    selected,
    title,
    value
}) => (
    <button
        className={classNames(styles.item, {[styles.itemSelected]: selected})}
        aria-current={selected ? 'page' : null}
        aria-label={breadcrumb ? (description ? `${description} ${label}` : label) : null}
        onClick={onClick}
        title={title || (description ? `${description} · ${label}` : label)}
        type="button"
        value={value}
    >
        {Icon && (
            <Icon
                className={styles.icon}
                size={iconSize}
            />
        )}
        {description ? (
            <span className={styles.result}>
                {description}
                <small>{sidebarLabel(label, breadcrumb)}</small>
            </span>
        ) : <span className={styles.label}>{sidebarLabel(label, breadcrumb)}</span>}
        {typeof count === 'number' && (
            <span className={styles.count}>{count}</span>
        )}
        {badge > 0 && (
            <span className={styles.badge}>{badge}</span>
        )}
    </button>
);

ModalSidebarItem.propTypes = {
    breadcrumb: PropTypes.bool,
    badge: PropTypes.number,
    description: PropTypes.string,
    count: PropTypes.number,
    icon: PropTypes.elementType,
    iconSize: PropTypes.number,
    label: PropTypes.node.isRequired,
    onClick: PropTypes.func.isRequired,
    selected: PropTypes.bool,
    title: PropTypes.string,
    value: PropTypes.string
};

const ModalSidebarGroup = ({children, className}) => (
    <div className={classNames(styles.group, className)}>
        {children}
    </div>
);

ModalSidebarGroup.propTypes = {
    children: PropTypes.node,
    className: PropTypes.string
};

/**
 * A sidebar group whose heading is always collapsible. Owns its
 * collapsed state so every window gets the same behaviour with no
 * per-consumer toggle boilerplate.
 * @returns {React.ReactElement} The collapsible group.
 */
const ModalSidebarCollapsibleGroup = ({children, className, defaultCollapsed = false, label}) => {
    const [collapsed, setCollapsed] = React.useState(defaultCollapsed);
    const handleToggle = React.useCallback(() => setCollapsed(prevCollapsed => !prevCollapsed), []);
    return (
        <ModalSidebarGroup className={className}>
            <ModalSidebarGroupHeader
                collapsed={collapsed}
                collapsible
                label={label}
                onClick={handleToggle}
            />
            {!collapsed && children}
        </ModalSidebarGroup>
    );
};

ModalSidebarCollapsibleGroup.propTypes = {
    children: PropTypes.node,
    className: PropTypes.string,
    defaultCollapsed: PropTypes.bool,
    label: PropTypes.node
};

const ModalSidebarGroupHeader = ({
    children,
    collapsed,
    collapsible,
    label,
    onClick
}) => {
    if (collapsible) {
        return (
            <button
                aria-expanded={!collapsed}
                className={classNames(styles.groupHeader, styles.groupHeaderButton)}
                onClick={onClick}
                type="button"
            >
                <ChevronDown
                    className={classNames(
                        styles.groupChevron,
                        {[styles.groupChevronCollapsed]: collapsed}
                    )}
                    size={14}
                />
                <span>{label || children}</span>
            </button>
        );
    }

    return (
        <div className={styles.groupHeader}>
            {label || children}
        </div>
    );
};

ModalSidebarGroupHeader.propTypes = {
    children: PropTypes.node,
    collapsed: PropTypes.bool,
    collapsible: PropTypes.bool,
    label: PropTypes.node,
    onClick: PropTypes.func
};

const ModalSidebarFooter = ({children, className}) => (
    <div className={classNames(styles.footer, className)}>
        {children}
    </div>
);

ModalSidebarFooter.propTypes = {
    children: PropTypes.node,
    className: PropTypes.string
};

const ModalSidebarAccount = ({avatarUrl, badge, name, subtitle}) => (
    <div className={styles.account}>
        {avatarUrl ? (
            <img
                alt=""
                className={styles.accountImg}
                src={avatarUrl}
            />
        ) : (
            <div className={styles.accountImg} />
        )}
        <div className={styles.accountMeta}>
            <strong>{name}</strong>
            {subtitle && <span>{subtitle}</span>}
        </div>
        {badge && (
            <span className={styles.accountBadge}>{badge}</span>
        )}
    </div>
);

ModalSidebarAccount.propTypes = {
    avatarUrl: PropTypes.string,
    badge: PropTypes.node,
    name: PropTypes.node.isRequired,
    subtitle: PropTypes.node
};

const ModalSidebarContent = ({children, className}) => (
    <div className={classNames(styles.content, className)}>
        {children}
    </div>
);

ModalSidebarContent.propTypes = {
    children: PropTypes.node,
    className: PropTypes.string
};

export {
    ModalSidebar,
    ModalSidebarAccount,
    ModalSidebarCollapsibleGroup,
    ModalSidebarContent,
    ModalSidebarFooter,
    ModalSidebarGroup,
    ModalSidebarGroupHeader,
    ModalSidebarItem,
    ModalSidebarLayout
};

export default ModalSidebar;
