import PropTypes from 'prop-types';
import React, {useCallback} from 'react';
import {connect} from 'react-redux';
import {Blocks as BlocksIcon, Cat as SpritesIcon} from 'lucide-react';
import {defineMessages, injectIntl, intlShape} from 'react-intl';

import {isPaletteBesideCode} from '../../lib/editor-visibility.js';
import {showPaletteBesideCode} from '../../reducers/editor-tab.js';
import DockTabList from './dock-tab-list.jsx';
import styles from './dock-tabs.css';

const messages = defineMessages({
    sprites: {
        id: 'mw.codeMode.sprites',
        defaultMessage: 'Sprites',
        description: 'Dock tab and heading of the list of sprites and their files in Code mode'
    },
    blocks: {
        id: 'mw.codeMode.blocks',
        defaultMessage: 'Blocks',
        description: 'Dock tab that shows the block palette, to drag blocks into the code'
    },
    dockTabs: {
        id: 'mw.codeMode.dockTabs',
        defaultMessage: 'Sprites and blocks',
        description: 'Accessible name of the tabs that switch the left panel between sprites and blocks'
    }
});

const DockTabs = ({children, intl, paletteOpen, onShowPalette}) => {
    const handleSelect = useCallback(index => onShowPalette(index === 1), [onShowPalette]);
    return (
        <div className={styles.dockHeader}>
            <DockTabList
                label={intl.formatMessage(messages.dockTabs)}
                selectedIndex={paletteOpen ? 1 : 0}
                tabs={[
                    {icon: SpritesIcon, title: intl.formatMessage(messages.sprites)},
                    {icon: BlocksIcon, title: intl.formatMessage(messages.blocks)}
                ]}
                onSelect={handleSelect}
            />
            {children}
        </div>
    );
};

DockTabs.propTypes = {
    children: PropTypes.node,
    intl: intlShape,
    paletteOpen: PropTypes.bool,
    onShowPalette: PropTypes.func.isRequired
};

const mapStateToProps = state => ({paletteOpen: isPaletteBesideCode(state)});

const mapDispatchToProps = dispatch => ({
    onShowPalette: visible => dispatch(showPaletteBesideCode(visible))
});

export default injectIntl(connect(mapStateToProps, mapDispatchToProps)(DockTabs));
