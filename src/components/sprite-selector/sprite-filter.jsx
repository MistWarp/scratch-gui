import React, {useCallback, useMemo, useRef, useState} from 'react';
import PropTypes from 'prop-types';
import {defineMessages, injectIntl, intlShape} from 'react-intl';
import {ListFilter, X} from 'lucide-react';
import {foldText} from '../../modules/editor-search';
import SortableHOC from '../../lib/components/sortable-hoc.jsx';
import SpriteList from './sprite-list.jsx';
import styles from './sprite-selector.css';

const messages = defineMessages({
    search: {
        id: 'search-sprites/placeholder',
        defaultMessage: 'Search sprites...',
        description: 'Search sprites by name in the sprite pane'
    },
    close: {
        id: 'mw.spriteFilter.close',
        defaultMessage: 'Close sprite search',
        description: 'Close search and restore the sprite pane'
    },
    clear: {
        id: 'mw.spriteFilter.clear',
        defaultMessage: 'Clear search',
        description: 'Clear the sprite name filter'
    },
    empty: {
        id: 'mw.spriteFilter.empty',
        defaultMessage: 'No matching sprites',
        description: 'No sprites match this search'
    }
});

const SpriteFilter = ({intl, sprites, onSelectSprite, ...listProps}) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const input = useRef(null);
    const toggle = useRef(null);
    const term = foldText(query.trim());
    const matches = useMemo(() => (
        term ? Object.values(sprites).filter(sprite => foldText(sprite.name).includes(term)) : []
    ), [sprites, term]);
    const close = useCallback(() => {
        setOpen(false);
        setQuery('');
        toggle.current.focus();
    }, []);
    const clear = useCallback(() => {
        setQuery('');
        input.current.focus();
    }, []);
    const handleOpen = useCallback(() => setOpen(true), []);
    const handleChange = useCallback(event => setQuery(event.target.value), []);
    const handleKeyDown = useCallback(event => {
        if (!open || event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (query) clear();
            else close();
        } else if (event.key === 'Enter' && event.target === input.current && matches.length) {
            event.preventDefault();
            onSelectSprite(matches[0].id);
        }
    }, [open, query, clear, close, matches, onSelectSprite]);
    const search = intl.formatMessage(messages.search);
    const label = open ? intl.formatMessage(messages.close) : search;
    return (
        <>
            <div
                className={styles.spriteFilter}
                onKeyDown={handleKeyDown}
            >
                <button
                    aria-expanded={open}
                    aria-label={label}
                    className={styles.filterToggle}
                    ref={toggle}
                    title={label}
                    type="button"
                    onClick={open ? close : handleOpen}
                >
                    <ListFilter size={18} />
                </button>
                {open ? (
                    <div className={styles.filterBar}>
                        <input
                            autoFocus
                            aria-label={search}
                            placeholder={search}
                            ref={input}
                            value={query}
                            onChange={handleChange}
                        />
                        {query ? (
                            <button
                                aria-label={intl.formatMessage(messages.clear)}
                                type="button"
                                onClick={clear}
                            >
                                <X size={16} />
                            </button>
                        ) : null}
                    </div>
                ) : null}
            </div>
            <SpriteList
                {...listProps}
                emptyLabel={intl.formatMessage(messages.empty)}
                matches={term ? matches : null}
                onSelectSprite={onSelectSprite}
            />
        </>
    );
};

SpriteFilter.propTypes = {
    intl: intlShape.isRequired,
    sprites: PropTypes.object.isRequired,
    onSelectSprite: PropTypes.func.isRequired
};

export default SortableHOC(injectIntl(SpriteFilter));
