import PropTypes from 'prop-types';
import React, {useRef} from 'react';
import {defineMessages, injectIntl, intlShape} from 'react-intl';
import VM from 'scratch-vm';

import Box from '../box/box.jsx';
import NativeFindBar from '../find-bar/find-bar.jsx';
import NativeSpotlight from '../../containers/spotlight.jsx';
import {BLOCKS_TAB_INDEX, COSTUMES_TAB_INDEX} from '../../reducers/editor-tab';
import EditorTabs from './editor-tabs.jsx';
import MobileEditorNav from './mobile-editor-nav.jsx';
import MobileStagePane from './mobile-stage-pane.jsx';
import CodeWorkbenchSlot from './code-workbench-slot.jsx';
import {MOBILE_EDITOR_VIEWS} from './use-mobile-editor-view.js';
import useCodeSplit, {MAX_SHARE, MIN_SHARE} from './use-code-split.js';
import styles from './gui.css';
import {getGuiComponents} from './gui-components';

const messages = defineMessages({
    resizeBlocks: {
        id: 'mw.codeMode.resizeBlocks',
        defaultMessage: 'Resize blocks. Use left and right arrow keys.',
        description: 'Accessible name of the handle between the code and the blocks shown next to it'
    }
});

const EditorPane = ({
    activeTabIndex,
    backpackHost,
    backpackVisible,
    blocksPanel,
    blocksTabVisible,
    codeMode,
    costumesTabVisible,
    intl,
    isFullScreen,
    isMobileEditor,
    isPlayerOnly,
    isRtl,
    isStageHidden,
    locale,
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
    const panesRef = useRef(null);
    const split = Boolean(codeMode && blocksTabVisible && !isMobileEditor);
    const paletteOnly = Boolean(codeMode && paletteBesideCode && !split && !isMobileEditor);
    const {share, handleKeyDown, handlePointerDown} = useCodeSplit({
        containerRef: panesRef,
        isRtl,
        layout: `${split} ${paletteBesideCode}`
    });
    const showBackpack = backpackVisible && !codeMode && !mobileContentHidden &&
        !(isMobileEditor && activeTabIndex === COSTUMES_TAB_INDEX);
    return (
        <Box
            className={styles.editorWrapper}
            ref={paneRef}
        >
            <NativeFindBar
                activeTabIndex={codeMode ? -1 : activeTabIndex}
                isPlayerOnly={isPlayerOnly}
                locale={locale}
                vm={vm}
            />
            <NativeSpotlight
                blocksEditorVisible={Boolean(blocksTabVisible)}
                isPlayerOnly={isPlayerOnly}
                locale={locale}
                vm={vm}
            />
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
                className={styles.editorPanes}
                ref={panesRef}
            >
                <EditorTabs
                    activeTabIndex={codeMode ? BLOCKS_TAB_INDEX : activeTabIndex}
                    codeShare={split ? share : null}
                    costumesTabVisible={costumesTabVisible}
                    isHidden={(codeMode && !split && !paletteOnly) || mobileContentHidden}
                    isPaletteFolded={split && !paletteBesideCode}
                    isPaletteOnly={paletteOnly}
                    isTabListHidden={isMobileEditor || split || paletteOnly}
                    soundsTabVisible={soundsTabVisible}
                    targetIsStage={targetIsStage}
                    vm={vm}
                    onActivateTab={onActivateTab}
                >
                    {blocksPanel}
                </EditorTabs>
                {split ? (
                    <div
                        aria-label={intl.formatMessage(messages.resizeBlocks)}
                        aria-orientation="vertical"
                        aria-valuemax={Math.round(MAX_SHARE * 100)}
                        aria-valuemin={Math.round(MIN_SHARE * 100)}
                        aria-valuenow={Math.round(share * 100)}
                        className={styles.codeSplitResizer}
                        role="separator"
                        tabIndex={0}
                        onKeyDown={handleKeyDown}
                        onPointerDown={handlePointerDown}
                    />
                ) : null}
                {codeMode ? (
                    <CodeWorkbenchSlot
                        canShowBlocks={!isMobileEditor}
                        isHidden={mobileContentHidden}
                        spritePaneVisible={!isMobileEditor && !isStageHidden}
                    />
                ) : null}
            </div>
            {isMobileEditor && mobileEditorView === MOBILE_EDITOR_VIEWS.sprites ? (
                <Box className={styles.mobileEditorPane}>
                    <TargetPane
                        stageSize={stageSize}
                        vm={vm}
                    />
                </Box>
            ) : null}
            {isMobileEditor && mobileEditorView === MOBILE_EDITOR_VIEWS.stage ? (
                <MobileStagePane
                    isFullScreen={isFullScreen}
                    isRtl={isRtl}
                    vm={vm}
                />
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
    blocksTabVisible: PropTypes.bool,
    codeMode: PropTypes.bool,
    costumesTabVisible: PropTypes.bool,
    intl: intlShape.isRequired,
    isFullScreen: PropTypes.bool,
    isMobileEditor: PropTypes.bool,
    isPlayerOnly: PropTypes.bool,
    isRtl: PropTypes.bool,
    isStageHidden: PropTypes.bool,
    locale: PropTypes.string,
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

export default injectIntl(EditorPane);
