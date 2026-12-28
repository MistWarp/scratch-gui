/* eslint-disable react/jsx-no-bind */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import {KeyIcon} from '../shortcut-manager/key-icon.jsx';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft, FileInput, LayoutGrid, List, Search, Upload, X} from 'lucide-react';
import {injectIntl, intlShape} from 'react-intl';

import Modal from '../../containers/windowed-modal.jsx';
import Button from '../button/button.jsx';
import {ACCOUNT_ORIGIN} from '../../lib/account/origins.js';
import {rankExtension} from '../../lib/libraries/extension-search.js';
import {groupRows, itemState, searchRows, updateFor} from '../../modules/extension-catalog';
import {local} from '../../modules/storage';
import nearestCard from './card-steps.js';
import ExtensionGrid from './extension-grid.jsx';
import {isAlwaysWhole} from './extension-groups.jsx';
import ExtensionList, {GROUP_LENGTH} from './extension-list.jsx';
import ExtensionPreview from './extension-preview.jsx';
import {entryShape, itemShape, optionId} from './item-parts.jsx';
import messages from './messages.js';
import styles from './extension-window.css';

const VIEW_KEY = 'mw:extension-view';
const CARD_KEYS = ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp'];

const isVisible = element => Boolean(element && element.getClientRects().length);

const stateOf = ({entry, item}, entries) => {
    if (entry && entry.status === 'loaded') return 'added';
    return item ? itemState(item, entries) : 'missing';
};

