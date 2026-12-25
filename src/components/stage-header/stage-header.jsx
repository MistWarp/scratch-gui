import classNames from 'classnames';
import {defineMessages, injectIntl, intlShape} from 'react-intl';
import PropTypes from 'prop-types';
import React from 'react';
import {connect} from 'react-redux';
import VM from 'scratch-vm';

import Box from '../box/box.jsx';
import Button from '../button/button.jsx';
import ToggleButtons from '../toggle-buttons/toggle-buttons.jsx';
import Controls from '../../containers/controls.jsx';
import ScreenshotButton from '../mw-stage-controls/screenshot-button.jsx';
import {getStageDimensions} from '../../lib/utils/screen';
import releasePointerFocus from '../../lib/utils/release-pointer-focus.js';
import {STAGE_DISPLAY_SIZES, STAGE_SIZE_MODES} from '../../lib/constants/layout-constants';

import largeStageIcon from './icon--large-stage.svg?recolor';
import smallStageIcon from './icon--small-stage.svg?recolor';
import fullStageIcon from './icon--full-stage.svg?recolor';
import hideStageIcon from './icon--hide-stage.svg?recolor';

import {
    Database,
    SlidersHorizontal,
    Minimize,
    Maximize
} from 'lucide-react';

import styles from './stage-header.css';

import FullscreenAPI from '../../lib/api/fullscreen';

const messages = defineMessages({
    largeStageSizeMessage: {
        defaultMessage: 'Switch to large stage',
        description: 'Button to change stage size to large',
        id: 'gui.stageHeader.stageSizeLarge'
    },
    smallStageSizeMessage: {
        defaultMessage: 'Switch to small stage',
        description: 'Button to change stage size to small',
        id: 'gui.stageHeader.stageSizeSmall'
    },
    hideStageMessage: {
        defaultMessage: 'Hide the stage',
        description: 'Button to hide the stage entirely',
        id: 'gui.stageHeader.stageHidden'
    },
    fullStageSizeMessage: {
        defaultMessage: 'Switch to full stage',
        description: 'Button to change stage size to its full size',
        id: 'tw.stageHeader.full'
    },
    fullScreenMessage: {
        defaultMessage: 'Enter full screen mode',
        description: 'Button to change stage size to full screen',
        id: 'gui.stageHeader.stageSizeFull'
    },
    unFullScreenMessage: {
        defaultMessage: 'Exit full screen mode',
        description: 'Button to get out of full screen mode',
        id: 'gui.stageHeader.stageSizeUnFull'
    },
    fullscreenControl: {
        defaultMessage: 'Full Screen Control',
        description: 'Button to enter/exit full screen mode',
        id: 'gui.stageHeader.fullscreenControl'
    },
    openSettingsMessage: {
        defaultMessage: 'Open settings',
        description: 'Button to open settings in embeds',
        id: 'tw.openAdvanced'
    },
    variableManagerMessage: {
        defaultMessage: 'Open Variable Manager',
        description: 'Button to open the Variable Manager',
        id: 'mw.stageHeader.variableManager'
    }
});

const enableSettingsButton = new URLSearchParams(location.search).has('settings-button');

