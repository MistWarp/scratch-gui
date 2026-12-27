import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useMemo, useState} from 'react';
import {injectIntl, intlShape} from 'react-intl';
import {connect} from 'react-redux';
import MediaQuery from 'react-responsive';
import VM from 'scratch-vm';

import Loader from '../loader/loader.jsx';
import Box from '../box/box.jsx';
import ChatDock from '../mw-chat/chat-dock.jsx';
import PanelErrorBoundary from '../panel-error-boundary/panel-error-boundary.jsx';
import {closeChat} from '../../lib/originchats/chat-ui.js';
import {closeRoturLoginModal} from '../../reducers/modals.js';
import {STAGE_SIZE_MODES} from '../../lib/constants/layout-constants';
import {getStageDimensions, resolveStageSize} from '../../lib/utils/screen';
import {Theme} from '../../lib/themes';
import {CODE_MODE} from '../../reducers/editor-tab';
import {setStageSize} from '../../reducers/stage-size';
import {getPageMinHeight, getStagePanelStyle, getUnconstrainedEditorWidth} from '../../modules/editor-layout';

import LockedEditorFrame from '../../containers/locked-editor-frame.jsx';
import {lockedEditor, lockedGuest} from '../../lib/locked-editor.js';
import useLockedEditor from '../../lib/use-locked-editor.js';
import StarterGuide from './starter-guide.jsx';
import EditorPane from './editor-pane.jsx';
import IsolatedPanel from './isolated-panel.jsx';
import GuiWindows from './gui-windows.jsx';
import PlayerPage from './player-page.jsx';
import EditorOverlays from './editor-overlays.jsx';
import AssetLibraryWindows from './asset-library-windows.jsx';
import BlocksWorkspace from './blocks-workspace.jsx';
import StagePanelResizer from './stage-panel-resizer.jsx';
import StagePanel from './stage-panel.jsx';
import useAddonEnabled from './use-addon-enabled.js';
import useStagePanelLayout from './use-stage-panel-layout.js';
import useMobileEditorView from './use-mobile-editor-view.js';
import useEditorViewportHeight from './use-editor-viewport-height.js';
import usePlayerStageWidth from './use-player-stage-width.js';
import usePreloadEditorWindowsWhenIdle from './use-preload-editor-windows.js';
import useShortcutCallbacks from './use-shortcut-callbacks.js';
import useWorkspacePinch from './use-workspace-pinch.js';
import styles from './gui.css';
import {getGuiComponents} from './gui-components';

const handleCloseChat = () => closeChat();

