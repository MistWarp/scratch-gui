import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useCallback} from 'react';
import {connect} from 'react-redux';
import {defineMessages, injectIntl, intlShape} from 'react-intl';

import {isPaletteBesideCode} from '../../lib/editor-visibility.js';
import {showPaletteBesideCode} from '../../reducers/editor-tab.js';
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
    const handleSprites = useCallback(() => onShowPalette(false), [onShowPalette]);
    const handleBlocks = useCallback(() => onShowPalette(true), [onShowPalette]);
    return (
        <div className={styles.dockHeader}>
            <div
                aria-label={intl.formatMessage(messages.dockTabs)}
                className={styles.dockTabs}
                role="tablist"
            >
                <button
                    aria-selected={!paletteOpen}
                    className={classNames(styles.dockTab, {[styles.dockTabActive]: !paletteOpen})}
                    role="tab"
                    type="button"
                    onClick={handleSprites}
                >
                    {intl.formatMessage(messages.sprites)}
                </button>
                <button
                    aria-selected={paletteOpen}
                    className={classNames(styles.dockTab, {[styles.dockTabActive]: paletteOpen})}
                    role="tab"
                    type="button"
                    onClick={handleBlocks}
                >
                    {intl.formatMessage(messages.blocks)}
                </button>
            </div>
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
