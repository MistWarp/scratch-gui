/* eslint-disable react/jsx-no-bind */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import {KeyIcon} from '../shortcut-manager/key-icon.jsx';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import ReactDOM from 'react-dom';
import {intlShape} from 'react-intl';

import {calculate, createMatcher, readRecents, rememberRecent} from '../../modules/editor-search';
import insertBlock from './insert-block.js';
import {filterMessages, findMessages, paletteMessages} from './messages.js';
import {openAsset, openPlace, openSprite} from './open-result.js';
import {FILTERS, paletteSections, recentChoiceOf} from './palette-results.js';
import resultKeys from './result-keys.js';
import SearchInput from './search-input.jsx';
import SearchList from './search-list.jsx';
import useActiveRow from './use-active-row.js';
import useBlockResults from './use-block-results.js';
import useProjectIndex from './use-project-index.js';
import styles from './search-palette.css';

const LIST_ID = 'mw-search-results';

const KeyHint = ({children, keys}) => (
    <span className={styles.hint}>
        <kbd className={styles.hintKey}>{keys}</kbd>
        {children}
    </span>
);

KeyHint.propTypes = {
    children: PropTypes.node,
    keys: PropTypes.node.isRequired
};

const SearchPalette = ({codeMode, dispatch, intl, isBlocksVisible, isRtl, locale, pointerRef, theme, vm, onClose}) => {
    const inputRef = useRef(null);
    const previousFocus = useRef(document.activeElement);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const [recents] = useState(readRecents);
    const homeTargetId = vm.editingTarget ? vm.editingTarget.id : null;
    const matcher = useMemo(() => createMatcher(query, {fuzzy: true}), [query]);
    const {index, revision} = useProjectIndex({homeTargetId, intl, isActive: true, locale, theme, vm});
    const {blocks, completion} = useBlockResults({
        intl, query: query.trim(), recents, vm
    });

    const sections = useMemo(() => paletteSections({
        blocks, codeMode, dispatch, filter, homeTargetId, index, intl, isBlocksVisible, matcher, recents, vm
    }), [
        blocks, codeMode, dispatch, filter, homeTargetId, index, intl, isBlocksVisible, matcher, recents, revision, vm
    ]);
    const {activate, activeRow, neighbour} = useActiveRow(sections, `${filter}:${query}`);
    const answer = useMemo(() => calculate(query), [query]);

    useEffect(() => {
        inputRef.current.focus();
    }, []);

    const close = useCallback(() => {
        onClose();
        const element = previousFocus.current;
        if (element && element.isConnected && typeof element.focus === 'function') {
            element.focus({preventScroll: true});
        }
    }, [onClose]);

    const open = useCallback((row, event) => {
        const choice = recentChoiceOf(row);
        if (choice) rememberRecent(choice);
        close();
        if (row.run) {
            row.run();
        } else if (row.kind === 'add') {
            const position = event && event.type === 'mousedown' ? {x: event.clientX, y: event.clientY} :
                pointerRef.current;
            insertBlock({dispatch, intl, isBlocksVisible, pointer: position, row, vm});
        } else if (row.kind === 'sprite') {
            openSprite({codeMode, dispatch, targetId: row.targetId, vm});
        } else if (row.asset) {
            openAsset({asset: row.asset, dispatch, vm});
        } else {
            const [place] = row.getPlaces();
            if (place) openPlace({codeMode, dispatch, place, vm});
        }
    }, [close, codeMode, dispatch, intl, isBlocksVisible, pointerRef, vm]);

    const handleKeyDown = resultKeys({
        activate, activeRow, neighbour, onOpen: open, onClose: query ? () => setQuery('') : close
    });

    const chooseFilter = id => {
        setFilter(id);
        inputRef.current.focus();
    };

    const emptyMessage = () => {
        if (!query) return paletteMessages.typeToSearch;
        return filter === 'all' ? paletteMessages.noResults : paletteMessages.noResultsInFilter;
    };

    const activeCompletion = activeRow && activeRow.completion ? activeRow.completion :
        (sections.length ? null : completion);

    return ReactDOM.createPortal(
        <div
            className={styles.overlay}
            dir={isRtl ? 'rtl' : 'ltr'}
            onMouseDown={event => {
                if (event.target === event.currentTarget) close();
            }}
        >
            <div
                aria-label={intl.formatMessage(paletteMessages.title)}
                aria-modal="true"
                className={styles.palette}
                role="dialog"
                onKeyDown={event => {
                    if (event.key === 'Escape') close();
                }}
            >
                <SearchInput
                    activeRow={activeRow}
                    completion={activeCompletion}
                    inputRef={inputRef}
                    label={intl.formatMessage(paletteMessages.title)}
                    listId={LIST_ID}
                    placeholder={intl.formatMessage(paletteMessages.placeholder)}
                    query={query}
                    onChange={setQuery}
                    onKeyDown={handleKeyDown}
                />
                <div className={styles.filters}>
                    {FILTERS.map(id => (
                        <button
                            aria-pressed={filter === id}
                            className={classNames(styles.filter, {[styles.filterOn]: filter === id})}
                            key={id}
                            type="button"
                            onClick={() => chooseFilter(id)}
                        >
                            {intl.formatMessage(filterMessages[id])}
                        </button>
                    ))}
                </div>
                {answer === null ? null : (
                    <output className={styles.answer}>{`${query.trim()} = ${answer}`}</output>
                )}
                {sections.length ? (
                    <SearchList
                        activeId={activeRow ? activeRow.id : null}
                        label={intl.formatMessage(findMessages.results)}
                        listId={LIST_ID}
                        matcher={matcher}
                        renderHeadingAction={section => (section.total > section.rows.length && filter === 'all' ? (
                            <button
                                className={styles.showAll}
                                type="button"
                                onClick={() => chooseFilter(section.id)}
                                onMouseDown={event => event.preventDefault()}
                            >
                                {intl.formatMessage(paletteMessages.showAll, {count: section.total})}
                            </button>
                        ) : null)}
                        sections={sections}
                        onHover={activate}
                        onOpen={open}
                    />
                ) : (
                    <p className={styles.empty}>
                        {answer === null ? intl.formatMessage(emptyMessage(), {query: query.trim()}) : ''}
                    </p>
                )}
                <footer className={styles.footer}>
                    <KeyHint keys={<><KeyIcon name="ArrowUp" /><KeyIcon name="ArrowDown" /></>}>
                        {intl.formatMessage(paletteMessages.navigateHint)}
                    </KeyHint>
                    <KeyHint keys={<KeyIcon name="Enter" />}>
                        {intl.formatMessage(activeRow && activeRow.kind === 'add' ?
                            paletteMessages.addHint : paletteMessages.openHint)}
                    </KeyHint>
                    {activeCompletion && query && activeCompletion.length > query.length ? (
                        <KeyHint keys="Tab">{intl.formatMessage(paletteMessages.completeHint)}</KeyHint>
                    ) : null}
                    <KeyHint keys="Esc">{intl.formatMessage(paletteMessages.closeHint)}</KeyHint>
                </footer>
            </div>
        </div>,
        document.body
    );
};

SearchPalette.propTypes = {
    codeMode: PropTypes.bool.isRequired,
    dispatch: PropTypes.func.isRequired,
    intl: intlShape.isRequired,
    isBlocksVisible: PropTypes.bool.isRequired,
    isRtl: PropTypes.bool,
    locale: PropTypes.string,
    onClose: PropTypes.func.isRequired,
    pointerRef: PropTypes.shape({current: PropTypes.object}).isRequired,
    theme: PropTypes.object, // eslint-disable-line react/forbid-prop-types
    vm: PropTypes.shape({editingTarget: PropTypes.shape({id: PropTypes.string})}).isRequired
};

export default SearchPalette;
