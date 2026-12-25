/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React from 'react';
import SearchRow, {rowShape} from './search-row.jsx';
import styles from './search-list.css';

const NEAR_END_PX = 240;

const rowElementId = (listId, row) => `${listId}-${row.id}`;

const SearchList = ({
    activeId, label, listId, matcher, sections, onHover, onNearEnd, onOpen, renderHeadingAction, renderTrailing
}) => {
    const handleScroll = event => {
        const {clientHeight, scrollHeight, scrollTop} = event.currentTarget;
        if (onNearEnd && scrollHeight - scrollTop - clientHeight < NEAR_END_PX) onNearEnd();
    };
    return (
        <div
            aria-label={label}
            className={styles.list}
            id={listId}
            role="listbox"
            onScroll={handleScroll}
        >
            {sections.map(section => (
                <section
                    className={styles.section}
                    key={section.id}
                >
                    <header className={styles.heading}>
                        <h3
                            className={styles.headingText}
                            id={`${listId}-heading-${section.id}`}
                        >
                            {section.title}
                        </h3>
                        {renderHeadingAction ? renderHeadingAction(section) : null}
                    </header>
                    <ul
                        aria-labelledby={`${listId}-heading-${section.id}`}
                        className={styles.rows}
                        role="group"
                    >
                        {section.rows.map(row => (
                            <SearchRow
                                elementId={rowElementId(listId, row)}
                                isActive={row.id === activeId}
                                key={row.id}
                                matcher={matcher}
                                row={row}
                                onHover={onHover}
                                onOpen={onOpen}
                            >
                                {renderTrailing ? renderTrailing(row) : null}
                            </SearchRow>
                        ))}
                    </ul>
                </section>
            ))}
        </div>
    );
};

SearchList.propTypes = {
    activeId: PropTypes.string,
    label: PropTypes.string.isRequired,
    listId: PropTypes.string.isRequired,
    matcher: PropTypes.shape({ranges: PropTypes.func}),
    onHover: PropTypes.func,
    onNearEnd: PropTypes.func,
    onOpen: PropTypes.func.isRequired,
    renderHeadingAction: PropTypes.func,
    renderTrailing: PropTypes.func,
    sections: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string.isRequired,
        title: PropTypes.string.isRequired,
        rows: PropTypes.arrayOf(rowShape).isRequired
    })).isRequired
};

export {rowElementId};
export default SearchList;
