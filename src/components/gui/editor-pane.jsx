import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import VM from 'scratch-vm';

import Box from '../box/box.jsx';
import DockTabs from '../code-mode/dock-tabs.jsx';
import EditorSearch from '../../containers/editor-search.jsx';
import {BLOCKS_TAB_INDEX, COSTUMES_TAB_INDEX} from '../../reducers/editor-tab';
import EditorTabs from './editor-tabs.jsx';
import MobileEditorNav from './mobile-editor-nav.jsx';
import MobileStagePane from './mobile-stage-pane.jsx';
import MobileStageSample from '../../containers/mobile-stage-sample.jsx';
import CodeWorkbenchSlot from './code-workbench-slot.jsx';
import {MOBILE_EDITOR_VIEWS} from './use-mobile-editor-view.js';
import styles from './gui.css';
import {getGuiComponents} from './gui-components';

const EditorPane = ({
    activeTabIndex,
    backpackHost,
    backpackVisible,
    blocksPanel,
    codeMode,
    costumesTabVisible,
    customStageSize,
    isFullScreen,
    isMobileEditor,
    isRtl,
    mobileEditorView,
    paletteBesideCode,
    paneRef,
    soundsTabVisible,
    stageSize,
    targetIsStage,
    vm,
    onActivateTab,
    onSelectMobileTab,
    onSelectMobileView
}) => {
    const {TargetPane, Backpack} = getGuiComponents();
    const mobileContentHidden = isMobileEditor && mobileEditorView !== MOBILE_EDITOR_VIEWS.editor;
    const paletteOnly = Boolean(codeMode && paletteBesideCode && !isMobileEditor);
    const showBackpack = backpackVisible && !codeMode && !mobileContentHidden &&
        !(isMobileEditor && activeTabIndex === COSTUMES_TAB_INDEX);
    return (
        <Box
            className={styles.editorWrapper}
            ref={paneRef}
        >
            <EditorSearch vm={vm} />
            {isMobileEditor ? (
                <MobileEditorNav
                    activeTabIndex={activeTabIndex}
                    codeMode={codeMode}
                    mobileEditorView={mobileEditorView}
                    targetIsStage={targetIsStage}
                    onSelectTab={onSelectMobileTab}
                    onSelectView={onSelectMobileView}
                />
            ) : null}
            <div
                className={classNames(styles.editorPanes, {
                    [styles.mobileEditorContentHidden]: mobileContentHidden
                })}
            >
                <div className={paletteOnly ? styles.paletteDock : styles.editorTabsHost}>
                    {paletteOnly ? <DockTabs /> : null}
                    <EditorTabs
                        activeTabIndex={codeMode ? BLOCKS_TAB_INDEX : activeTabIndex}
                        costumesTabVisible={costumesTabVisible}
                        isHidden={(codeMode && !paletteOnly) || mobileContentHidden}
                        isPaletteOnly={paletteOnly}
                        isTabListHidden={isMobileEditor || paletteOnly}
                        soundsTabVisible={soundsTabVisible}
                        targetIsStage={targetIsStage}
                        vm={vm}
                        onActivateTab={onActivateTab}
                    >
                        {blocksPanel}
                    </EditorTabs>
                </div>
                {codeMode ? (
                    <CodeWorkbenchSlot
                        canShowBlocks={!isMobileEditor}
                        isHidden={mobileContentHidden}
                    />
                ) : null}
            </div>
            {isMobileEditor && mobileEditorView === MOBILE_EDITOR_VIEWS.sprites ? (
                <Box className={styles.mobileEditorPane}>
                    <TargetPane
                        compactSpriteInfo
                        stageSize={stageSize}
                        vm={vm}
                    />
                </Box>
            ) : null}
            {isMobileEditor && mobileEditorView === MOBILE_EDITOR_VIEWS.stage ? (
                <MobileStagePane
                    customStageSize={customStageSize}
                    isFullScreen={isFullScreen}
                    isRtl={isRtl}
                    vm={vm}
                />
            ) : null}
            {isMobileEditor && !mobileContentHidden && activeTabIndex === COSTUMES_TAB_INDEX ? (
                <MobileStageSample renderer={vm.renderer} />
            ) : null}
            {showBackpack ? <Backpack host={backpackHost} /> : null}
        </Box>
    );
};

EditorPane.propTypes = {
    activeTabIndex: PropTypes.number,
    backpackHost: PropTypes.string,
    backpackVisible: PropTypes.bool,
    blocksPanel: PropTypes.node.isRequired,
    codeMode: PropTypes.bool,
    costumesTabVisible: PropTypes.bool,
    customStageSize: PropTypes.shape({
        width: PropTypes.number,
        height: PropTypes.number
    }),
    isFullScreen: PropTypes.bool,
    isMobileEditor: PropTypes.bool,
    isRtl: PropTypes.bool,
    mobileEditorView: PropTypes.oneOf(Object.values(MOBILE_EDITOR_VIEWS)).isRequired,
    paletteBesideCode: PropTypes.bool,
    paneRef: PropTypes.shape({current: PropTypes.instanceOf(Element)}).isRequired,
    soundsTabVisible: PropTypes.bool,
    stageSize: PropTypes.string.isRequired,
    targetIsStage: PropTypes.bool,
    vm: PropTypes.instanceOf(VM).isRequired,
    onActivateTab: PropTypes.func,
    onSelectMobileTab: PropTypes.func.isRequired,
    onSelectMobileView: PropTypes.func.isRequired
};

export default EditorPane;
