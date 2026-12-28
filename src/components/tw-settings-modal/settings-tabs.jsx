import React from 'react';
import PropTypes from 'prop-types';
import styles from './settings-modal.css';

const SettingsTabs = ({page, currentView, onNavigate}) => {
    const handleKeyDown = React.useCallback(event => {
        const tabs = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'));
        const index = tabs.indexOf(event.target);
        const next = {
            ArrowRight: (index + 1) % tabs.length,
            ArrowLeft: (index + tabs.length - 1) % tabs.length,
            Home: 0,
            End: tabs.length - 1
        }[event.key];
        if (typeof next === 'undefined') return;
        event.preventDefault();
        tabs[next].focus();
        onNavigate(tabs[next].value);
    }, [onNavigate]);
    const handleClick = React.useCallback(event => onNavigate(event.currentTarget.value), [onNavigate]);
    return (
        <div
            className={styles.tabs}
            role="tablist"
            aria-label={page.label}
            onKeyDown={handleKeyDown}
        >
            {page.tabs.map(tab => (
                <button
                    type="button"
                    role="tab"
                    key={tab.id}
                    id={`mw-settings-tab-${tab.id}`}
                    aria-controls="mw-settings-panel"
                    aria-selected={tab.id === currentView}
                    tabIndex={tab.id === currentView ? 0 : -1}
                    value={tab.id}
                    onClick={handleClick}
                >
                    {tab.label}
                </button>
            ))}
        </div>
    );
};

SettingsTabs.propTypes = {
    page: PropTypes.object.isRequired,
    currentView: PropTypes.string.isRequired,
    onNavigate: PropTypes.func.isRequired
};

export default SettingsTabs;