const GUIComponent = props => {
    const {
        MenuBar,
        DragLayer,
        ExtensionLibrary
    } = getGuiComponents();
    const {
        arrangement,
        editorWrapperRef,
        handleStagePanelResizeDoubleClick,
        handleStagePanelResizeKeyDown,
        handleStagePanelResizePointerDown,
        isStageHidden,
        stageAndTargetWrapperRef,
        stageContainerWidth,
        stagePanelWidth
    } = useStagePanelLayout({
        customStageSize: props.customStageSize,
        isFullScreen: props.isFullScreen,
        isPlayerOnly: props.isPlayerOnly,
        isStageElsewhere: props.editorMode === CODE_MODE && !props.isFullScreen,
        onSetStageSize: props.onSetStageSize,
        stageSizeMode: props.stageSizeMode,
        stageSizeRequestId: props.stageSizeRequestId
    });
    const isMobileEditor = arrangement === 'phone' && isStageHidden;
    const isStacked = arrangement === 'stacked';
    const isStageFirst = useAddonEnabled('editor-stage-left');
    const {handleSelectMobileTab, handleSelectMobileView, mobileEditorView} = useMobileEditorView({
        isMobileEditor,
        onActivateTab: props.onActivateTab
    });
    const playerStageWidth = usePlayerStageWidth(props.isPlayerOnly, props.customStageSize);
    const viewportHeight = useEditorViewportHeight(props.isPlayerOnly);
    useWorkspacePinch(props.isPlayerOnly);

    const {
        accountNavOpen,
        activeTabIndex,
        alertsVisible,
        basePath,
        backdropLibraryVisible,
        backpackHost,
        backpackVisible,
        blocksId,
        blocksTabVisible,
        paletteBesideCode,
        canChangeLanguage,
        canChangeTheme,
        canEditTitle,
        canManageFiles,
        canSave,
        canUseCloud,
        children,
        connectionModalVisible,
        costumeLibraryVisible,
        soundLibraryVisible,
        spriteLibraryVisible,
        costumesTabVisible,
        customStageSize,
        editorMode,
        enableCommunity,
        intl,
        extensionLibraryVisible,
        isCreating,
        isEmbedded,
        isFullScreen,
        isPlayerOnly,
        isRtl,
        isStudent,
        isWindowFullScreen,
        isTelemetryEnabled,
        loading,
        logo,
        onClickAbout,
        onClickAccountNav,
        onCloseAccountNav,
        onClickAddonSettings,
        onClickDesktopSettings,
        onClickNewWindow,
        onClickPackager,
        onLogOut,
        onOpenExtensionLibrary,
        onOpenExtensionManagerModal,
        onOpenRegistration,
        onToggleLoginOpen,
        onActivateBlocksTab,
        onActivateTab,
        onExtensionButtonClick,
        onOpenCustomExtensionModal,
        onProjectTelemetryEvent,
        onRequestCloseBackdropLibrary,
        onRequestCloseCostumeLibrary,
        onRequestCloseExtensionLibrary,
        onRequestCloseSoundLibrary,
        onRequestCloseSpriteLibrary,
        onRequestCloseTelemetryModal,
        onSetStageSize: _onSetStageSize,
        onSetFullScreen: _onSetFullScreen,
        onShowPrivacyPolicy,
        onStartSelectingFileUpload,
        onTelemetryModalCancel,
        onTelemetryModalOptIn,
        onTelemetryModalOptOut,
        securityManager,
        showOpenFilePicker,
        showSaveFilePicker,
        soundsTabVisible,
        soundRecorderVisible,
        stageSizeMode,
        stageSizeRequestId,
        targetIsStage,
        telemetryModalVisible,
        theme,
        usernameModalVisible,
        settingsModalVisible,
        customExtensionModalVisible,
        fontsModalVisible,
        assetsModalVisible,
        projectMetadataModalVisible,
        unknownPlatformModalVisible,
        invalidProjectModalVisible,
        gitModalVisible,
        roturLoginModalVisible,
        onRequestCloseRoturLogin,
        onClosePanel,
        vm,
        dispatch,
        ...componentProps
    } = props;
    const codeMode = editorMode === CODE_MODE;
    const isLockedGuest = Boolean(lockedGuest());
    const {direct, phase: lockedPhase} = useLockedEditor(vm);
    const showLoader = !isLockedGuest && (!isPlayerOnly || direct) &&
        !(direct && lockedPhase === 'stopped') &&
        (loading || isCreating || (direct && lockedPhase === 'starting'));
    usePreloadEditorWindowsWhenIdle(isPlayerOnly || direct || loading);
    const [lockedFrameSlot, setLockedFrameSlot] = useState(null);
    useShortcutCallbacks(
        children ? null : onStartSelectingFileUpload,
        children ? null : onClickPackager
    );
    const unconstrainedWidth = useMemo(
        () => getUnconstrainedEditorWidth(customStageSize.width),
        [customStageSize.width]
    );
    const pageStyle = useMemo(
        () => ({minHeight: getPageMinHeight(arrangement, viewportHeight)}),
        [arrangement, viewportHeight]
    );
    const stagePanelStyle = useMemo(
        () => (isStacked ? null : getStagePanelStyle(stagePanelWidth, isStageHidden)),
        [isStacked, stagePanelWidth, isStageHidden]
    );
    if (children) {
        return <Box {...componentProps}>{children}</Box>;
    }

    const windows = (
        <GuiWindows
            assetsModalVisible={assetsModalVisible}
            customExtensionModalVisible={customExtensionModalVisible}
            fontsModalVisible={fontsModalVisible}
            gitModalVisible={gitModalVisible}
            invalidProjectModalVisible={invalidProjectModalVisible}
            isEmbedded={isEmbedded}
            isPlayerOnly={isPlayerOnly}
            isRtl={isRtl}
            projectMetadataModalVisible={projectMetadataModalVisible}
            roturLoginModalVisible={roturLoginModalVisible}
            securityManager={securityManager}
            settingsModalVisible={settingsModalVisible}
            unknownPlatformModalVisible={unknownPlatformModalVisible}
            usernameModalVisible={usernameModalVisible}
            onClickAddonSettings={onClickAddonSettings}
            onClosePanel={onClosePanel}
            onRequestCloseRoturLogin={onRequestCloseRoturLogin}
        />
    );

    const page = (<MediaQuery minWidth={unconstrainedWidth}>{isUnconstrained => {
        const stageSize = resolveStageSize(
            stageSizeMode === STAGE_SIZE_MODES.hidden ? STAGE_SIZE_MODES.small : stageSizeMode,
            isUnconstrained
        );

        if (isPlayerOnly && direct) {
            const size = getStageDimensions(STAGE_SIZE_MODES.full, customStageSize, false, playerStageWidth);
            return (
                <React.Fragment>
                    <div
                        className={styles.playerFrameSlot}
                        ref={setLockedFrameSlot}
                        style={{width: size.width + 2, height: size.height + 46}}
                    />
                    {windows}
                </React.Fragment>
            );
        }

        return isPlayerOnly ? (
            <PlayerPage
                alertsVisible={alertsVisible}
                isEmbedded={isEmbedded}
                isFullScreen={isFullScreen}
                isRtl={isRtl}
                isWindowFullScreen={isWindowFullScreen}
                loading={loading}
                stageContainerWidth={playerStageWidth}
                vm={vm}
            >
                {windows}
            </PlayerPage>
        ) : (
            <React.Suspense fallback={showLoader || isLockedGuest ? null : <Loader isFullScreen />}>
                <Box
                    className={styles.pageWrapper}
                    data-editor-arrangement={arrangement}
                    data-mobile-editor={isMobileEditor ? 'true' : null}
                    dir={isRtl ? 'rtl' : 'ltr'}
                    style={pageStyle}
                    {...componentProps}
                >
                    {windows}
                    <EditorOverlays
                        alertsVisible={alertsVisible}
                        connectionModalVisible={connectionModalVisible}
                        isRtl={isRtl}
                        isTelemetryEnabled={isTelemetryEnabled}
                        telemetryModalVisible={telemetryModalVisible}
                        vm={vm}
                        onClickDesktopSettings={onClickDesktopSettings}
                        onClosePanel={onClosePanel}
                        onRequestCloseTelemetryModal={onRequestCloseTelemetryModal}
                        onShowPrivacyPolicy={onShowPrivacyPolicy}
                        onTelemetryModalCancel={onTelemetryModalCancel}
                        onTelemetryModalOptIn={onTelemetryModalOptIn}
                        onTelemetryModalOptOut={onTelemetryModalOptOut}
                    />
                    <AssetLibraryWindows
                        backdropLibraryVisible={backdropLibraryVisible}
                        costumeLibraryVisible={costumeLibraryVisible}
                        soundLibraryVisible={soundLibraryVisible && !soundsTabVisible}
                        soundRecorderVisible={soundRecorderVisible}
                        spriteLibraryVisible={spriteLibraryVisible}
                        vm={vm}
                        onActivateBlocksTab={onActivateBlocksTab}
                        onRequestCloseBackdropLibrary={onRequestCloseBackdropLibrary}
                        onRequestCloseCostumeLibrary={onRequestCloseCostumeLibrary}
                        onRequestCloseSoundLibrary={onRequestCloseSoundLibrary}
                        onRequestCloseSpriteLibrary={onRequestCloseSpriteLibrary}
                    />
                    <PanelErrorBoundary
                        closable={false}
                        name="Menu bar"
                        variant="inline"
                    >
                        <MenuBar
                            accountNavOpen={accountNavOpen}
                            canChangeLanguage={canChangeLanguage}
                            canChangeTheme={canChangeTheme}
                            canEditTitle={canEditTitle}
                            canManageFiles={canManageFiles}
                            className={styles.menuBarPosition}
                            enableCommunity={enableCommunity}
                            isMobileEditor={isMobileEditor}
                            logo={logo}
                            showOpenFilePicker={showOpenFilePicker}
                            showSaveFilePicker={showSaveFilePicker}
                            onClickAbout={onClickAbout}
                            onClickAccountNav={onClickAccountNav}
                            onClickAddonSettings={onClickAddonSettings}
                            onClickDesktopSettings={onClickDesktopSettings}
                            onClickNewWindow={onClickNewWindow}
                            onClickPackager={onClickPackager}
                            onCloseAccountNav={onCloseAccountNav}
                            onLogOut={onLogOut}
                            onOpenExtensionLibrary={onOpenExtensionLibrary}
                            onOpenExtensionManagerModal={onOpenExtensionManagerModal}
                            onOpenRegistration={onOpenRegistration}
                            onProjectTelemetryEvent={onProjectTelemetryEvent}
                            onStartSelectingFileUpload={onStartSelectingFileUpload}
                            onToggleLoginOpen={onToggleLoginOpen}
                        />
                    </PanelErrorBoundary>
                    {isLockedGuest || (direct ? lockedPhase !== 'open' : lockedPhase !== 'off') ? null : (
                        <StarterGuide
                            vm={vm}
                            onImport={onStartSelectingFileUpload}
                        />
                    )}
                    <Box className={styles.bodyWrapper}>
                        <Box
                            className={classNames(styles.flexWrapper, {
                                [styles.stacked]: isStacked,
                                [styles.stageFirst]: isStageFirst,
                                [styles.locked]: lockedPhase !== 'off'
                            })}
                        >
                            {isLockedGuest ? null : (
                                <div
                                    className={styles.lockedFrameSlot}
                                    ref={setLockedFrameSlot}
                                />
                            )}
                            {direct ? null : <EditorPane
                                activeTabIndex={activeTabIndex}
                                backpackHost={backpackHost}
                                backpackVisible={backpackVisible && lockedPhase === 'off'}
                                blocksPanel={
                                    <BlocksWorkspace
                                        basePath={basePath}
                                        blocksId={blocksId}
                                        canUseCloud={canUseCloud}
                                        isVisible={(blocksTabVisible || paletteBesideCode) &&
                                            !(codeMode && isMobileEditor)}
                                        stageSize={stageSize}
                                        theme={theme}
                                        vm={vm}
                                        onExtensionButtonClick={onExtensionButtonClick}
                                        onOpenCustomExtensionModal={onOpenCustomExtensionModal}
                                        onOpenFile={onStartSelectingFileUpload}
                                    />
                                }
                                codeMode={codeMode}
                                costumesTabVisible={costumesTabVisible}
                                customStageSize={customStageSize}
                                isFullScreen={isFullScreen}
                                isMobileEditor={isMobileEditor}
                                isRtl={isRtl}
                                mobileEditorView={mobileEditorView}
                                paletteBesideCode={paletteBesideCode}
                                paneRef={editorWrapperRef}
                                soundsTabVisible={soundsTabVisible}
                                stageSize={stageSize}
                                targetIsStage={targetIsStage}
                                vm={vm}
                                onActivateTab={onActivateTab}
                                onSelectMobileTab={handleSelectMobileTab}
                                onSelectMobileView={handleSelectMobileView}
                            />}
                            {isMobileEditor || direct ? null : (
                                <React.Fragment>
                                    {codeMode && !isFullScreen ? null : (
                                        <StagePanelResizer
                                            isStacked={isStacked}
                                            onDoubleClick={handleStagePanelResizeDoubleClick}
                                            onKeyDown={handleStagePanelResizeKeyDown}
                                            onPointerDown={handleStagePanelResizePointerDown}
                                        />
                                    )}
                                    <StagePanel
                                        isCodeMode={codeMode}
                                        isFullScreen={isFullScreen}
                                        isRtl={isRtl}
                                        isStacked={isStacked}
                                        isStageHidden={isStageHidden}
                                        panelRef={stageAndTargetWrapperRef}
                                        panelStyle={stagePanelStyle}
                                        stageContainerWidth={stageContainerWidth}
                                        stageSize={stageSize}
                                        vm={vm}
                                    />
                                </React.Fragment>
                            )}
                        </Box>
                        {isStudent || isLockedGuest ? null : (
                            <IsolatedPanel
                                name="Chat"
                                onClose={handleCloseChat}
                            >
                                <ChatDock />
                            </IsolatedPanel>
                        )}
                    </Box>
                    {extensionLibraryVisible ? (
                        <IsolatedPanel
                            name="Extension library"
                            onClose={onRequestCloseExtensionLibrary}
                        >
                            <ExtensionLibrary
                                vm={vm}
                                visible={extensionLibraryVisible}
                                onRequestClose={onRequestCloseExtensionLibrary}
                                onOpenCustomExtensionModal={onOpenCustomExtensionModal}
                            />
                        </IsolatedPanel>
                    ) : null}
                    <DragLayer />
                </Box>
            </React.Suspense>
        );
    }}</MediaQuery>);

    return (
        <React.Fragment>
            {showLoader ? (
                <Loader
                    isFullScreen
                    editor={direct ? lockedEditor(vm) : null}
                    messageId={isCreating && !loading ? 'gui.loader.creating' : 'gui.loader.headline'}
                />
            ) : null}
            {page}
            {isLockedGuest ? null : (
                <LockedEditorFrame
                    fullScreen={isFullScreen}
                    isPlayerOnly={isPlayerOnly}
                    slot={lockedFrameSlot}
                />
            )}
        </React.Fragment>
    );
};