const StageHeaderComponent = function (props) {
    const {
        canUseParentFullScreen,
        customStageSize,
        hideFullscreenButton,
        isDocked,
        showFixedLargeSize,
        isFullScreen,
        isPlayerOnly,
        onKeyPress,
        onSetStageFullScreen,
        onSetStageUnFullScreen,
        onSetStageLarge,
        onSetStageSmall,
        onSetStageFull,
        onSetStageHidden,
        onOpenVariableManager,
        onOpenSettings,
        isEmbedded,
        stageContainerWidth,
        stageSize,
        stageSizeMode,
        vm
    } = props;

    let header = null;

    const useContainerWidth = !(isFullScreen || isEmbedded) && typeof stageContainerWidth === 'number';
    const stageDimensions = getStageDimensions(
        stageSize, customStageSize, isFullScreen || isEmbedded,
        useContainerWidth ? stageContainerWidth : null
    );

    if (isFullScreen || isEmbedded) {
        const settingsButton = isEmbedded && enableSettingsButton ? (
            <div className={classNames(styles.settingsButton, styles.unselectWrapper)}>
                <Button
                    aria-label={props.intl.formatMessage(messages.openSettingsMessage)}
                    className={styles.stageButton}
                    onClick={onOpenSettings}
                >
                    <SlidersHorizontal
                        aria-hidden="true"
                        className={styles.stageButtonIcon}
                        title={props.intl.formatMessage(messages.openSettingsMessage)}
                    />
                </Button>
            </div>
        ) : null;
        const fullscreenButton = isFullScreen ? (
            <div className={styles.unselectWrapper}>
                <Button
                    aria-label={props.intl.formatMessage(messages.unFullScreenMessage)}
                    className={styles.stageButton}
                    onClick={onSetStageUnFullScreen}
                    onKeyPress={onKeyPress}
                >
                    <Minimize
                        alt={props.intl.formatMessage(messages.unFullScreenMessage)}
                        className={styles.icon}
                        title={props.intl.formatMessage(messages.fullscreenControl)}
                    />
                </Button>
            </div>
        ) : (FullscreenAPI.available() || canUseParentFullScreen) ? (
            <div className={styles.unselectWrapper}>
                <Button
                    aria-label={props.intl.formatMessage(messages.fullScreenMessage)}
                    className={styles.stageButton}
                    onClick={onSetStageFullScreen}
                >
                    <Maximize
                        alt={props.intl.formatMessage(messages.fullScreenMessage)}
                        className={styles.stageButtonIcon}
                        title={props.intl.formatMessage(messages.fullscreenControl)}
                    />
                </Button>
            </div>
        ) : null;
        header = (
            <Box
                className={classNames(styles.stageHeaderWrapperOverlay, {
                    [styles.embedded]: isEmbedded
                })}
                onClick={releasePointerFocus}
                onContextMenu={releasePointerFocus}
            >
                <Box
                    className={styles.stageMenuWrapper}
                    style={{width: isEmbedded ? '100%' : stageDimensions.width}}
                >
                    <Controls vm={vm} />
                    <div
                        className={styles.fullscreenButtonsRow}
                        key="fullscreen" // addons require the HTML element to be not be re-used by in-editor buttons
                    >
                        {settingsButton}
                        {fullscreenButton}
                    </div>
                </Box>
            </Box>
        );
    } else {
        const stageControls =
            isPlayerOnly || isDocked ? (
                []
            ) : (
                <div className={styles.stageSizeToggleGroup}>
                    <ToggleButtons
                        buttons={[
                            {
                                handleClick: onSetStageHidden,
                                icon: hideStageIcon,
                                iconClassName: styles.stageButtonIcon,
                                isSelected: stageSizeMode === STAGE_SIZE_MODES.hidden,
                                title: props.intl.formatMessage(messages.hideStageMessage)
                            },
                            {
                                handleClick: onSetStageSmall,
                                icon: smallStageIcon,
                                iconClassName: styles.stageButtonIcon,
                                isSelected: stageSizeMode === STAGE_SIZE_MODES.small,
                                title: props.intl.formatMessage(messages.smallStageSizeMessage)
                            },
                            ...(showFixedLargeSize ? [
                                {
                                    handleClick: onSetStageLarge,
                                    icon: largeStageIcon,
                                    iconClassName: styles.stageButtonIcon,
                                    isSelected: stageSizeMode === STAGE_SIZE_MODES.large,
                                    title: props.intl.formatMessage(messages.largeStageSizeMessage)
                                }
                            ] : []),
                            {
                                handleClick: onSetStageFull,
                                icon: showFixedLargeSize ? fullStageIcon : largeStageIcon,
                                iconClassName: styles.stageButtonIcon,
                                isSelected: stageSizeMode === STAGE_SIZE_MODES.full,
                                title: props.intl.formatMessage(messages.fullStageSizeMessage)
                            }
                        ]}
                    />
                </div>
            );
        header = (
            <Box
                className={classNames(styles.stageHeaderWrapper, {
                    [styles.docked]: isDocked,
                    [styles.player]: isPlayerOnly
                })}
                onClick={releasePointerFocus}
                onContextMenu={releasePointerFocus}
                // + 2 px because the stage will have 2 pixels of border around it
                style={{
                    minWidth: isDocked || stageSizeMode === STAGE_SIZE_MODES.hidden ?
                        'auto' :
                        `${(useContainerWidth ? stageContainerWidth : stageDimensions.width) + 2}px`
                }}
            >
                <Box className={styles.stageMenuWrapper}>
                    <Controls
                        vm={vm}
                        isSmall={!isDocked && stageSizeMode === STAGE_SIZE_MODES.small}
                    />
                    <div
                        className={styles.stageSizeRow}
                        key="editor" // addons require the HTML element to be not be re-used by in-editor buttons
                    >
                        {stageControls}
                        <div className={styles.variableManagerButton}>
                            <Button
                                aria-label={props.intl.formatMessage(messages.variableManagerMessage)}
                                className={styles.stageButton}
                                onClick={onOpenVariableManager}
                            >
                                <Database
                                    className={styles.icon}
                                    title={props.intl.formatMessage(messages.variableManagerMessage)}
                                />
                            </Button>
                        </div>
                        <ScreenshotButton
                            vm={vm}
                            buttonClassName={styles.stageButton}
                            buttonIconClassName={styles.icon}
                        />
                        {hideFullscreenButton ? null : <div>
                            <Button
                                aria-label={props.intl.formatMessage(messages.fullScreenMessage)}
                                className={styles.stageButton}
                                onClick={onSetStageFullScreen}
                            >
                                <Maximize
                                    alt={props.intl.formatMessage(messages.fullStageSizeMessage)}
                                    className={styles.icon}
                                    title={props.intl.formatMessage(messages.fullscreenControl)}
                                />
                            </Button>
                        </div>}
                    </div>
                </Box>
            </Box>
        );
    }

    return header;
};

