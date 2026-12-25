/* eslint-disable react/jsx-no-bind */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {CaseSensitive, ChevronLeft, ChevronRight, Regex} from 'lucide-react';
import {injectIntl, intlShape} from 'react-intl';

import {findMessages} from './messages.js';
import SearchList from './search-list.jsx';
import {rowShape} from './search-row.jsx';
import styles from './find-bar.css';

const keepFocus = event => event.preventDefault();

const pressing = action => event => {
    event.preventDefault();
    event.stopPropagation();
    action();
};

const Option = ({children, isOn, onToggle}) => (
    <button
        aria-pressed={isOn}
        className={classNames(styles.option, {[styles.optionOn]: isOn})}
        tabIndex={-1}
        type="button"
        onClick={onToggle}
    >
        {children}
    </button>
);

Option.propTypes = {
    children: PropTypes.node,
    isOn: PropTypes.bool.isRequired,
    onToggle: PropTypes.func.isRequired
};

const Places = injectIntl(({count, intl, isCounting, kind, place, onShow}) => {
    if (count === 1 || (count === 0 && isCounting) || (count === 0 && kind === 'script')) return null;
    if (count === 0 || place === null) {
        return <span className={styles.places}>{intl.formatMessage(findMessages.places, {count})}</span>;
    }
    const current = Math.max(0, place);
    const show = distance => pressing(() => onShow((current + distance + count) % count));
    return (
        <span className={styles.stepper}>
            <button
                aria-label={intl.formatMessage(findMessages.previousPlace)}
                className={styles.stepButton}
                tabIndex={-1}
                type="button"
                onMouseDown={show(-1)}
            >
                <ChevronLeft size={14} />
            </button>
            {intl.formatMessage(findMessages.placeOf, {current: current + 1, total: count})}
            <button
                aria-label={intl.formatMessage(findMessages.nextPlace)}
                className={styles.stepButton}
                tabIndex={-1}
                type="button"
                onMouseDown={show(1)}
            >
                <ChevronRight size={14} />
            </button>
        </span>
    );
});

const FindPanel = ({
    activeId,
    emptyText,
    intl,
    isCaseSensitive,
    isCounting,
    isRegex,
    listId,
    matcher,
    panelRef,
    sections,
    shown,
    onNearEnd,
    onShowPlace,
    onToggleCase,
    onToggleRegex
}) => {
    const handleOpen = row => {
        const isNextPlace = shown.rowId === row.id && row.getPlaces && shown.place + 1 < row.countPlaces();
        onShowPlace(row, isNextPlace ? shown.place + 1 : 0);
    };
    return (
        <div
            className={styles.panel}
            ref={panelRef}
            onMouseDown={keepFocus}
        >
            {sections.length ? (
                <SearchList
                    activeId={activeId}
                    label={intl.formatMessage(findMessages.results)}
                    listId={listId}
                    matcher={matcher}
                    renderTrailing={row => (row.getPlaces ? (
                        <Places
                            count={row.countPlaces()}
                            isCounting={isCounting}
                            kind={row.kind}
                            place={shown.rowId === row.id ? shown.place : null}
                            onShow={place => onShowPlace(row, place)}
                        />
                    ) : null)}
                    sections={sections}
                    onNearEnd={onNearEnd}
                    onOpen={handleOpen}
                />
            ) : <p className={styles.empty}>{emptyText}</p>}
            <div className={styles.options}>
                <Option
                    isOn={isCaseSensitive}
                    onToggle={onToggleCase}
                >
                    <CaseSensitive size={16} />
                    {intl.formatMessage(findMessages.matchCase)}
                </Option>
                <Option
                    isOn={isRegex}
                    onToggle={onToggleRegex}
                >
                    <Regex size={14} />
                    {intl.formatMessage(findMessages.regex)}
                </Option>
            </div>
        </div>
    );
};

FindPanel.propTypes = {
    activeId: PropTypes.string,
    emptyText: PropTypes.string.isRequired,
    intl: intlShape.isRequired,
    isCaseSensitive: PropTypes.bool.isRequired,
    isCounting: PropTypes.bool.isRequired,
    isRegex: PropTypes.bool.isRequired,
    listId: PropTypes.string.isRequired,
    matcher: PropTypes.shape({ranges: PropTypes.func}).isRequired,
    onNearEnd: PropTypes.func.isRequired,
    onShowPlace: PropTypes.func.isRequired,
    onToggleCase: PropTypes.func.isRequired,
    onToggleRegex: PropTypes.func.isRequired,
    panelRef: PropTypes.shape({current: PropTypes.instanceOf(Element)}),
    sections: PropTypes.arrayOf(PropTypes.shape({rows: PropTypes.arrayOf(rowShape)})).isRequired,
    shown: PropTypes.shape({rowId: PropTypes.string, place: PropTypes.number}).isRequired
};

export default injectIntl(FindPanel);
