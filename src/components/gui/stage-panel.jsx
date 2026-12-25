import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import VM from 'scratch-vm';

import Box from '../box/box.jsx';
import Inspector from '../code-mode/inspector.jsx';
import StageHeader from '../../containers/stage-header.jsx';
import StageRenderer from '../../containers/stage-renderer.jsx';
import StageWrapper from '../../containers/stage-wrapper.jsx';
import {STAGE_SIZE_MODES} from '../../lib/constants/layout-constants';
import {isRendererSupported} from '../../lib/utils/tw-environment-support-prober.js';
import {fitsCompactSpriteInfo} from '../../modules/editor-layout';
import styles from './gui.css';
import {getGuiComponents} from './gui-components';

const StagePanel = ({
    isCodeMode,
    isFullScreen,
    isRtl,
    isStacked,
    isStageHidden,
    panelRef,
    panelStyle,
    stageContainerWidth,
    stageSize,
    vm
}) => {
    const {TargetPane} = getGuiComponents();
    const hasCompactSpriteInfo = isStacked ||
        (stageSize === STAGE_SIZE_MODES.small && fitsCompactSpriteInfo(stageContainerWidth));
    if (isCodeMode && !isFullScreen) {
        return (
            <Box
                className={classNames(styles.stageAndTargetWrapper, styles.inspectorDock)}
                ref={panelRef}
            >
                <StageRenderer vm={vm} />
                <StageHeader
                    isDocked
                    stageSize={stageSize}
                    vm={vm}
                />
                <Box className={styles.targetWrapper}>
                    <Inspector vm={vm} />
                </Box>
            </Box>
        );
    }
    return (
        <Box
            className={classNames(styles.stageAndTargetWrapper, styles[stageSize], {
                [styles.stageHidden]: isStageHidden
            })}
            ref={panelRef}
            style={panelStyle}
        >
            <StageWrapper
                isFullScreen={isFullScreen}
                isRendererSupported={isRendererSupported()}
                isRtl={isRtl}
                isStageHidden={isStageHidden}
                stageSize={stageSize}
                stageContainerWidth={
                    typeof stageContainerWidth === 'number' ? stageContainerWidth : null
                }
                vm={vm}
            />
            {isStageHidden ? null : (
                <Box className={styles.targetWrapper}>
                    {isCodeMode ? (
                        <Inspector vm={vm} />
                    ) : (
                        <TargetPane
                            compactSpriteInfo={hasCompactSpriteInfo}
                            stageSize={stageSize}
                            vm={vm}
                        />
                    )}
                </Box>
            )}
        </Box>
    );
};

StagePanel.propTypes = {
    isCodeMode: PropTypes.bool,
    isFullScreen: PropTypes.bool,
    isRtl: PropTypes.bool,
    isStacked: PropTypes.bool,
    isStageHidden: PropTypes.bool,
    panelRef: PropTypes.shape({current: PropTypes.instanceOf(Element)}).isRequired,
    panelStyle: PropTypes.shape({
        width: PropTypes.string,
        flexBasis: PropTypes.string,
        flexGrow: PropTypes.number,
        flexShrink: PropTypes.number
    }),
    stageContainerWidth: PropTypes.number,
    stageSize: PropTypes.string.isRequired,
    vm: PropTypes.instanceOf(VM).isRequired
};

export default StagePanel;