GUIComponent.propTypes = {
    accountNavOpen: PropTypes.bool,
    activeTabIndex: PropTypes.number,
    alertsVisible: PropTypes.bool,
    connectionModalVisible: PropTypes.bool,
    dispatch: PropTypes.func,
    isTelemetryEnabled: PropTypes.bool,
    onClickAbout: PropTypes.oneOfType([
        PropTypes.func,
        PropTypes.arrayOf(
            PropTypes.shape({
                title: PropTypes.string,
                onClick: PropTypes.func
            })
        )
    ]),
    onProjectTelemetryEvent: PropTypes.func,
    backdropLibraryVisible: PropTypes.bool,
    backpackHost: PropTypes.string,
    backpackVisible: PropTypes.bool,
    basePath: PropTypes.string,
    blocksTabVisible: PropTypes.bool,
    paletteBesideCode: PropTypes.bool,
    blocksId: PropTypes.string,
    canChangeLanguage: PropTypes.bool,
    canChangeTheme: PropTypes.bool,
    canEditTitle: PropTypes.bool,
    canManageFiles: PropTypes.bool,
    canSave: PropTypes.bool,
    canUseCloud: PropTypes.bool,
    children: PropTypes.node,
    costumeLibraryVisible: PropTypes.bool,
    soundLibraryVisible: PropTypes.bool,
    spriteLibraryVisible: PropTypes.bool,
    costumesTabVisible: PropTypes.bool,
    customStageSize: PropTypes.shape({
        width: PropTypes.number,
        height: PropTypes.number
    }),
    enableCommunity: PropTypes.bool,
    extensionLibraryVisible: PropTypes.bool,
    intl: intlShape.isRequired,
    isCreating: PropTypes.bool,
    isEmbedded: PropTypes.bool,
    isStudent: PropTypes.bool,
    isFullScreen: PropTypes.bool,
    isPlayerOnly: PropTypes.bool,
    isRtl: PropTypes.bool,
    isWindowFullScreen: PropTypes.bool,
    loading: PropTypes.bool,
    logo: PropTypes.string,
    onActivateBlocksTab: PropTypes.func,
    onActivateTab: PropTypes.func,
    onClickAccountNav: PropTypes.func,
    onClickAddonSettings: PropTypes.func,
    onClickDesktopSettings: PropTypes.func,
    onClickPackager: PropTypes.func,
    onClickNewWindow: PropTypes.func,
    onCloseAccountNav: PropTypes.func,
    onExtensionButtonClick: PropTypes.func,
    onOpenCustomExtensionModal: PropTypes.func,
    onLogOut: PropTypes.func,
    onOpenExtensionLibrary: PropTypes.func,
    onOpenExtensionManagerModal: PropTypes.func,
    onOpenRegistration: PropTypes.func,
    onRequestCloseBackdropLibrary: PropTypes.func,
    onRequestCloseCostumeLibrary: PropTypes.func,
    onRequestCloseSoundLibrary: PropTypes.func,
    onRequestCloseSpriteLibrary: PropTypes.func,
    onRequestCloseExtensionLibrary: PropTypes.func,
    onRequestCloseTelemetryModal: PropTypes.func,
    onShowPrivacyPolicy: PropTypes.func,
    onStartSelectingFileUpload: PropTypes.func,
    onTabSelect: PropTypes.func,
    onTelemetryModalCancel: PropTypes.func,
    onTelemetryModalOptIn: PropTypes.func,
    onTelemetryModalOptOut: PropTypes.func,
    onToggleLoginOpen: PropTypes.func,
    onSetStageSize: PropTypes.func,
    onSetFullScreen: PropTypes.func,
    securityManager: PropTypes.shape({}),
    showOpenFilePicker: PropTypes.func,
    showSaveFilePicker: PropTypes.func,
    soundsTabVisible: PropTypes.bool,
    stageSizeMode: PropTypes.oneOf(Object.keys(STAGE_SIZE_MODES)),
    stageSizeRequestId: PropTypes.number,
    targetIsStage: PropTypes.bool,
    telemetryModalVisible: PropTypes.bool,
    theme: PropTypes.instanceOf(Theme),
    usernameModalVisible: PropTypes.bool,
    roturLoginModalVisible: PropTypes.bool,
    onRequestCloseRoturLogin: PropTypes.func,
    onClosePanel: PropTypes.func,
    settingsModalVisible: PropTypes.bool,
    customExtensionModalVisible: PropTypes.bool,
    editorMode: PropTypes.string,
    soundRecorderVisible: PropTypes.bool,
    fontsModalVisible: PropTypes.bool,
    assetsModalVisible: PropTypes.bool,
    projectMetadataModalVisible: PropTypes.bool,
    unknownPlatformModalVisible: PropTypes.bool,
    invalidProjectModalVisible: PropTypes.bool,
    gitModalVisible: PropTypes.bool,
    vm: PropTypes.instanceOf(VM).isRequired
};
GUIComponent.defaultProps = {
    backpackHost: null,
    backpackVisible: false,
    basePath: './',
    blocksId: 'original',
    canChangeLanguage: true,
    canChangeTheme: true,
    canEditTitle: false,
    canManageFiles: true,
    canSave: false,
    canUseCloud: false,
    enableCommunity: false,
    isCreating: false,
    loading: false,
    stageSizeMode: STAGE_SIZE_MODES.large
};

const mapStateToProps = state => ({
    isStudent: Boolean(state.scratchGui.rotur && state.scratchGui.rotur.isStudent),
    customStageSize: state.scratchGui.customStageSize,
    isWindowFullScreen: state.scratchGui.tw.isWindowFullScreen,
    blocksId: state.scratchGui.timeTravel.year.toString(),
    stageSizeMode: state.scratchGui.stageSize.stageSize,
    stageSizeRequestId: state.scratchGui.stageSize.requestId,
    theme: state.scratchGui.theme.theme,
    locale: state.locales.locale,
    roturLoginModalVisible: state.scratchGui.modals.roturLoginModal
});

const mapDispatchToProps = dispatch => ({
    onSetStageSize: stageSize => dispatch(setStageSize(stageSize)),
    onRequestCloseRoturLogin: () => dispatch(closeRoturLoginModal()),
    onClosePanel: closeAction => dispatch(closeAction())
});

export {
    GUIComponent
};

export default injectIntl(connect(
    mapStateToProps,
    mapDispatchToProps
)(GUIComponent));