const mapStateToProps = state => ({
    // This is the button's mode, as opposed to the actual current state
    stageSizeMode: state.scratchGui.stageSize.stageSize
});

StageHeaderComponent.propTypes = {
    canUseParentFullScreen: PropTypes.bool,
    hideFullscreenButton: PropTypes.bool,
    isDocked: PropTypes.bool,
    intl: intlShape,
    customStageSize: PropTypes.shape({
        width: PropTypes.number,
        height: PropTypes.number
    }),
    showFixedLargeSize: PropTypes.bool,
    isFullScreen: PropTypes.bool.isRequired,
    isPlayerOnly: PropTypes.bool.isRequired,
    onKeyPress: PropTypes.func.isRequired,
    onSetStageFullScreen: PropTypes.func.isRequired,
    onSetStageUnFullScreen: PropTypes.func.isRequired,
    onSetStageLarge: PropTypes.func.isRequired,
    onSetStageSmall: PropTypes.func.isRequired,
    onSetStageFull: PropTypes.func.isRequired,
    onSetStageHidden: PropTypes.func,
    onOpenVariableManager: PropTypes.func,
    onOpenSettings: PropTypes.func.isRequired,
    isEmbedded: PropTypes.bool.isRequired,
    stageContainerWidth: PropTypes.number,
    stageSize: PropTypes.oneOf(Object.keys(STAGE_DISPLAY_SIZES)),
    stageSizeMode: PropTypes.oneOf(Object.keys(STAGE_SIZE_MODES)),
    vm: PropTypes.instanceOf(VM).isRequired
};

StageHeaderComponent.defaultProps = {
    stageSizeMode: STAGE_SIZE_MODES.large
};

export default injectIntl(connect(
    mapStateToProps
)(StageHeaderComponent));

export {StageHeaderComponent};
