/* eslint-disable react/jsx-no-bind */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Search, X} from 'lucide-react';
import {intlShape} from 'react-intl';

import {BLOCKS_TAB_INDEX, COSTUMES_TAB_INDEX, SOUNDS_TAB_INDEX} from '../../reducers/editor-tab';
import {getScratchBlocks, whenScratchBlocks} from '../../modules/blocks-registry';
import {createMatcher, onFindBlockClick} from '../../modules/editor-search';
import {installJumpToDefinition} from '../../modules/jump-to-definition';
import {local} from '../../modules/storage';
import {formatShortcutKey, openCommandPalette} from '../../lib/shortcuts/command-palette.js';
import {assetSections, pinnedSections, scriptSections, targetName, withRows} from './result-rows.js';
import FindPanel from './find-panel.jsx';
import isComposing from './is-composing.js';
import {limitRows, NOTHING_SHOWN, stepThrough} from './find-places.js';
import {findMessages} from './messages.js';
import {openAsset, scrollToPlace} from './open-result.js';
import {rowElementId} from './search-list.jsx';
import useActiveRow from './use-active-row.js';
import useFindShortcuts from './use-find-shortcuts.js';
import useProjectIndex from './use-project-index.js';
import styles from './find-bar.css';

const LIST_ID = 'mw-find-results';
const MATCH_CASE_KEY = 'sa-find-case-sensitive';
const PAGE_SIZE = 60;
const FIND_KEY = 'Ctrl+F';

const keepFocus = event => event.preventDefault();

const placeholderFor = (activeTabIndex, isStage) => {
    if (activeTabIndex === COSTUMES_TAB_INDEX) return isStage ? findMessages.findBackdrops : findMessages.findCostumes;
    return activeTabIndex === SOUNDS_TAB_INDEX ? findMessages.findSounds : findMessages.find;
};

