/* eslint-disable react/jsx-no-bind */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {Check, Heart, Loader2} from 'lucide-react';
import {injectIntl, intlShape} from 'react-intl';

import {updateFor} from '../../modules/extension-catalog';
import {Cover, itemShape, nameOf, originOf, rowShape} from './item-parts.jsx';
import messages from './messages.js';
import styles from './extension-window.css';

const GROUP_LENGTH = 6;
const LOADED_LATER = ['community', 'turbowarp'];
const PLACEHOLDERS = Array.from({length: 3}, (_, index) => (
    <li
        aria-hidden="true"
        className={styles.placeholder}
        key={index}
    >
        <span className={styles.thumbnail} />
        <span className={styles.placeholderText} />
    </li>
));

const optionId = key => `extension-option-${key}`;

const Mark = injectIntl(({busy, entry, intl, item, name, update}) => {
    if (busy) {
        return (
            <Loader2
                aria-hidden="true"
                className={styles.spin}
                size={18}
            />
        );
    }
    if (update) return <span className={styles.update}>{intl.formatMessage(messages.updateShort)}</span>;
    if (entry && entry.status === 'loaded') {
        return (
            <span
                aria-label={intl.formatMessage(messages.added, {name})}
                className={styles.added}
                role="img"
            >
                <Check
                    aria-hidden="true"
                    size={18}
                />
            </span>
        );
    }
    if (!item || !item.votes) return null;
    return (
        <span
            aria-label={intl.formatMessage(messages.votes, {count: item.votes})}
            className={styles.voteCount}
            role="img"
        >
            <Heart
                aria-hidden="true"
                size={14}
            />
            {item.votes}
        </span>
    );
});

const ExtensionList = ({
    busy, canUpdate, expanded, groups, intl, items, loading, onChoose, onRun, onToggle, searching, selected
}) => (
    groups.map(({name, rows}) => {
        const waiting = loading && !rows.length && LOADED_LATER.includes(name);
        if (!rows.length && !waiting) return null;
        const long = !searching && name !== 'project' && rows.length > GROUP_LENGTH;
        const title = intl.formatMessage(name === 'project' ? messages.inProject : messages[name]);
        const shown = long && !expanded.has(name) ? rows.slice(0, GROUP_LENGTH) : rows;
        return (
            <section key={name}>
                <header className={styles.groupHeader}>
                    <h2>{title}</h2>
                    {long ? (
                        <button
                            aria-expanded={expanded.has(name)}
                            className={styles.textButton}
                            onClick={() => onToggle(name)}
                            type="button"
                        >
                            {expanded.has(name) ? intl.formatMessage(messages.showFewer) :
                                intl.formatMessage(messages.seeAll, {count: rows.length})}
                        </button>
                    ) : null}
                </header>
                <ul
                    aria-label={title}
                    id={`extension-group-${name}`}
                    role="listbox"
                >
                    {waiting ? PLACEHOLDERS : shown.map(row => {
                        const {entry, item, key} = row;
                        return (
                            <li
                                aria-selected={selected === key}
                                className={classNames(styles.row, {[styles.rowSelected]: selected === key})}
                                id={optionId(key)}
                                key={key}
                                onClick={() => onChoose(row)}
                                onDoubleClick={() => onRun(row)}
                                onMouseDown={event => event.preventDefault()}
                                role="option"
                                tabIndex={-1}
                            >
                                <span className={styles.thumbnail}><Cover row={row} /></span>
                                <span className={styles.rowText}>
                                    <strong>{nameOf(row, intl)}</strong>
                                    <span>{item ? item.description : originOf(entry, intl)}</span>
                                </span>
                                <Mark
                                    busy={busy.has(item ? item.extensionId : entry.id)}
                                    entry={entry}
                                    item={item}
                                    name={nameOf(row, intl)}
                                    update={canUpdate && entry ? updateFor(entry, items) : null}
                                />
                            </li>
                        );
                    })}
                </ul>
            </section>
        );
    })
);

ExtensionList.propTypes = {
    busy: PropTypes.instanceOf(Set).isRequired,
    canUpdate: PropTypes.bool,
    expanded: PropTypes.instanceOf(Set).isRequired,
    groups: PropTypes.arrayOf(PropTypes.shape({
        name: PropTypes.string,
        rows: PropTypes.arrayOf(rowShape)
    })).isRequired,
    intl: intlShape,
    items: PropTypes.arrayOf(itemShape).isRequired,
    loading: PropTypes.bool,
    onChoose: PropTypes.func.isRequired,
    onRun: PropTypes.func.isRequired,
    onToggle: PropTypes.func.isRequired,
    searching: PropTypes.bool,
    selected: PropTypes.string
};

export {GROUP_LENGTH, optionId};
export default injectIntl(ExtensionList);