const ExtensionWindow = ({
    busy, canPublish, entries, intl, items, loadDetails, notice, onAdd, onDismissNotice, onLoadOwn, onRemove,
    onRequestClose, onRetry, onShowBlocks, onUpdate, onViewCode, onVote, questions, status, username
}) => {
    const [canHover] = useState(() => !window.matchMedia || window.matchMedia('(hover: hover)').matches);
    const [query, setQuery] = useState('');
    const [expanded, setExpanded] = useState(() => new Set());
    const [picked, setPicked] = useState(null);
    const [opened, setOpened] = useState(false);
    const [isGrid, setIsGrid] = useState(() => local.readString(VIEW_KEY) === 'grid');
    const back = useRef(null);
    const input = useRef(null);
    const list = useRef(null);
    const preview = useRef(null);
    const searching = query.trim();

    const groups = useMemo(() => {
        if (!searching) return groupRows(items, entries);
        return searchRows(items, entries, candidate => rankExtension(
            candidate.extensionId ? candidate : {name: candidate.name, extensionId: candidate.id}, searching, intl
        ));
    }, [entries, intl, items, searching]);
    const rows = groups.flatMap(group => group.rows);
    const row = (picked && (rows.find(({key}) => key === picked.key) ||
        rows.find(({item}) => item && picked.item && item.extensionURL === picked.item.extensionURL &&
            item.extensionId === picked.item.extensionId))) ||
        (!searching && rows.find(({key}) => !key.startsWith('project:'))) || rows[0] || null;
    const state = row ? stateOf(row, entries) : null;

    useEffect(() => {
        if (opened && isVisible(back.current)) back.current.focus();
    }, [opened]);

    const toggle = name => setExpanded(current => {
        const next = new Set(current);
        if (!next.delete(name)) next.add(name);
        return next;
    });
    const choose = chosen => {
        setPicked(chosen);
        setOpened(true);
    };
    const run = chosen => {
        setPicked(chosen);
        const chosenState = stateOf(chosen, entries);
        if (chosenState === 'available') onAdd(chosen.item);
        if (chosenState === 'added') onShowBlocks(chosen.entry.id);
    };
    const move = step => {
        const next = rows[rows.indexOf(row) + step];
        if (!next) return;
        const group = groups.find(found => found.rows.includes(next));
        if (!isAlwaysWhole(group.name) && group.rows.indexOf(next) >= GROUP_LENGTH) {
            setExpanded(current => new Set([...current, group.name]));
        }
        setPicked(next);
        requestAnimationFrame(() => {
            const option = document.getElementById(optionId(next.key));
            if (option) option.scrollIntoView({block: 'nearest'});
        });
    };
    const cards = () => [...list.current.querySelectorAll('[data-extension-card]')];
    const pressGridKey = event => {
        if (event.key === 'ArrowDown') {
            const [first] = cards();
            if (!first) return;
            event.preventDefault();
            first.focus();
        } else if (event.key === 'Enter' && searching && row) {
            event.preventDefault();
            choose(row);
        }
    };
    const pressKey = event => {
        if (event.nativeEvent.isComposing) return;
        if (isGrid) {
            pressGridKey(event);
            return;
        }
        const steps = {ArrowDown: 1, ArrowUp: -1};
        if (steps[event.key]) {
            event.preventDefault();
            move(steps[event.key]);
        } else if (event.key === 'Enter' && row) {
            event.preventDefault();
            if (isVisible(preview.current)) run(row);
            else choose(row);
        }
    };
    const pressCardKey = event => {
        const card = event.target.closest('li')?.querySelector('[data-extension-card]');
        if (!card || !CARD_KEYS.includes(event.key)) return;
        event.preventDefault();
        const next = nearestCard(cards(), card, event.key);
        if (next) next.focus();
        else if (event.key === 'ArrowUp') input.current.focus();
    };
    const pressListKey = event => {
        if (isGrid) {
            pressCardKey(event);
            return;
        }
        if (event.target.getAttribute('role') !== 'option') return;
        input.current.focus();
        pressKey(event);
    };
    const changeView = () => {
        local.writeString(VIEW_KEY, isGrid ? 'list' : 'grid');
        setIsGrid(!isGrid);
        setOpened(false);
    };
    const goBack = () => {
        setOpened(false);
        const option = document.getElementById(optionId(row.key));
        if (option) requestAnimationFrame(() => option.focus());
    };

    const enterDoes = isGrid ? messages.open : {added: messages.showBlocks, available: messages.add}[state];
    const ViewIcon = isGrid ? List : LayoutGrid;
    const shown = {
        busy,
        canUpdate: Boolean(onUpdate),
        expanded,
        groups,
        items,
        loading: status === 'loading',
        onChoose: choose,
        onToggle: toggle
    };

    return (
        <Modal
            contentLabel={intl.formatMessage(messages.title)}
            height={760}
            id="extensionLibrary"
            minHeight={420}
            minWidth={340}
            onRequestClose={onRequestClose}
            width={1120}
        >
            <div className={styles.window}>
                {notice ? (
                    <div
                        className={styles.notice}
                        role="alert"
                    >
                        <span>{notice}</span>
                        <button
                            aria-label={intl.formatMessage(messages.dismiss)}
                            className={styles.dismiss}
                            onClick={onDismissNotice}
                            type="button"
                        >
                            <X
                                aria-hidden="true"
                                size={16}
                            />
                        </button>
                    </div>
                ) : null}
                <div
                    className={classNames(styles.body, {
                        [styles.bodyCovered]: opened && row,
                        [styles.bodyGrid]: isGrid
                    })}
                >
                    <div className={styles.side}>
                        <div className={styles.bar}>
                            <label className={styles.search}>
                                <Search
                                    aria-hidden="true"
                                    size={18}
                                />
                                <input
                                    {...(isGrid ? null : {
                                        'aria-activedescendant': row ? optionId(row.key) : null,
                                        'aria-autocomplete': 'list',
                                        'aria-controls': groups.map(({name}) => `extension-group-${name}`).join(' '),
                                        'aria-expanded': 'true',
                                        'role': 'combobox'
                                    })}
                                    aria-label={intl.formatMessage(messages.search)}
                                    autoFocus={canHover}
                                    onChange={event => {
                                        setQuery(event.target.value);
                                        setPicked(null);
                                    }}
                                    onKeyDown={pressKey}
                                    ref={input}
                                    placeholder={status === 'ready' ?
                                        intl.formatMessage(messages.searchCount, {count: items.length}) :
                                        intl.formatMessage(messages.search)}
                                    type="text"
                                    value={query}
                                />
                            </label>
                            <button
                                aria-label={intl.formatMessage(isGrid ? messages.showList : messages.showGrid)}
                                className={styles.viewButton}
                                onClick={changeView}
                                title={intl.formatMessage(isGrid ? messages.showList : messages.showGrid)}
                                type="button"
                            >
                                <ViewIcon
                                    aria-hidden="true"
                                    size={18}
                                />
                            </button>
                        </div>
                        <div
                            className={styles.list}
                            ref={list}
                            onKeyDown={pressListKey}
                        >
                            {isGrid ? (
                                <ExtensionGrid
                                    {...shown}
                                    entries={entries}
                                    onAdd={onAdd}
                                />
                            ) : (
                                <ExtensionList
                                    {...shown}
                                    onRun={run}
                                    selected={row ? row.key : null}
                                />
                            )}
                            {rows.length || status === 'loading' ? null : (
                                <p className={styles.empty}>
                                    {intl.formatMessage(messages.noMatches, {query: searching})}
                                </p>
                            )}
                            {status === 'error' ? (
                                <div
                                    className={styles.failed}
                                    role="alert"
                                >
                                    <p>{intl.formatMessage(messages.loadFailed)}</p>
                                    <Button
                                        onClick={onRetry}
                                        size="small"
                                        variant="secondary"
                                    >{intl.formatMessage(messages.retry)}</Button>
                                </div>
                            ) : null}
                        </div>
                    </div>
                    <div
                        className={classNames(styles.preview, {[styles.previewOpen]: opened && row})}
                        ref={preview}
                    >
                        <button
                            className={styles.back}
                            onClick={goBack}
                            ref={back}
                            type="button"
                        >
                            <ArrowLeft
                                aria-hidden="true"
                                size={18}
                            />
                            {intl.formatMessage(messages.back)}
                        </button>
                        {row ? (
                            <ExtensionPreview
                                busy={busy.has(row.item ? row.item.extensionId : row.entry.id)}
                                key={row.item ? row.item.extensionURL || row.item.extensionId : row.key}
                                loadDetails={loadDetails}
                                onAdd={onAdd}
                                onRemove={onRemove}
                                onShowBlocks={onShowBlocks}
                                onUpdate={onUpdate}
                                onViewCode={onViewCode}
                                onVote={onVote}
                                question={(row.entry && questions[row.entry.id]) || null}
                                row={row}
                                state={state}
                                update={row.entry && onUpdate ? updateFor(row.entry, items) : null}
                                username={username}
                            />
                        ) : null}
                    </div>
                </div>
                <footer className={styles.footer}>
                    {canHover ? (
                        <p className={styles.hints}>
                            <span>
                                <kbd><KeyIcon name="ArrowUp" /></kbd>
                                <kbd><KeyIcon name="ArrowDown" /></kbd>
                                {intl.formatMessage(messages.look)}
                            </span>
                            {enterDoes ? (
                                <span><kbd>{'Enter'}</kbd>{intl.formatMessage(enterDoes)}</span>
                            ) : null}
                        </p>
                    ) : null}
                    {canPublish ? (
                        <a
                            className={styles.footerAction}
                            href={`${ACCOUNT_ORIGIN}/extensions?tab=publish`}
                            rel="noreferrer"
                            target="_blank"
                        >
                            <Upload
                                aria-hidden="true"
                                size={16}
                            />
                            {intl.formatMessage(messages.publish)}
                        </a>
                    ) : null}
                    {onLoadOwn ? (
                        <button
                            className={styles.footerAction}
                            onClick={onLoadOwn}
                            type="button"
                        >
                            <FileInput
                                aria-hidden="true"
                                size={16}
                            />
                            {intl.formatMessage(messages.loadOwn)}
                        </button>
                    ) : null}
                </footer>
            </div>
        </Modal>
    );
};

ExtensionWindow.propTypes = {
    busy: PropTypes.instanceOf(Set).isRequired,
    canPublish: PropTypes.bool,
    entries: PropTypes.arrayOf(entryShape).isRequired,
    intl: intlShape,
    items: PropTypes.arrayOf(itemShape).isRequired,
    loadDetails: PropTypes.func.isRequired,
    notice: PropTypes.string,
    onAdd: PropTypes.func.isRequired,
    onDismissNotice: PropTypes.func.isRequired,
    onLoadOwn: PropTypes.func,
    onRemove: PropTypes.func,
    onRequestClose: PropTypes.func.isRequired,
    onRetry: PropTypes.func.isRequired,
    onShowBlocks: PropTypes.func.isRequired,
    onUpdate: PropTypes.func,
    onViewCode: PropTypes.func.isRequired,
    onVote: PropTypes.func.isRequired,
    questions: PropTypes.objectOf(PropTypes.shape({version: PropTypes.string})).isRequired,
    status: PropTypes.oneOf(['loading', 'ready', 'error']).isRequired,
    username: PropTypes.string
};

export default injectIntl(ExtensionWindow);
