/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import ReactDOM from 'react-dom';
import {intlShape} from 'react-intl';

import {deleteBlocksDroppedOn, readRecents, rememberRecent} from '../../modules/editor-search';
import {getScratchBlocks} from '../../modules/blocks-registry';
import insertBlock from './insert-block.js';
import {filterMessages, paletteMessages} from './messages.js';
import {recentChoiceOf} from './palette-results.js';
import SearchInput from './search-input.jsx';
import SearchList from './search-list.jsx';
import useActiveRow from './use-active-row.js';
import useBlockResults from './use-block-results.js';
import useResultKeys from './use-result-keys.js';
import styles from './search-palette.css';

const LIST_ID = 'mw-block-picker-results';
const EDGE = 8;

const BlockPicker = ({dispatch, intl, isRtl, pointerRef, position, vm, onClose}) => {
    const boxRef = useRef(null);
    const inputRef = useRef(null);
    const [query, setQuery] = useState('');
    const [recents] = useState(readRecents);
    const [corner, setCorner] = useState({left: position.x, top: position.y});
    const {blocks, completion, findNow, isPending} = useBlockResults({
        intl, isActive: true, query: query.trim(), recents, vm
    });
    const sections = useMemo(() => (blocks.length ? [{
        id: 'blocks',
        title: intl.formatMessage(query ? filterMessages.blocks : filterMessages.recent),
        rows: blocks.map(({row}) => row)
    }] : []), [blocks, intl, query]);
    const {activate, activeRow, neighbour} = useActiveRow(sections, query);

    useEffect(() => {
        inputRef.current.focus();
        const library = getScratchBlocks();
        return deleteBlocksDroppedOn(library, library.getMainWorkspace(), () => (
            boxRef.current ? boxRef.current.getBoundingClientRect() : null
        ));
    }, []);

    useEffect(() => {
        const closeOutside = event => {
            if (boxRef.current && !boxRef.current.contains(event.target)) onClose();
        };
        document.addEventListener('mousedown', closeOutside, true);
        return () => document.removeEventListener('mousedown', closeOutside, true);
    }, [onClose]);

    useLayoutEffect(() => {
        const {height, width} = boxRef.current.getBoundingClientRect();
        const left = Math.max(EDGE, Math.min(position.x, window.innerWidth - width - EDGE));
        const top = Math.max(EDGE, Math.min(position.y, window.innerHeight - height - EDGE));
        if (left !== corner.left || top !== corner.top) setCorner({left, top});
    }, [corner, position, sections]);

    const open = useCallback((row, event) => {
        const isClick = event && event.type === 'mousedown';
        rememberRecent(recentChoiceOf(row));
        insertBlock({
            dispatch,
            intl,
            isBlocksVisible: true,
            pointer: isClick ? {x: event.clientX, y: event.clientY} : pointerRef.current,
            row,
            vm
        });
        if (isClick && event.shiftKey) {
            document.addEventListener('mouseup', () => {
                if (inputRef.current) inputRef.current.focus();
            }, {once: true});
        } else {
            onClose();
        }
    }, [dispatch, intl, onClose, pointerRef, vm]);

    const handleKeyDown = useResultKeys({
        activate, activeRow, findNow, isPending, neighbour, onOpen: open, onClose: query ? () => setQuery('') : onClose
    });

    const hasMessage = query && !isPending && !blocks.length;
    return ReactDOM.createPortal(
        <div
            aria-label={intl.formatMessage(paletteMessages.pickBlockTitle)}
            className={styles.picker}
            dir={isRtl ? 'rtl' : 'ltr'}
            ref={boxRef}
            role="dialog"
            style={corner}
            onBlur={event => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onClose();
            }}
        >
            <SearchInput
                activeRow={activeRow}
                completion={activeRow ? activeRow.completion : completion}
                inputRef={inputRef}
                label={intl.formatMessage(paletteMessages.pickBlockTitle)}
                listId={LIST_ID}
                placeholder={intl.formatMessage(paletteMessages.pickBlock)}
                query={query}
                onChange={setQuery}
                onKeyDown={handleKeyDown}
            />
            {sections.length ? (
                <SearchList
                    activeId={activeRow ? activeRow.id : null}
                    label={intl.formatMessage(paletteMessages.pickBlockTitle)}
                    listId={LIST_ID}
                    sections={sections}
                    onHover={activate}
                    onOpen={open}
                />
            ) : null}
            {hasMessage ? (
                <p className={styles.empty}>
                    {intl.formatMessage(paletteMessages.noBlocks, {query: query.trim()})}
                </p>
            ) : null}
        </div>,
        document.body
    );
};

BlockPicker.propTypes = {
    dispatch: PropTypes.func.isRequired,
    intl: intlShape.isRequired,
    isRtl: PropTypes.bool,
    onClose: PropTypes.func.isRequired,
    pointerRef: PropTypes.shape({current: PropTypes.object}).isRequired,
    position: PropTypes.shape({x: PropTypes.number, y: PropTypes.number}).isRequired,
    vm: PropTypes.shape({editingTarget: PropTypes.object}).isRequired
};

export default BlockPicker;
