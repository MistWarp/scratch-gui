import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {intlShape} from 'react-intl';

import {updateCallbacks} from '../../lib/shortcuts/event-router.js';
import {onClearTextWidthCache, offClearTextWidthCache} from '../../lib/spotlight/module.js';
import IsolatedPanel from '../gui/isolated-panel.jsx';
import {whenScratchBlocks} from '../../modules/blocks-registry';
import {onWorkspacePickClick} from '../../modules/editor-search';
import {laterComponent} from '../../lib/lazy-with-retry.js';

const SearchPalette = laterComponent(() => import('./search-palette.jsx'));
const BlockPicker = laterComponent(() => import('./block-picker.jsx'));

const OPEN_MESSAGE = 'mw:spotlight';

const EditorSearch = props => {
    const {isBlocksVisible, isPlayerOnly} = props;
    const pointerRef = useRef(null);
    const [opened, setOpened] = useState(null);
    const close = useCallback(() => setOpened(null), []);

    useEffect(() => {
        if (isPlayerOnly) return;
        const togglePalette = () => setOpened(current => (
            current && current.kind === 'palette' ? null : {kind: 'palette'}
        ));
        const handleMessage = event => {
            if (event.origin === window.location.origin && event.data && event.data.type === OPEN_MESSAGE) {
                setOpened({kind: 'palette'});
            }
        };
        updateCallbacks({openSpotlight: togglePalette});
        window.addEventListener('message', handleMessage);
        return () => {
            window.removeEventListener('message', handleMessage);
            updateCallbacks({openSpotlight: null});
        };
    }, [isPlayerOnly]);

    useEffect(() => {
        const trackPointer = ({clientX, clientY}) => {
            pointerRef.current = {x: clientX, y: clientY};
        };
        document.addEventListener('mousemove', trackPointer, true);
        document.addEventListener('mousedown', trackPointer, true);
        onClearTextWidthCache(close);
        return () => {
            document.removeEventListener('mousemove', trackPointer, true);
            document.removeEventListener('mousedown', trackPointer, true);
            offClearTextWidthCache(close);
        };
    }, [close]);

    useEffect(() => {
        if (isPlayerOnly || !isBlocksVisible) return;
        let remove = null;
        let isStopped = false;
        whenScratchBlocks().then(library => {
            if (!isStopped) remove = onWorkspacePickClick(library, position => setOpened({kind: 'picker', position}));
        });
        return () => {
            isStopped = true;
            if (remove) remove();
        };
    }, [isBlocksVisible, isPlayerOnly]);

    if (!opened || isPlayerOnly) return null;
    return (
        <IsolatedPanel
            name="Search"
            onClose={close}
        >
            {opened.kind === 'palette' ? (
                <SearchPalette
                    {...props}
                    pointerRef={pointerRef}
                    onClose={close}
                />
            ) : (
                <BlockPicker
                    {...props}
                    pointerRef={pointerRef}
                    position={opened.position}
                    onClose={close}
                />
            )}
        </IsolatedPanel>
    );
};

EditorSearch.propTypes = {
    codeMode: PropTypes.bool.isRequired,
    dispatch: PropTypes.func.isRequired,
    intl: intlShape.isRequired,
    isBlocksVisible: PropTypes.bool.isRequired,
    isPlayerOnly: PropTypes.bool,
    isRtl: PropTypes.bool,
    locale: PropTypes.string,
    theme: PropTypes.object, // eslint-disable-line react/forbid-prop-types
    vm: PropTypes.shape({editingTarget: PropTypes.object}).isRequired
};

export default EditorSearch;
