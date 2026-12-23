import PropTypes from 'prop-types';
import React from 'react';
import {Tab, TabList, TabPanel, Tabs} from 'react-tabs';

import guiStyles from '../gui/gui.css';
import styles from './dock-tabs.css';

const DockTabList = ({label, selectedIndex, tabs, onSelect}) => (
    <Tabs
        className={styles.dockTabs}
        selectedIndex={selectedIndex}
        selectedTabClassName={guiStyles.tabSelected}
        onSelect={onSelect}
    >
        <TabList
            aria-label={label}
            className={styles.dockTabList}
        >
            {tabs.map(({icon: Icon, title}) => (
                <Tab
                    aria-label={title}
                    className={guiStyles.tab}
                    key={title}
                    title={title}
                >
                    <Icon size={16} />
                    <span>{title}</span>
                </Tab>
            ))}
        </TabList>
        {tabs.map(({title}) => (
            <TabPanel
                className={styles.dockTabPanel}
                key={title}
            />
        ))}
    </Tabs>
);

DockTabList.propTypes = {
    label: PropTypes.string,
    selectedIndex: PropTypes.number.isRequired,
    tabs: PropTypes.arrayOf(PropTypes.shape({
        icon: PropTypes.oneOfType([PropTypes.func, PropTypes.object]).isRequired,
        title: PropTypes.string.isRequired
    })).isRequired,
    onSelect: PropTypes.func.isRequired
};

export default DockTabList;
