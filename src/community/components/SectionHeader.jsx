import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import PropTypes from 'prop-types';
import React from 'react';
import {Search} from 'lucide-react';
import SectionNav from './SectionNav.jsx';
import PageHeader from './ui/PageHeader.jsx';
import {sectionOfPage} from '../site-sections.js';
import styles from './SectionHeader.module.css';

const SectionHeader = ({active, actions, children, lead}) => {
    const {text: communityText} = useCommunityText();
    return (
        <React.Fragment>
            <PageHeader
                compact
                className={styles.header}
                title={communityText(sectionOfPage(active).label)}
                actions={actions}
            />
            <SectionNav active={active} />
            {lead ? <p className={styles.lead}>{lead}</p> : null}
            {children ? <div className={styles.toolbar}>{children}</div> : null}
        </React.Fragment>
    );
};

SectionHeader.propTypes = {
    actions: PropTypes.node,
    active: PropTypes.string.isRequired,
    children: PropTypes.node,
    lead: PropTypes.node
};

const SectionSearch = ({ariaLabel, onChange, onSubmit, placeholder, value}) => {
    const field = (
        <React.Fragment>
            <Search size={16} aria-hidden="true" />
            <input
                aria-label={ariaLabel}
                enterkeyhint="search"
                placeholder={placeholder || ariaLabel}
                type="search"
                value={value}
                onChange={event => onChange(event.target.value)}
            />
        </React.Fragment>
    );
    if (!onSubmit) return <div className={styles.search} role="search">{field}</div>;
    return (
        <form
            className={styles.search}
            role="search"
            onSubmit={event => {
                event.preventDefault();
                onSubmit(value);
            }}
        >
            {field}
        </form>
    );
};

SectionSearch.propTypes = {
    ariaLabel: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired,
    onSubmit: PropTypes.func,
    placeholder: PropTypes.string,
    value: PropTypes.string.isRequired
};

export {SectionSearch};
export default SectionHeader;