const FindBar = ({activeTabIndex, dispatch, intl, isAvailable, locale, theme, vm}) => {
    const inputRef = useRef(null);
    const panelRef = useRef(null);
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [isCaseSensitive, setIsCaseSensitive] = useState(() => local.readString(MATCH_CASE_KEY) === '1');
    const [isRegex, setIsRegex] = useState(false);
    const [homeTargetId, setHomeTargetId] = useState(null);
    const [shown, setShown] = useState(NOTHING_SHOWN);
    const [limit, setLimit] = useState(PAGE_SIZE);
    const [clickedBlock, setClickedBlock] = useState(null);

    const searchesScripts = activeTabIndex === BLOCKS_TAB_INDEX;
    const {index, isIndexing, revision} = useProjectIndex({
        homeTargetId, intl, isActive: isOpen && searchesScripts, locale, theme, vm
    });
    const matcher = useMemo(() => createMatcher(query, {
        caseSensitive: isCaseSensitive, regex: isRegex
    }), [query, isCaseSensitive, isRegex]);

    const pinnedEntry = useMemo(() => (
        index && clickedBlock ? index.entryForBlock(clickedBlock.targetId, clickedBlock.blockId) : null
    ), [index, clickedBlock]);

    const allSections = useMemo(() => {
        if (!isOpen || !homeTargetId) return [];
        const context = {homeTargetId, index, intl, matcher, vm};
        if (!searchesScripts) {
            return withRows(assetSections({
                ...context, kind: activeTabIndex === COSTUMES_TAB_INDEX ? 'costume' : 'sound'
            }));
        }
        if (!index) return [];
        return withRows(pinnedEntry ? pinnedSections({...context, entry: pinnedEntry}) : scriptSections(context));
    }, [activeTabIndex, homeTargetId, index, intl, isOpen, matcher, pinnedEntry, revision, searchesScripts, vm]);
    const sections = useMemo(() => limitRows(allSections, limit), [allSections, limit]);
    const {activate, activeRow, neighbour} = useActiveRow(sections, query);
    const hasMore = allSections.reduce((total, section) => total + section.rows.length, 0) > limit;
    const showMore = () => {
        if (hasMore) setLimit(limit + PAGE_SIZE);
    };

    const changeQuery = useCallback(value => {
        setQuery(value);
        setLimit(PAGE_SIZE);
        setShown(NOTHING_SHOWN);
        setClickedBlock(null);
        setHomeTargetId(vm.editingTarget ? vm.editingTarget.id : null);
    }, [vm]);

    const open = useCallback(() => {
        setHomeTargetId(vm.editingTarget ? vm.editingTarget.id : null);
        setIsOpen(true);
    }, [vm]);

    const close = useCallback(() => {
        setIsOpen(false);
        setShown(NOTHING_SHOWN);
        setClickedBlock(null);
    }, []);

    useEffect(() => {
        close();
        setQuery('');
    }, [activeTabIndex, close]);

    const showPlace = useCallback((row, wanted) => {
        activate(row);
        if (row.asset) {
            setShown({rowId: row.id, place: 0});
            openAsset({asset: row.asset, dispatch, vm});
            return;
        }
        const places = row.getPlaces();
        const place = wanted === null ? places.length - 1 : wanted;
        setShown({rowId: row.id, place});
        if (places[place]) scrollToPlace({panel: panelRef.current, place: places[place], vm});
    }, [activate, dispatch, vm]);

    const placeCount = row => (row.getPlaces ? row.getPlaces().length : 1);

    const step = direction => {
        if (!activeRow) return;
        const next = stepThrough({
            direction, neighbour, placeCount: placeCount(activeRow), row: activeRow, shown
        });
        showPlace(next.row, next.place);
    };

    const move = (distance, isWrapping) => {
        const row = shown.rowId === null && distance === 1 && isWrapping ? activeRow : neighbour(distance, isWrapping);
        if (!row) return;
        if (sections[sections.length - 1].rows.indexOf(row) >= 0) showMore();
        const isInThisSprite = row.asset ? row.asset.targetId === homeTargetId :
            row.getPlaces()[0]?.targetId === vm.editingTarget?.id;
        if (isInThisSprite) showPlace(row, 0);
        else {
            activate(row);
            setShown({rowId: row.id, place: -1});
        }
    };

    const handleKeyDown = event => {
        if (isComposing(event)) return;
        const distances = {ArrowDown: [1, true], ArrowUp: [-1, true], PageDown: [8, false], PageUp: [-8, false]};
        if (distances[event.key]) {
            move(...distances[event.key]);
        } else if (event.key === 'Enter' || event.key === 'F3') {
            step(event.shiftKey ? -1 : 1);
        } else if (event.key === 'Escape') {
            if (query) changeQuery('');
            else inputRef.current.blur();
        } else {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
    };

    const focus = useCallback(() => {
        inputRef.current.focus();
        if (document.activeElement === inputRef.current) inputRef.current.select();
        else openCommandPalette();
    }, []);
    useFindShortcuts({focus, isAvailable, searchesScripts, vm});

    useEffect(() => {
        if (!isAvailable) return;
        let remove = null;
        let isStopped = false;
        whenScratchBlocks().then(library => {
            if (isStopped) return;
            const removeFind = onFindBlockClick(library, block => {
                const targetId = vm.editingTarget.id;
                inputRef.current.focus();
                changeQuery('');
                setClickedBlock({blockId: block.id, targetId});
            });
            const removeJump = installJumpToDefinition(library, {
                findDefinition: procedureCode => (
                    vm.editingTarget ? vm.editingTarget.blocks.getProcedureDefinition(procedureCode) : null
                ),
                showDefinition: blockId => scrollToPlace({place: {targetId: vm.editingTarget.id, blockId}, vm})
            });
            remove = () => {
                removeJump();
                removeFind();
            };
        });
        return () => {
            isStopped = true;
            if (remove) remove();
        };
    }, [changeQuery, isAvailable, vm]);

    useEffect(() => {
        if (!pinnedEntry) return;
        const place = index.placesOf(pinnedEntry, clickedBlock.targetId)
            .findIndex(({blockId}) => blockId === clickedBlock.blockId);
        setShown({rowId: pinnedEntry.key, place});
    }, [clickedBlock, index, pinnedEntry]);

    if (!isAvailable) return null;

    const toggleCase = () => {
        local.writeString(MATCH_CASE_KEY, isCaseSensitive ? '0' : '1');
        setIsCaseSensitive(!isCaseSensitive);
        setShown(NOTHING_SHOWN);
    };
    const toggleRegex = () => {
        setIsRegex(!isRegex);
        setShown(NOTHING_SHOWN);
    };

    const emptyText = () => {
        if (matcher.isInvalid) return intl.formatMessage(findMessages.invalidRegex);
        if (isIndexing && query) return intl.formatMessage(findMessages.searchingSprites);
        if (query) return intl.formatMessage(findMessages.noResults, {query});
        return intl.formatMessage(findMessages.emptySprite, {name: targetName(vm, intl, homeTargetId)});
    };

    const placeholder = intl.formatMessage(
        placeholderFor(activeTabIndex, Boolean(vm.editingTarget && vm.editingTarget.isStage))
    );
    const isListening = isOpen && Boolean(getScratchBlocks() || !searchesScripts);
    return (
        <li
            className={classNames(styles.container, 'sa-find-bar')}
            role="presentation"
        >
            <div className={styles.field}>
                <Search
                    aria-hidden="true"
                    className={styles.searchIcon}
                    size={16}
                />
                <input
                    aria-activedescendant={isOpen && activeRow ? rowElementId(LIST_ID, activeRow) : null}
                    aria-autocomplete="list"
                    aria-controls={LIST_ID}
                    aria-expanded={isOpen}
                    aria-label={placeholder}
                    autoComplete="off"
                    className={styles.input}
                    placeholder={placeholder}
                    ref={inputRef}
                    role="combobox"
                    spellCheck={false}
                    type="text"
                    value={query}
                    onBlur={close}
                    onChange={event => changeQuery(event.target.value)}
                    onFocus={open}
                    onKeyDown={handleKeyDown}
                    onMouseDown={isOpen ? null : open}
                />
                {query ? (
                    <button
                        aria-label={intl.formatMessage(findMessages.clear)}
                        className={styles.clear}
                        tabIndex={-1}
                        type="button"
                        onClick={() => {
                            changeQuery('');
                            inputRef.current.focus();
                        }}
                        onMouseDown={keepFocus}
                    >
                        <X size={14} />
                    </button>
                ) : (
                    <kbd className={styles.shortcut}>{formatShortcutKey(FIND_KEY)}</kbd>
                )}
            </div>
            {isListening ? (
                <FindPanel
                    activeId={activeRow ? activeRow.id : null}
                    emptyText={emptyText()}
                    isCaseSensitive={isCaseSensitive}
                    isCounting={isIndexing}
                    isRegex={isRegex}
                    listId={LIST_ID}
                    matcher={matcher}
                    panelRef={panelRef}
                    sections={sections}
                    shown={shown}
                    onNearEnd={showMore}
                    onShowPlace={showPlace}
                    onToggleCase={toggleCase}
                    onToggleRegex={toggleRegex}
                />
            ) : null}
        </li>
    );
};

FindBar.propTypes = {
    activeTabIndex: PropTypes.number.isRequired,
    dispatch: PropTypes.func.isRequired,
    intl: intlShape.isRequired,
    isAvailable: PropTypes.bool.isRequired,
    locale: PropTypes.string,
    theme: PropTypes.object, // eslint-disable-line react/forbid-prop-types
    vm: PropTypes.shape({
        editingTarget: PropTypes.shape({
            blocks: PropTypes.shape({getProcedureDefinition: PropTypes.func}),
            id: PropTypes.string,
            isStage: PropTypes.bool
        }),
        on: PropTypes.func
    }).isRequired
};

export default FindBar;
