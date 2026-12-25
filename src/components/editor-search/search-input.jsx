/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React from 'react';
import {Search} from 'lucide-react';
import isComposing from './is-composing.js';
import {rowElementId} from './search-list.jsx';
import styles from './search-palette.css';

const completionAfter = (query, completion) => (
    completion && completion.toLowerCase().startsWith(query.toLowerCase()) ? completion.slice(query.length) : ''
);

const isAtEnd = input => input.selectionStart === input.value.length && input.selectionEnd === input.value.length;

const SearchInput = ({
    activeRow, completion, inputRef, label, listId, placeholder, query, onChange, onKeyDown
}) => {
    const rest = query ? completionAfter(query, completion) : '';
    const handleKeyDown = event => {
        if (isComposing(event)) return;
        const isCompleting = (event.key === 'Tab' && !event.shiftKey) ||
            (event.key === 'ArrowRight' && isAtEnd(event.currentTarget));
        if (rest && isCompleting) {
            event.preventDefault();
            event.stopPropagation();
            onChange(query + rest);
            return;
        }
        onKeyDown(event);
    };
    return (
        <div className={styles.search}>
            <Search
                aria-hidden="true"
                className={styles.searchIcon}
                size={18}
            />
            <div className={styles.field}>
                {rest ? (
                    <span
                        aria-hidden="true"
                        className={styles.completion}
                    >
                        <span className={styles.typed}>{query}</span>
                        {rest}
                    </span>
                ) : null}
                <input
                    aria-activedescendant={activeRow ? rowElementId(listId, activeRow) : null}
                    aria-autocomplete="list"
                    aria-controls={listId}
                    aria-expanded="true"
                    aria-label={label}
                    autoComplete="off"
                    className={styles.input}
                    placeholder={placeholder}
                    ref={inputRef}
                    role="combobox"
                    spellCheck={false}
                    type="text"
                    value={query}
                    onChange={event => onChange(event.target.value)}
                    onKeyDown={handleKeyDown}
                />
            </div>
        </div>
    );
};

SearchInput.propTypes = {
    activeRow: PropTypes.shape({id: PropTypes.string}),
    completion: PropTypes.string,
    inputRef: PropTypes.shape({current: PropTypes.instanceOf(Element)}).isRequired,
    label: PropTypes.string.isRequired,
    listId: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired,
    onKeyDown: PropTypes.func.isRequired,
    placeholder: PropTypes.string.isRequired,
    query: PropTypes.string.isRequired
};

export {completionAfter};
export default SearchInput;
