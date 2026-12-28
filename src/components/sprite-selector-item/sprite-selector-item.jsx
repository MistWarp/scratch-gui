import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import ReactDOM from 'react-dom';

import DeleteButton from '../delete-button/delete-button.jsx';
import styles from './sprite-selector-item.css';
import {ContextMenuTrigger} from 'react-contextmenu';
import {DangerousMenuItem, ContextMenu, MenuItem} from '../context-menu/context-menu.jsx';
import {FormattedMessage} from 'react-intl';
import CollaborationSpriteIndicator from '../collaboration-sprite-indicator.jsx';

// react-contextmenu requires unique id to match trigger and context menu
let contextMenuId = 0;

const SpriteSelectorItem = props => {
    const contextMenuIdRef = React.useRef(null);
    if (contextMenuIdRef.current === null) {
        contextMenuIdRef.current = `sprite-selector-${contextMenuId++}`;
    }
    const menuId = contextMenuIdRef.current;
    const hasContextMenu = Boolean(props.onDuplicateButtonClick || props.onDeleteButtonClick ||
        props.onExportButtonClick || props.onAddToBackpackButtonClick);

    return (
        <div
            className={classNames(props.className, styles.spriteSelectorItem, {
                [styles.isSelected]: props.selected,
                [styles.card]: props.layout === 'card',
                [styles.row]: props.layout === 'row'
            })}
        >
            <ContextMenuTrigger
                attributes={{
                    'className': styles.selectionButton,
                    'type': 'button',
                    'aria-pressed': props.selected,
                    'onClick': props.onClick,
                    'onMouseEnter': props.onMouseEnter,
                    'onMouseLeave': props.onMouseLeave,
                    'onMouseDown': props.onMouseDown,
                    'onTouchStart': props.onMouseDown
                }}
                disable={props.preventContextMenu}
                id={menuId}
                ref={props.componentRef}
                renderTag="button"
            >
                {typeof props.number === 'undefined' ? null : (
                    <div className={styles.number}>{props.number}</div>
                )}
                {props.costumeURL ? (
                    <div className={styles.spriteImageOuter}>
                        <div className={styles.spriteImageInner}>
                            <img
                                className={styles.spriteImage}
                                draggable={false}
                                loading="lazy"
                                src={props.costumeURL}
                            />
                        </div>
                    </div>
                ) : null}
                {props.editingUsers && props.editingUsers.length > 0 ? (
                    <div className={styles.collaborationIndicator}>
                        <CollaborationSpriteIndicator
                            users={props.editingUsers}
                            verb="is here"
                        />
                    </div>
                ) : null}
                <div className={styles.spriteInfo}>
                    <div
                        className={styles.spriteName}
                        title={typeof props.name === 'string' ? props.name : null}
                    >
                        {props.name}
                    </div>
                    {props.details ? (
                        <div className={styles.spriteDetails}>{props.details}</div>
                    ) : null}
                </div>
            </ContextMenuTrigger>
            {(props.selected && props.onDeleteButtonClick) ? (
                <DeleteButton
                    className={styles.deleteButton}
                    onClick={props.onDeleteButtonClick}
                />
            ) : null }
            {hasContextMenu ? ReactDOM.createPortal((
                <ContextMenu id={menuId}>
                    {props.onDuplicateButtonClick ? (
                        <MenuItem
                            icon="duplicate"
                            onClick={props.onDuplicateButtonClick}
                        >
                            <FormattedMessage
                                defaultMessage="duplicate"
                                description="Menu item to duplicate in the right click menu"
                                id="gui.spriteSelectorItem.contextMenuDuplicate"
                            />
                        </MenuItem>
                    ) : null}
                    {props.onExportButtonClick ? (
                        <MenuItem
                            icon="export"
                            onClick={props.onExportButtonClick}
                        >
                            <FormattedMessage
                                defaultMessage="export"
                                description="Menu item to export the selected item"
                                id="gui.spriteSelectorItem.contextMenuExport"
                            />
                        </MenuItem>
                    ) : null }
                    {props.onMoveToTopButtonClick ? (
                        <MenuItem
                            icon="moveToTop"
                            onClick={props.onMoveToTopButtonClick}
                        >
                            <FormattedMessage
                                defaultMessage="move to top"
                                description="Menu item to move a costume or sound to the start of its list"
                                id="move-to-top-bottom/top"
                            />
                        </MenuItem>
                    ) : null}
                    {props.onMoveToBottomButtonClick ? (
                        <MenuItem
                            icon="moveToBottom"
                            onClick={props.onMoveToBottomButtonClick}
                        >
                            <FormattedMessage
                                defaultMessage="move to bottom"
                                description="Menu item to move a costume or sound to the end of its list"
                                id="move-to-top-bottom/bottom"
                            />
                        </MenuItem>
                    ) : null}
                    {props.onAddToBackpackButtonClick ? (
                        <MenuItem
                            icon="backpack"
                            onClick={props.onAddToBackpackButtonClick}
                        >
                            <FormattedMessage
                                defaultMessage="add to backpack"
                                description="Menu item to save a sprite, costume or sound to the backpack"
                                id="mw.spriteSelectorItem.contextMenuAddToBackpack"
                            />
                        </MenuItem>
                    ) : null}
                    {props.onRenameButtonClick ? (
                        <MenuItem
                            icon="rename"
                            onClick={props.onRenameButtonClick}
                        >
                            <FormattedMessage
                                defaultMessage="rename"
                                description="Menu item to rename an item"
                                id="tw.spriteSelectorItem.rename"
                            />
                        </MenuItem>
                    ) : null}
                    {props.onDeleteButtonClick ? (
                        <DangerousMenuItem
                            icon="delete"
                            onClick={props.onDeleteButtonClick}
                        >
                            <FormattedMessage
                                defaultMessage="delete"
                                description="Menu item to delete in the right click menu"
                                id="gui.spriteSelectorItem.contextMenuDelete"
                            />
                        </DangerousMenuItem>
                    ) : null }
                </ContextMenu>
            ), document.body) : null}
        </div>
    );
};

SpriteSelectorItem.propTypes = {
    className: PropTypes.string,
    componentRef: PropTypes.func,
    costumeURL: PropTypes.string,
    details: PropTypes.string,
    editingUsers: PropTypes.arrayOf(PropTypes.shape({
        userId: PropTypes.string,
        username: PropTypes.string,
        handle: PropTypes.string
    })),
    layout: PropTypes.oneOf(['tile', 'card', 'row']),
    // eslint-disable-next-line react/forbid-prop-types
    name: PropTypes.any,
    number: PropTypes.number,
    onClick: PropTypes.func,
    onDeleteButtonClick: PropTypes.func,
    onAddToBackpackButtonClick: PropTypes.func,
    onDuplicateButtonClick: PropTypes.func,
    onExportButtonClick: PropTypes.func,
    onMoveToBottomButtonClick: PropTypes.func,
    onMoveToTopButtonClick: PropTypes.func,
    onRenameButtonClick: PropTypes.func,
    onMouseDown: PropTypes.func,
    onMouseEnter: PropTypes.func,
    onMouseLeave: PropTypes.func,
    preventContextMenu: PropTypes.bool,
    selected: PropTypes.bool.isRequired
};

SpriteSelectorItem.defaultProps = {
    layout: 'tile'
};

export default SpriteSelectorItem;
