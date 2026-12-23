/* eslint-disable react/jsx-no-bind */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {injectIntl, intlShape} from 'react-intl';
import {AudioWaveform, Plus} from 'lucide-react';

import {RenameInput} from './explorer.jsx';
import messages from './messages.js';
import dockStyles from './dock-tabs.css';
import styles from './workbench.css';

const AssetsDock = props => {
    const {activeKey, dropKey, folder, intl, isStage, kind, renamingKey, rows, selectedKey} = props;
    const tabs = [
        {kind: 'costume', label: isStage ? messages.backdrops : messages.costumes},
        {kind: 'sound', label: messages.sounds}
    ];
    const addLabel = intl.formatMessage(kind === 'sound' ? messages.addSound :
        (isStage ? messages.addBackdrop : messages.addCostume));

    const dragOver = (row, event) => {
        if (!props.canDrop(row, event)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'copy';
        props.onDragHover(row.key);
    };
    const drop = (row, event) => {
        event.preventDefault();
        event.stopPropagation();
        props.onDragHover(null);
        props.onDrop(row, event);
    };
    const handleKeyDown = (row, event) => {
        if (event.target.tagName === 'INPUT') return;
        const actions = {
            Enter: () => props.onOpen(row, {preview: false}),
            F2: () => props.onRename(row),
            Delete: () => props.onDelete(row),
            Backspace: () => props.onDelete(row)
        };
        if (!actions[event.key]) return;
        event.preventDefault();
        event.stopPropagation();
        actions[event.key]();
    };

    return (
        <section
            className={styles.assetsDock}
            data-mw-region="explorer"
        >
            <div className={dockStyles.dockHeader}>
                <div
                    className={dockStyles.dockTabs}
                    role="tablist"
                >
                    {tabs.map(tab => (
                        <button
                            aria-selected={tab.kind === kind}
                            className={classNames(dockStyles.dockTab, {[dockStyles.dockTabActive]: tab.kind === kind})}
                            key={tab.kind}
                            role="tab"
                            type="button"
                            onClick={() => props.onKind(tab.kind)}
                        >
                            {intl.formatMessage(tab.label)}
                        </button>
                    ))}
                </div>
                <button
                    aria-label={addLabel}
                    className={styles.iconButton}
                    title={addLabel}
                    type="button"
                    onClick={event => props.onAdd(folder, event)}
                >
                    <Plus size={15} />
                </button>
            </div>
            <div
                aria-label={intl.formatMessage(tabs.find(tab => tab.kind === kind).label)}
                className={classNames(styles.assetTiles, {[styles.dropHover]: dropKey === folder.key})}
                role="listbox"
                onContextMenu={event => {
                    if (event.target !== event.currentTarget) return;
                    event.preventDefault();
                    props.onContextMenu(folder, event);
                }}
                onDragLeave={event => {
                    if (!event.currentTarget.contains(event.relatedTarget)) props.onDragHover(null);
                }}
                onDragOver={event => dragOver(folder, event)}
                onDrop={event => drop(folder, event)}
            >
                {rows.map(row => (
                    <div
                        aria-selected={row.key === activeKey || row.key === selectedKey}
                        className={classNames(styles.assetTile, {
                            [styles.assetTileActive]: row.key === activeKey || row.key === selectedKey,
                            [styles.dropHover]: dropKey === row.key
                        })}
                        draggable={renamingKey !== row.key}
                        key={row.key}
                        role="option"
                        tabIndex={0}
                        title={row.meta ? `${row.label} (${row.meta})` : row.label}
                        onClick={() => {
                            props.onSelect(row);
                            props.onOpen(row, {preview: true});
                        }}
                        onContextMenu={event => {
                            event.preventDefault();
                            event.stopPropagation();
                            props.onSelect(row);
                            props.onContextMenu(row, event);
                        }}
                        onDoubleClick={() => props.onOpen(row, {preview: false})}
                        onDragOver={event => dragOver(row, event)}
                        onDragStart={event => props.onDragStart(row, event)}
                        onDrop={event => drop(row, event)}
                        onKeyDown={event => handleKeyDown(row, event)}
                    >
                        {row.thumbnail ? (
                            <img
                                alt=""
                                className={styles.assetPicture}
                                draggable={false}
                                loading="lazy"
                                src={row.thumbnail}
                            />
                        ) : (
                            <span className={styles.assetPicture}><AudioWaveform size={26} /></span>
                        )}
                        {renamingKey === row.key ? (
                            <RenameInput
                                initial={row.label}
                                onCancel={props.onCancelRename}
                                onCommit={value => props.onCommitRename(row, value)}
                            />
                        ) : <span className={styles.assetName}>{row.label}</span>}
                    </div>
                ))}
            </div>
        </section>
    );
};

AssetsDock.propTypes = {
    activeKey: PropTypes.string,
    canDrop: PropTypes.func.isRequired,
    dropKey: PropTypes.string,
    folder: PropTypes.shape({key: PropTypes.string.isRequired}).isRequired,
    intl: intlShape,
    isStage: PropTypes.bool,
    kind: PropTypes.oneOf(['costume', 'sound']).isRequired,
    renamingKey: PropTypes.string,
    rows: PropTypes.arrayOf(PropTypes.object).isRequired,
    selectedKey: PropTypes.string,
    onAdd: PropTypes.func.isRequired,
    onCancelRename: PropTypes.func.isRequired,
    onCommitRename: PropTypes.func.isRequired,
    onContextMenu: PropTypes.func.isRequired,
    onDelete: PropTypes.func.isRequired,
    onDragHover: PropTypes.func.isRequired,
    onDragStart: PropTypes.func.isRequired,
    onDrop: PropTypes.func.isRequired,
    onKind: PropTypes.func.isRequired,
    onOpen: PropTypes.func.isRequired,
    onRename: PropTypes.func.isRequired,
    onSelect: PropTypes.func.isRequired
};

export default injectIntl(AssetsDock);
