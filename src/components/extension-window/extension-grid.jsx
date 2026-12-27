/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React from 'react';
import {Plus} from 'lucide-react';
import {injectIntl, intlShape} from 'react-intl';

import {itemState, updateFor} from '../../modules/extension-catalog';
import ExtensionGroups from './extension-groups.jsx';
import {Cover, Mark, aboutRow, entryShape, itemShape, nameOf, optionId, rowShape} from './item-parts.jsx';
import messages from './messages.js';
import styles from './extension-window.css';

const GROUP_LENGTH = 8;
const PLACEHOLDERS = Array.from({length: 4}, (_, index) => (
    <li
        aria-hidden="true"
        className={styles.cardPlaceholder}
        key={index}
    >
        <span className={styles.thumbnail} />
        <span className={styles.placeholderText} />
    </li>
));

const ExtensionGrid = ({
    busy, canUpdate, entries, expanded, groups, intl, items, loading, onAdd, onChoose, onToggle
}) => (
    <ExtensionGroups
        expanded={expanded}
        groups={groups}
        length={GROUP_LENGTH}
        loading={loading}
        onToggle={onToggle}
    >
        {({name: group, rows, title, waiting}) => (
            <ul
                aria-label={title}
                className={styles.cards}
            >
                {waiting ? PLACEHOLDERS : rows.map(row => {
                    const {entry, item, key} = row;
                    const name = nameOf(row, intl);
                    const working = busy.has(item ? item.extensionId : entry.id);
                    const canAdd = !working && item && itemState(item, entries) === 'available';
                    return (
                        <li
                            className={styles.card}
                            key={key}
                        >
                            <span className={styles.thumbnail}><Cover row={row} /></span>
                            <span className={styles.cardTitle}>
                                <button
                                    className={styles.cardName}
                                    data-extension-card
                                    id={optionId(key)}
                                    onClick={() => onChoose(row)}
                                    type="button"
                                >{name}</button>
                                {canAdd ? (
                                    <button
                                        aria-label={intl.formatMessage(messages.addNamed, {name})}
                                        className={styles.cardAdd}
                                        onClick={() => {
                                            document.getElementById(optionId(key)).focus({preventScroll: true});
                                            onAdd(item);
                                        }}
                                        title={intl.formatMessage(messages.add)}
                                        type="button"
                                    >
                                        <Plus
                                            aria-hidden="true"
                                            size={18}
                                        />
                                    </button>
                                ) : (
                                    <Mark
                                        busy={working}
                                        entry={entry}
                                        name={name}
                                        update={canUpdate && entry ? updateFor(entry, items) : null}
                                    />
                                )}
                            </span>
                            <span className={styles.cardAbout}>{aboutRow(row, intl, group === 'results')}</span>
                        </li>
                    );
                })}
            </ul>
        )}
    </ExtensionGroups>
);

ExtensionGrid.propTypes = {
    busy: PropTypes.instanceOf(Set).isRequired,
    canUpdate: PropTypes.bool,
    entries: PropTypes.arrayOf(entryShape).isRequired,
    expanded: PropTypes.instanceOf(Set).isRequired,
    groups: PropTypes.arrayOf(PropTypes.shape({
        name: PropTypes.string,
        rows: PropTypes.arrayOf(rowShape)
    })).isRequired,
    intl: intlShape,
    items: PropTypes.arrayOf(itemShape).isRequired,
    loading: PropTypes.bool,
    onAdd: PropTypes.func.isRequired,
    onChoose: PropTypes.func.isRequired,
    onToggle: PropTypes.func.isRequired
};

export default injectIntl(ExtensionGrid);
