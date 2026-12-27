/* eslint-disable react/jsx-no-bind */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {injectIntl, intlShape} from 'react-intl';

import {updateFor} from '../../modules/extension-catalog';
import ExtensionGroups from './extension-groups.jsx';
import {Cover, Mark, aboutRow, itemShape, nameOf, optionId, rowShape} from './item-parts.jsx';
import styles from './extension-window.css';

const GROUP_LENGTH = 6;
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

const ExtensionList = ({
    busy, canUpdate, expanded, groups, intl, items, loading, onChoose, onRun, onToggle, selected
}) => (
    <ExtensionGroups
        expanded={expanded}
        groups={groups}
        length={GROUP_LENGTH}
        loading={loading}
        onToggle={onToggle}
    >
        {({name, rows, title, waiting}) => (
            <ul
                aria-label={title}
                id={`extension-group-${name}`}
                role="listbox"
            >
                {waiting ? PLACEHOLDERS : rows.map(row => {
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
                                <span>{aboutRow(row, intl, name === 'results')}</span>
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
        )}
    </ExtensionGroups>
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
    selected: PropTypes.string
};

export {GROUP_LENGTH};
export default injectIntl(ExtensionList);
