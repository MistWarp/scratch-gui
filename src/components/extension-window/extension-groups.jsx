/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React from 'react';
import {injectIntl, intlShape} from 'react-intl';

import {rowShape} from './item-parts.jsx';
import messages from './messages.js';
import styles from './extension-window.css';

const LOADED_LATER = ['community', 'turbowarp'];
const TITLES = {project: messages.inProject, results: messages.results};

const isAlwaysWhole = name => name === 'project' || name === 'results';

const ExtensionGroups = ({children, expanded, groups, intl, length, loading, onToggle}) => (
    groups.map(({name, rows}) => {
        const waiting = loading && !rows.length && LOADED_LATER.includes(name);
        if (!rows.length && !waiting) return null;
        const long = !isAlwaysWhole(name) && rows.length > length;
        const title = intl.formatMessage(TITLES[name] || messages[name]);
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
                {children({
                    name,
                    rows: long && !expanded.has(name) ? rows.slice(0, length) : rows,
                    title,
                    waiting
                })}
            </section>
        );
    })
);

ExtensionGroups.propTypes = {
    children: PropTypes.func.isRequired,
    expanded: PropTypes.instanceOf(Set).isRequired,
    groups: PropTypes.arrayOf(PropTypes.shape({
        name: PropTypes.string,
        rows: PropTypes.arrayOf(rowShape)
    })).isRequired,
    intl: intlShape,
    length: PropTypes.number.isRequired,
    loading: PropTypes.bool,
    onToggle: PropTypes.func.isRequired
};

export {isAlwaysWhole};
export default injectIntl(ExtensionGroups);
