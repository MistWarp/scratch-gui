import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';

import SectionHeading from '../../components/ui/SectionHeading.jsx';
import styles from './Manage.module.css';

const Group = ({actions, children, groupRef, icon, lead, title, wide}) => (
    <section ref={groupRef} className={classNames(styles.group, {[styles.groupWide]: wide})}>
        <SectionHeading
            className={styles.groupHeading}
            icon={icon}
            title={title}
            lead={lead}
            actions={actions}
        />
        <div className={styles.groupBody}>{children}</div>
    </section>
);

Group.propTypes = {
    actions: PropTypes.node,
    children: PropTypes.node,
    groupRef: PropTypes.shape({current: PropTypes.any}),
    icon: PropTypes.elementType,
    lead: PropTypes.node,
    title: PropTypes.node.isRequired,
    wide: PropTypes.bool
};

const StatStrip = ({items}) => (
    <dl className={styles.stats}>
        {items.map(({icon: Icon, label, value}) => (
            <div key={label} className={styles.stat}>
                <dt>{Icon ? <Icon size={15} aria-hidden="true" /> : null}{label}</dt>
                <dd>{value}</dd>
            </div>
        ))}
    </dl>
);

StatStrip.propTypes = {
    items: PropTypes.arrayOf(PropTypes.shape({
        icon: PropTypes.elementType,
        label: PropTypes.string.isRequired,
        value: PropTypes.node.isRequired
    })).isRequired
};

export {StatStrip};
export default Group;
