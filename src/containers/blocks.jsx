import bindAll from 'lodash.bindall';
import loadWorkspace from '../lib/mw-load-workspace';
import debounce from 'lodash.debounce';
import defaultsDeep from 'lodash.defaultsdeep';
import makeToolboxXML from '../lib/make-toolbox-xml';
import PropTypes from 'prop-types';
import React from 'react';
import {installBroadcastNames} from '../modules/broadcast-names';
import {installBlockColor} from '../modules/block-color';
import {intlShape, injectIntl, defineMessages} from 'react-intl';
import VMScratchBlocks from '../lib/blocks';
import VM from 'scratch-vm';

import {createReporterValue} from '../modules/reporter-value';
import copyText from '../lib/utils/copy-text';
import styles from '../components/blocks/blocks.css';
import log from '../lib/utils/log.js';
import Prompt from './prompt.jsx';
import BlocksComponent from '../components/blocks/blocks.jsx';
import extensionData from '../lib/libraries/extensions/index.jsx';
import CustomProcedures from './custom-procedures.jsx';
import errorBoundaryHOC from '../lib/components/error-boundary-hoc.jsx';
import {BLOCKS_DEFAULT_SCALE, STAGE_DISPLAY_SIZES} from '../lib/constants/layout-constants';
import DropAreaHOC from '../lib/components/drop-area-hoc.jsx';
import DragConstants from '../lib/constants/drag-constants';
import SettingsStore from '../addons/settings-store-singleton';
import {VANILLA_PALETTE_CHANGED} from '../lib/mw-vanilla-palette';
import {CATEGORY_ORDER_CHANGED, getCategoryOrder} from '../lib/mw-category-order';
import {LoadingState} from '../reducers/project-state';
import installCategoryDrag from '../lib/mw-category-drag';
import {categoryItems, installBlockMenu} from '../lib/extension-dev/workspace-menus.js';
import {isCollaborating} from '../lib/extension-dev/session.js';
import {CAT_BLOCKS_CHANGED} from '../lib/mw-cat-blocks';
import {
    getResizableFlyoutWidth,
    refreshTwoColumnCategories,
    TWO_COLUMN_CATEGORIES_CHANGED
} from '../lib/mw-two-column-categories';
import defineDynamicBlock from '../lib/utils/define-dynamic-block';
import {Theme} from '../lib/themes';
import {injectExtensionBlockTheme, injectExtensionCategoryTheme} from '../lib/themes/blockHelpers';

import {connect} from 'react-redux';
import {updateToolbox} from '../reducers/toolbox';
import {activateColorPicker} from '../reducers/color-picker';
import {
    closeExtensionLibrary,
    openSoundRecorder,
    openConnectionModal,
    openCustomExtensionModal,
    openAssetsModal,
    isAnyModalOpen
} from '../reducers/modals';
import {activateCustomProcedures, deactivateCustomProcedures} from '../reducers/custom-procedures';
import {setConnectionModalExtensionId} from '../reducers/connection-modal';
import {updateMetrics} from '../reducers/workspace-metrics';
import {setScriptLoadProgress} from '../reducers/script-load-progress';
import {isTimeTravel2020} from '../reducers/time-travel';
import downloadBlob from '../lib/utils/download-blob';
import {installImageMenu, loadBlockImages} from '../modules/block-images';
import {showAlertWithTimeout, showStandardAlert} from '../reducers/alerts';

import installSystemClipboardForBlocks from '../lib/mw/system-clipboard.js';
import {initDevInspector} from '../lib/dev-inspector/block-menu.js';

import {
    activateTab,
    CODE_MODE,
    SOUNDS_TAB_INDEX,
    BLOCKS_TAB_INDEX
} from '../reducers/editor-tab';
import {
    dropWorkspaceWaiters,
    setWorkspaceReadyCheck,
    settleWorkspaceWaiters
} from '../lib/code-mode/workspace-ready.js';
import AddonHooks from '../addons/hooks.js';
import LoadScratchBlocksHOC from '../lib/components/tw-load-scratch-blocks-hoc.jsx';
import {offsetToPosition} from '../lib/backpack/code-payload.js';
import installWorkspacePaneGuards from '../lib/workspace-pane-guards.js';
import {acceptsScriptDrop, readScriptDrop} from '../lib/originchats/script-image.js';
import {isStudentSession} from '../lib/rotur/student-flag.js';
import {gentlyRequestPersistentStorage} from '../lib/utils/storage-request.js';
import CollaborationService from '../lib/collaboration/index.js';
import {trackWorkspaceUndo, untrackWorkspaceUndo} from '../lib/undo-history.js';
import {installBlockDragOverflow} from '../modules/block-drawing';
import {spriteUndo} from '../modules/sprite-undo';
import {
    getActiveWorkspace,
    limitBlockKeys,
    setActiveWorkspace,
    setScratchBlocks
} from '../modules/blocks-registry';
import {isPaletteBesideCode} from '../lib/editor-visibility.js';

// TW: Strings we add to scratch-blocks are localized here
const messages = defineMessages({
    hexColor: {
        id: 'color-picker/hex',
        defaultMessage: 'Hex color'
    },
    allSVG: {
        id: 'blocks2image/export_all_to_SVG',
        defaultMessage: 'Export all as SVG'
    },
    allPNG: {
        id: 'blocks2image/export_all_to_PNG',
        defaultMessage: 'Export all as PNG'
    },
    selectedSVG: {
        id: 'blocks2image/export_selected_to_SVG',
        defaultMessage: 'Export block as SVG'
    },
    selectedPNG: {
        id: 'blocks2image/export_selected_to_PNG',
        defaultMessage: 'Export block as PNG'
    },
    renameBroadcast: {
        id: 'rename-broadcasts/RENAME_BROADCAST',
        defaultMessage: 'Rename message'
    },
    renameBroadcastTitle: {
        id: 'rename-broadcasts/RENAME_BROADCAST_MODAL_TITLE',
        defaultMessage: 'Rename Message'
    },
    renameBroadcastQuestion: {
        id: 'rename-broadcasts/RENAME_BROADCAST_TITLE',
        defaultMessage: 'Rename all "{name}" messages to:'
    },
    copy: {
        id: 'copy-reporter/copy-to-clipboard',
        defaultMessage: 'Copy',
        description: 'Copy a block result to the clipboard'
    },
    copyFull: {
        id: 'mw.blocks.copyFull',
        defaultMessage: 'Copy full value',
        description: 'Copy the entire result when only the first part is visible'
    },
    copied: {
        id: 'mw.blocks.copied',
        defaultMessage: 'Copied',
        description: 'Announced when the reporter value is copied'
    },
    copyFailed: {
        id: 'mw.blocks.copyFailed',
        defaultMessage: 'Could not copy the value. Check clipboard permissions.',
        description: 'Clipboard error in a block result'
    },
    PROCEDURES_RETURN: {
        defaultMessage: 'return {v}',
        // eslint-disable-next-line max-len
        description: 'The name of the "return" block from the Custom Reporters extension. {v} is replaced with a slot to insert a value.',
        id: 'tw.blocks.PROCEDURES_RETURN'
    },
    PROCEDURES_TO_REPORTER: {
        defaultMessage: 'Change To Reporter',
        // eslint-disable-next-line max-len
        description: 'Context menu item to change a command-shaped custom block into a reporter. Part of the Custom Reporters extension.',
        id: 'tw.blocks.PROCEDURES_TO_REPORTER'
    },
    PROCEDURES_TO_STATEMENT: {
        defaultMessage: 'Change To Statement',
        // eslint-disable-next-line max-len
        description: 'Context menu item to change a reporter-shaped custom block into a statement/command. Part of the Custom Reporters extension.',
        id: 'tw.blocks.PROCEDURES_TO_STATEMENT'
    },
    PROCEDURES_DOCS: {
        defaultMessage: 'How to use return',
        // eslint-disable-next-line max-len
        description: 'Button in extension list to learn how to use the "return" block from the Custom Reporters extension.',
        id: 'tw.blocks.PROCEDURES_DOCS'
    },
    resetCategoryOrder: {
        defaultMessage: 'Reset category order',
        description: 'Context menu item on the block category list that restores the default category order.',
        id: 'mw.blocks.resetCategoryOrder'
    }
});

// Loads that finish sooner than this never show the script load indicator.
const SCRIPT_LOAD_INDICATOR_DELAY_MS = 400;

const addFunctionListener = (object, property, callback) => {
    const oldFn = object[property];
    object[property] = function (...args) {
        const result = oldFn.apply(this, args);
        callback.apply(this, result);
        return result;
    };
};

const DroppableBlocks = DropAreaHOC([
    DragConstants.BACKPACK_CODE
])(BlocksComponent);

class Blocks extends React.Component {
    constructor (props) {
        super(props);
        this.ScratchBlocks = VMScratchBlocks(props.vm, false);

        window.ScratchBlocks = this.ScratchBlocks;
        setScratchBlocks(this.ScratchBlocks);
        AddonHooks.blockly = this.ScratchBlocks;

        installSystemClipboardForBlocks(this.ScratchBlocks, props.vm, props.onShowImportError);
        initDevInspector(props.vm, this.ScratchBlocks);

        bindAll(this, [
            'attachVM',
            'detachVM',
            'getToolboxXML',
            'handleCategorySelected',
            'handleConnectionModalStart',
            'handleDrop',
            'handleScriptDragOver',
            'handleScriptDrop',
            'placeCode',
            'handleExtensionsChanged',
            'handleStatusButtonUpdate',
            'handleOpenSoundRecorder',
            'handlePromptStart',
            'handlePromptCallback',
            'handlePromptClose',
            'handleCustomProceduresClose',
            'onScriptGlowOn',
            'onScriptGlowOff',
            'onBlockGlowOn',
            'onBlockGlowOff',
            'handleMonitorsUpdate',
            'handleExtensionAdded',
            'handleBlocksInfoUpdate',
            'handleExtensionReloaded',
            'onTargetsUpdate',
            'onVisualReport',
            'onWorkspaceUpdate',
            'handleUndoableEdit',
            'handleScriptLoadProgress',
            'onWorkspaceMetricsChange',
            'setBlocks',
            'setPaletteResizer',
            'setLocale',
            'isWorkspaceReady'
        ]);
        this.ScratchBlocks.prompt = this.handlePromptStart;
        this.ScratchBlocks.statusButtonCallback = this.handleConnectionModalStart;
        this.ScratchBlocks.recordSoundCallback = this.handleOpenSoundRecorder;

        this.handlePaletteResizePointerDown = this.handlePaletteResizePointerDown.bind(this);
        this.handlePaletteResizePointerMove = this.handlePaletteResizePointerMove.bind(this);
        this.handlePaletteResizePointerUp = this.handlePaletteResizePointerUp.bind(this);
        this.setFlyoutWidth = this.setFlyoutWidth.bind(this);

        this.handleAddonSettingChanged = this.handleAddonSettingChanged.bind(this);
        this.handleToolboxPreferenceChanged = this.handleToolboxPreferenceChanged.bind(this);
        this.handleCatBlocksChanged = this.handleCatBlocksChanged.bind(this);
        this.handleTwoColumnCategoriesChanged = this.handleTwoColumnCategoriesChanged.bind(this);
        this.applyPaletteResizeEnabledState = this.applyPaletteResizeEnabledState.bind(this);
        this.updateBlockColors = this.updateBlockColors.bind(this);

        this.state = {
            prompt: null,
            flyoutWidth: null,
            paletteResizeEnabled: !SettingsStore.getAddonEnabled('hide-flyout')
        };

        this.paletteResizeSession = null;
        this.paletteResizeRaf = null;

        this.onTargetsUpdate = debounce(this.onTargetsUpdate, 100);
        this.onWorkspaceMetricsChange = debounce(this.onWorkspaceMetricsChange, 100);
        this.toolboxUpdateQueue = [];
        this.deferredWorkspaceLoad = null;
        this.toolboxStateUpdateTimeout = null;
        this.workspaceVisibilityRaf = null;
        this.workspaceLoadSeq = 0;
        this.inCodeMode = false;
        this.lastWorkspaceTarget = null;
    }
    componentDidMount () {
        SettingsStore.addEventListener('setting-changed', this.handleAddonSettingChanged);
        window.addEventListener(VANILLA_PALETTE_CHANGED, this.handleToolboxPreferenceChanged);
        window.addEventListener(CATEGORY_ORDER_CHANGED, this.handleToolboxPreferenceChanged);
        window.addEventListener(CAT_BLOCKS_CHANGED, this.handleCatBlocksChanged);
        window.addEventListener(TWO_COLUMN_CATEGORIES_CHANGED, this.handleTwoColumnCategoriesChanged);

        this.ScratchBlocks = VMScratchBlocks(this.props.vm, this.props.useCatBlocks);
        this.ScratchBlocks.prompt = this.handlePromptStart;
        this.ScratchBlocks.statusButtonCallback = this.handleConnectionModalStart;
        this.ScratchBlocks.recordSoundCallback = this.handleOpenSoundRecorder;

        installSystemClipboardForBlocks(this.ScratchBlocks, this.props.vm, this.props.onShowImportError);

        this.ScratchBlocks.FieldColourSlider.activateEyedropper_ = this.props.onActivateColorPicker;
        installBlockColor(this.ScratchBlocks,
            () => this.props.intl.formatMessage(messages.hexColor), styles.blockColor);
        this.ScratchBlocks.Procedures.externalProcedureDefCallback = this.props.onActivateCustomProcedures;
        this.ScratchBlocks.ScratchMsgs.setLocale(this.props.locale);

        const Msg = this.ScratchBlocks.Msg;
        Msg.PROCEDURES_RETURN = this.props.intl.formatMessage(messages.PROCEDURES_RETURN, {
            v: '%1'
        });
        Msg.PROCEDURES_TO_REPORTER = this.props.intl.formatMessage(messages.PROCEDURES_TO_REPORTER);
        Msg.PROCEDURES_TO_STATEMENT = this.props.intl.formatMessage(messages.PROCEDURES_TO_STATEMENT);
        Msg.PROCEDURES_DOCS = this.props.intl.formatMessage(messages.PROCEDURES_DOCS);

        const workspaceConfig = defaultsDeep({},
            this.props.options,
            {
                rtl: this.props.isRtl,
                toolbox: this.props.toolboxXML,
                colours: this.props.theme.getBlockColors(),
                grid: {
                    colour: this.props.theme.getBlockColors().gridColor
                },
                maxInstances: {
                    test: 10
                },
                oneBasedIndex: true,
                comments: true,
                sounds: SettingsStore.getAddonEnabled('editor-sounds')
            },
            Blocks.defaultOptions
        );
        
        limitBlockKeys(this.ScratchBlocks, () => this.props.editorMode !== CODE_MODE);
        this.workspace = this.ScratchBlocks.inject(this.blocks, workspaceConfig);
        installImageMenu(this.ScratchBlocks, this.workspace, {
            label: (selected, format) => this.props.intl.formatMessage(
                messages[`${selected ? 'selected' : 'all'}${format.toUpperCase()}`]
            ),
            save: async (root, format) => {
                this.props.onImageStatus('blockImagePreparing');
                try {
                    const {blockImage} = await loadBlockImages();
                    const image = await blockImage(root(), format);
                    downloadBlob(`blocks.${format}`, image);
                    this.props.onImageStatus('blockImageReady');
                } catch (error) {
                    log.error(error);
                    this.props.onImageStatus('blockImageError');
                }
            }
        });
        installBroadcastNames(this.ScratchBlocks, this.workspace, {
            runtime: this.props.vm.runtime,
            label: () => this.props.intl.formatMessage(messages.renameBroadcast),
            title: () => this.props.intl.formatMessage(messages.renameBroadcastTitle),
            question: name => this.props.intl.formatMessage(messages.renameBroadcastQuestion, {name})
        });
        this.uninstallCategoryDrag = installCategoryDrag(this.workspace, {
            vm: this.props.vm,
            useProjectOrder: () => this.hasCurrentProject(),
            ScratchBlocks: this.ScratchBlocks,
            getResetLabel: () => this.props.intl.formatMessage(messages.resetCategoryOrder),
            getExtraItems: categoryId => categoryItems(this.getExtensionDevContext(), categoryId)
        });
        installBlockMenu(this.ScratchBlocks, () => this.getExtensionDevContext());
        installWorkspacePaneGuards(this.workspace, this.blocks.ownerDocument);
        installBlockDragOverflow(this.workspace);
        this.blocks.addEventListener('dragover', this.handleScriptDragOver);
        this.blocks.addEventListener('drop', this.handleScriptDrop);
        AddonHooks.blocklyWorkspace = this.workspace;
        setActiveWorkspace(this.workspace);
        trackWorkspaceUndo(this.workspace);

        // Register buttons under new callback keys for creating variables,
        // lists, and procedures from extensions.

        const toolboxWorkspace = this.workspace.getFlyout().getWorkspace();

        try {
            const initialFlyoutWidth = getResizableFlyoutWidth(this.workspace.getFlyout());
            if (typeof initialFlyoutWidth === 'number' && Number.isFinite(initialFlyoutWidth)) {
                if (this.state.paletteResizeEnabled) {
                    this.setFlyoutWidth(initialFlyoutWidth);
                }
            }
        } catch (e) {
            // Ignore; resizing will be unavailable if flyout/toolbox APIs differ.
        }

        const varListButtonCallback = type =>
            (() => this.ScratchBlocks.Variables.createVariable(this.workspace, null, type));
        const procButtonCallback = () => {
            this.ScratchBlocks.Procedures.createProcedureDefCallback_(this.workspace);
        };

        toolboxWorkspace.registerButtonCallback('MAKE_A_VARIABLE', varListButtonCallback(''));
        toolboxWorkspace.registerButtonCallback('MAKE_A_LIST', varListButtonCallback('list'));
        toolboxWorkspace.registerButtonCallback('MAKE_A_PROCEDURE', procButtonCallback);
        toolboxWorkspace.registerButtonCallback('OPEN_ASSETS_MODAL', () => {
            this.props.onOpenAssetsModal();
        });
        toolboxWorkspace.registerButtonCallback('EXTENSION_CALLBACK', block => {
            this.props.vm.handleExtensionButtonPress(block.callbackData_);
        });
        toolboxWorkspace.registerButtonCallback('OPEN_EXTENSION_DOCS', block => {
            const docsURI = block.callbackData_;
            const url = new URL(docsURI);
            if (url.protocol === 'http:' || url.protocol === 'https:') {
                window.open(docsURI, '_blank', 'noopener,noreferrer');
            }
        });

        // Store the xml of the toolbox that is actually rendered.
        // This is used in componentDidUpdate instead of prevProps, because
        // the xml can change while e.g. on the costumes tab.
        this._renderedToolboxXML = this.props.toolboxXML;

        // we actually never want the workspace to enable "refresh toolbox" - this basically re-renders the
        // entire toolbox every time we reset the workspace.  We call updateToolbox as a part of
        // componentDidUpdate so the toolbox will still correctly be updated
        this.setToolboxRefreshEnabled = this.workspace.setToolboxRefreshEnabled.bind(this.workspace);
        this.workspace.setToolboxRefreshEnabled = () => {
            this.setToolboxRefreshEnabled(false);
        };

        // @todo change this when blockly supports UI events
        addFunctionListener(this.workspace, 'translate', this.onWorkspaceMetricsChange);
        addFunctionListener(this.workspace, 'zoom', this.onWorkspaceMetricsChange);

        this.props.vm.setCompilerOptions({
            warpTimer: true
        });

        this.attachVM();
        setWorkspaceReadyCheck(this.isWorkspaceReady);
        if (this.isSuspended(this.props)) this.enterCodeMode();
        // Only update blocks/vm locale when visible to avoid sizing issues
        // If locale changes while not visible it will get handled in didUpdate
        if (this.props.isVisible) {
            this.setLocale();
        }

        // tw: Handle when extensions are added when Blocks isn't mounted
        for (const category of this.props.vm.runtime._blockInfo) {
            this.handleExtensionAdded(category);
        }

        gentlyRequestPersistentStorage();

        setTimeout(() => {
            if (!this.unmounted && this.ScratchBlocks.Field && this.ScratchBlocks.Field.prewarmFontCache) {
                this.ScratchBlocks.Field.prewarmFontCache();
            }
        }, 0);
    }
    shouldComponentUpdate (nextProps, nextState) {
        return (
            this.state.prompt !== nextState.prompt ||
            this.state.flyoutWidth !== nextState.flyoutWidth ||
            this.state.paletteResizeEnabled !== nextState.paletteResizeEnabled ||
            this.props.isVisible !== nextProps.isVisible ||
            this.props.paletteBesideCode !== nextProps.paletteBesideCode ||
            this.props.editorMode !== nextProps.editorMode ||
            this._renderedToolboxXML !== nextProps.toolboxXML ||
            this.props.extensionLibraryVisible !== nextProps.extensionLibraryVisible ||
            this.props.customProceduresVisible !== nextProps.customProceduresVisible ||
            this.props.locale !== nextProps.locale ||
            this.props.anyModalVisible !== nextProps.anyModalVisible ||
            this.props.stageSize !== nextProps.stageSize ||
            this.props.customStageSize !== nextProps.customStageSize ||
            this.props.theme !== nextProps.theme
        );
    }
    componentDidUpdate (prevProps, prevState) {
        // Update block colors when theme changes (check properties, not just reference)
        const prevTheme = prevProps.theme;
        const currentTheme = this.props.theme;
        const themeChanged = !prevTheme ||
            !currentTheme ||
            prevTheme.id !== currentTheme.id ||
            prevTheme.accent !== currentTheme.accent ||
            prevTheme.gui !== currentTheme.gui ||
            prevTheme.blocks !== currentTheme.blocks ||
            prevTheme.menuBarAlign !== currentTheme.menuBarAlign ||
            prevTheme.iconPack !== currentTheme.iconPack ||
            prevTheme.name !== currentTheme.name;

        if (themeChanged) {
            const blocksThemeChanged = !prevTheme || !currentTheme || prevTheme.blocks !== currentTheme.blocks;
            this.updateBlockColors(currentTheme, blocksThemeChanged);
        }

        if (this.props.paletteBesideCode && this.state.flyoutWidth !== prevState.flyoutWidth) {
            this.ScratchBlocks.svgResize(this.workspace);
        }

        // If any modals are open, call hideChaff to close z-indexed field editors
        if (this.props.anyModalVisible && !prevProps.anyModalVisible) {
            this.ScratchBlocks.hideChaff();
        }

        if (prevProps.customProceduresVisible && !this.props.customProceduresVisible &&
            this.props.isVisible && this.workspace) {
            this.workspace.markFocused();
        }

        // Only rerender the toolbox when the blocks are visible and the xml is
        // different from the previously rendered toolbox xml.
        // Do not check against prevProps.toolboxXML because that may not have been rendered.
        if (this.props.isVisible && this.props.toolboxXML !== this._renderedToolboxXML) {
            this.requestToolboxUpdate();
        }

        if (this.props.isVisible === prevProps.isVisible) {
            if (
                this.props.stageSize !== prevProps.stageSize ||
                this.props.customStageSize !== prevProps.customStageSize
            ) {
                // force workspace to redraw for the new stage size
                window.dispatchEvent(new Event('resize'));
            }
            this.applyEditorModeChange(prevProps);
            return;
        }
        // @todo hack to resize blockly manually in case resize happened while hidden
        // @todo hack to reload the workspace due to gui bug #413
        if (this.props.isVisible) { // Scripts tab
            // Set workspace visibility with performance optimization
            if (this.workspace) {
                this.workspace.setVisible(true);
            }
            const localeChanged = prevProps.locale !== this.props.locale ||
                this.props.locale !== this.props.vm.getLocale();
            if (localeChanged) {
                // call setLocale if the locale has changed, or changed while the blocks were hidden.
                // vm.getLocale() will be out of sync if locale was changed while not visible
                this.setLocale();
            } else if (this.props.vm.editingTarget && !this.lastWorkspaceTarget && !this.inCodeMode) {
                this.props.vm.refreshWorkspace();
            } else {
                // Costumes and sounds added or renamed on the other tabs change the default
                // values in the palette, so rebuild the toolbox from the current target.
                const toolboxXML = this.getToolboxXML();
                if (toolboxXML) {
                    this.props.updateToolboxState(toolboxXML);
                }
            }

            // Visibility changes used to resize Blockly up to three times. Refresh
            // and lay it out once, immediately before the next paint.
            window.cancelAnimationFrame(this.workspaceVisibilityRaf);
            this.workspaceVisibilityRaf = window.requestAnimationFrame(() => {
                this.workspaceVisibilityRaf = null;
                if (this.workspace && !this.unmounted && this.props.isVisible) {
                    if (!localeChanged) {
                        this.workspace.refreshToolboxSelection_();
                    }
                    // Hidden tab panels can leave the SVG at zero size. Resize
                    // the drawing surface as well as Blockly's internal layout.
                    this.ScratchBlocks.svgResize(this.workspace);
                    this.settleReadyWaiters();
                }
            });
        } else {
            window.cancelAnimationFrame(this.workspaceVisibilityRaf);
            this.workspaceVisibilityRaf = null;
            this.workspace.setVisible(false);
        }
        this.applyEditorModeChange(prevProps);
    }
    componentWillUnmount () {
        this.props.setScriptLoadProgress(null);
        clearTimeout(this.scriptLoadProgressTimer);
        clearTimeout(this.collabRefreshTimer);
        SettingsStore.removeEventListener('setting-changed', this.handleAddonSettingChanged);
        window.removeEventListener(VANILLA_PALETTE_CHANGED, this.handleToolboxPreferenceChanged);
        window.removeEventListener(CATEGORY_ORDER_CHANGED, this.handleToolboxPreferenceChanged);
        window.removeEventListener(CAT_BLOCKS_CHANGED, this.handleCatBlocksChanged);
        window.removeEventListener(TWO_COLUMN_CATEGORIES_CHANGED, this.handleTwoColumnCategoriesChanged);
        this.keepUndoHistory();
        this.detachVM();
        this.unmounted = true;
        setWorkspaceReadyCheck(null);
        this.blocks.removeEventListener('dragover', this.handleScriptDragOver);
        this.blocks.removeEventListener('drop', this.handleScriptDrop);
        this.cancelDeferredWorkspaceLoad();
        untrackWorkspaceUndo(this.workspace);
        if (this.uninstallCategoryDrag) this.uninstallCategoryDrag();
        clearTimeout(this.flyoutRebuildTimeout);
        if (AddonHooks.blocklyWorkspace === this.workspace) AddonHooks.blocklyWorkspace = null;
        if (getActiveWorkspace() === this.workspace) setActiveWorkspace(null);
        this.workspace.dispose();
        clearTimeout(this.toolboxUpdateTimeout);
        clearTimeout(this.toolboxStateUpdateTimeout);
        window.cancelAnimationFrame(this.workspaceVisibilityRaf);

        // Cancel any pending debounced calls
        this.onTargetsUpdate.cancel();
        this.onWorkspaceMetricsChange.cancel();

        // Clear the flyout blocks so that they can be recreated on mount.
        this.props.vm.clearFlyoutBlocks();

    }
    isSuspended ({editorMode, paletteBesideCode}) {
        return editorMode === CODE_MODE && !paletteBesideCode;
    }
    paletteWidth () {
        const {flyoutWidth} = this.state;
        return 60 + (typeof flyoutWidth === 'number' ? flyoutWidth : 250);
    }
    applyEditorModeChange (prevProps) {
        if (this.isSuspended(this.props) === this.isSuspended(prevProps)) return;
        if (this.isSuspended(this.props)) {
            this.enterCodeMode();
        } else {
            this.leaveCodeMode();
        }
    }
    enterCodeMode () {
        if (this.inCodeMode || !this.workspace) return;
        if (this.ScratchBlocks.Events.fireNow_) this.ScratchBlocks.Events.fireNow_();
        this.cancelDeferredWorkspaceLoad();
        this.workspace.removeChangeListener(this.props.vm.blockListener);
        this.workspace.removeChangeListener(this.handleUndoableEdit);
        this.ScratchBlocks.Events.disable();
        try {
            this.workspace.clear();
        } finally {
            this.ScratchBlocks.Events.enable();
        }
        this.keepUndoHistory();
        this.workspace.clearUndo();
        this.lastWorkspaceTargetId = null;
        this.lastWorkspaceTarget = null;
        this.workspace._mwEditingTargetId = null;
        this.inCodeMode = true;
    }
    leaveCodeMode () {
        if (!this.inCodeMode || !this.workspace) return;
        this.inCodeMode = false;
        this.workspace.addChangeListener(this.props.vm.blockListener);
        this.workspace.addChangeListener(this.handleUndoableEdit);
        this.props.vm.emitWorkspaceUpdate();
    }
    isWorkspaceReady (targetId) {
        return Boolean(
            !this.inCodeMode &&
            this.workspace &&
            this.props.isVisible &&
            targetId &&
            this.lastWorkspaceTargetId === targetId &&
            !this.deferredWorkspaceLoad &&
            !this.workspaceVisibilityRaf
        );
    }
    settleReadyWaiters () {
        if (this.isWorkspaceReady(this.lastWorkspaceTargetId)) {
            settleWorkspaceWaiters(this.lastWorkspaceTargetId);
        }
    }

    setFlyoutWidth (flyoutWidth) {
        if (!this.workspace || !this.workspace.getFlyout || !this.workspace.getToolbox) return;
        if (!this.state.paletteResizeEnabled) return;
        if (!(typeof flyoutWidth === 'number' && Number.isFinite(flyoutWidth))) return;

        const flyout = this.workspace.getFlyout();
        const toolbox = this.workspace.getToolbox && this.workspace.getToolbox();
        if (!flyout || !toolbox) return;

        if (typeof flyout.setWidth === 'function') {
            flyout.setWidth(flyoutWidth);
        }
        if (typeof toolbox.setFlyoutWidth === 'function') {
            toolbox.setFlyoutWidth(flyoutWidth);
        }

        if (this.paletteResizer) {
            this.paletteResizer.style.setProperty('--blocks-palette-width', `${60 + flyoutWidth}px`);
        }

        if (this.state.flyoutWidth !== flyoutWidth) {
            this.setState({flyoutWidth});
        }
        // Recompute Blockly layout.
        this.workspace.resize();
    }

    handlePaletteResizePointerDown (e) {
        if (!this.workspace || !this.workspace.getFlyout || !this.workspace.getToolbox) return;
        if (!this.state.paletteResizeEnabled) return;
        if (typeof e.button !== 'undefined' && e.button !== 0) return;
        e.preventDefault();

        // Capture the pointer so we keep receiving move events even if the cursor
        // leaves the handle.
        if (e.currentTarget &&
            typeof e.currentTarget.setPointerCapture === 'function' &&
            typeof e.pointerId === 'number') {
            try {
                e.currentTarget.setPointerCapture(e.pointerId);
            } catch (err) {
                // Ignore; capture is best-effort.
            }
        }

        const container = this.blocks;
        if (!container || !container.getBoundingClientRect) return;

        const flyout = this.workspace.getFlyout();
        const toolbox = this.workspace.getToolbox && this.workspace.getToolbox();
        if (!flyout || !toolbox) return;

        const startFlyoutWidth = getResizableFlyoutWidth(flyout);
        const rect = container.getBoundingClientRect();

        // In ScratchBlocks this.toolboxPosition exists on the workspace.
        const TOOLBOX_AT_RIGHT = this.ScratchBlocks && this.ScratchBlocks.TOOLBOX_AT_RIGHT;
        const toolboxAtRight = TOOLBOX_AT_RIGHT ? (this.workspace.options.toolboxPosition === TOOLBOX_AT_RIGHT) : false;

        this.paletteResizeSession = {
            startClientX: e.clientX,
            startFlyoutWidth,
            containerLeft: rect.left,
            containerRight: rect.right,
            containerWidth: rect.width,
            toolboxAtRight
        };

        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        const isPointerEvent = typeof e.type === 'string' && e.type.startsWith('pointer');
        if (isPointerEvent) {
            window.addEventListener('pointermove', this.handlePaletteResizePointerMove);
            window.addEventListener('pointerup', this.handlePaletteResizePointerUp);
            window.addEventListener('pointercancel', this.handlePaletteResizePointerUp);
        } else {
            window.addEventListener('mousemove', this.handlePaletteResizePointerMove);
            window.addEventListener('mouseup', this.handlePaletteResizePointerUp);
        }
    }

    handlePaletteResizePointerMove (e) {
        if (!this.paletteResizeSession) return;
        if (!this.state.paletteResizeEnabled) return;
        const {
            containerLeft,
            containerRight,
            containerWidth,
            toolboxAtRight
        } = this.paletteResizeSession;

        const CATEGORY_MENU_WIDTH = 60;
        const MIN_WORKSPACE_WIDTH = 200;
        const MIN_FLYOUT_WIDTH = 160;
        const available = this.props.paletteBesideCode ? window.innerWidth / 2 : containerWidth;
        const maxFlyoutWidth = Math.max(
            MIN_FLYOUT_WIDTH,
            Math.floor(available - CATEGORY_MENU_WIDTH - MIN_WORKSPACE_WIDTH)
        );

        let nextPaletteWidth;
        if (toolboxAtRight) {
            nextPaletteWidth = Math.round(containerRight - e.clientX);
        } else {
            nextPaletteWidth = Math.round(e.clientX - containerLeft);
        }

        let nextFlyoutWidth = nextPaletteWidth - CATEGORY_MENU_WIDTH;
        nextFlyoutWidth = Math.max(
            MIN_FLYOUT_WIDTH,
            Math.min(maxFlyoutWidth, nextFlyoutWidth)
        );

        this.paletteResizeSession.nextFlyoutWidth = nextFlyoutWidth;
        if (this.paletteResizeRaf) return;
        this.paletteResizeRaf = window.requestAnimationFrame(() => {
            this.paletteResizeRaf = null;
            this.applyPaletteResize();
        });
    }

    applyPaletteResize () {
        const session = this.paletteResizeSession;
        if (!session) return;
        const {nextFlyoutWidth, startFlyoutWidth} = session;
        if (!Number.isFinite(nextFlyoutWidth)) return;
        if (Math.round(nextFlyoutWidth) !== Math.round(startFlyoutWidth)) {
            this.setFlyoutWidth(nextFlyoutWidth);
        }
    }

    handlePaletteResizePointerUp () {
        if (this.paletteResizeRaf) {
            window.cancelAnimationFrame(this.paletteResizeRaf);
            this.paletteResizeRaf = null;
            this.applyPaletteResize();
        }
        this.paletteResizeSession = null;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        window.removeEventListener('pointermove', this.handlePaletteResizePointerMove);
        window.removeEventListener('pointerup', this.handlePaletteResizePointerUp);
        window.removeEventListener('pointercancel', this.handlePaletteResizePointerUp);
        window.removeEventListener('mousemove', this.handlePaletteResizePointerMove);
        window.removeEventListener('mouseup', this.handlePaletteResizePointerUp);
    }

    getExtensionDevContext () {
        return {
            vm: this.props.vm,
            intl: this.props.intl,
            dispatch: this.props.extensionDevDispatch,
            collaborating: this.props.isCollaborating,
            readOnly: Boolean(this.workspace && this.workspace.options.readOnly),
            runtimeProblems: this.props.extensionRuntimeProblems || {}
        };
    }

    hasCurrentProject () {
        return !(
            this.props.projectLoadingState === LoadingState.SHOWING_WITHOUT_ID &&
            this.props.isNewDefaultProject &&
            !this.props.hasFileHandle
        );
    }

    handleToolboxPreferenceChanged () {
        const toolboxXML = this.getToolboxXML();
        if (toolboxXML) {
            this.props.updateToolboxState(toolboxXML);
        }
    }

    handleCatBlocksChanged () {
        // Cat hats change block shapes, so rebuild workspace and flyout like the old addon did.
        try {
            this.props.vm.emitWorkspaceUpdate();
        } catch (e) {
            // ignore
        }
        try {
            const workspace = this.ScratchBlocks.getMainWorkspace();
            const flyout = workspace && workspace.getFlyout();
            if (workspace && flyout) {
                this.ScratchBlocks.Events.disable();
                const flyoutWorkspace = flyout.getWorkspace();
                this.ScratchBlocks.Xml.clearWorkspaceAndLoadFromXml(
                    this.ScratchBlocks.Xml.workspaceToDom(flyoutWorkspace),
                    flyoutWorkspace
                );
                if (workspace.getToolbox() && workspace.getToolbox().refreshSelection) {
                    workspace.getToolbox().refreshSelection();
                }
                workspace.toolboxRefreshEnabled_ = true;
                this.ScratchBlocks.Events.enable();
            }
        } catch (e) {
            // ignore
        }
    }

    handleTwoColumnCategoriesChanged () {
        if (this.workspace) refreshTwoColumnCategories(this.workspace);
    }

    handleAddonSettingChanged (e) {
        const detail = e && e.detail;
        if (!detail) return;
        if (detail.addonId !== 'hide-flyout') return;
        if (detail.settingId !== 'enabled') return;

        const nextPaletteResizeEnabled = !SettingsStore.getAddonEnabled('hide-flyout');
        if (this.state.paletteResizeEnabled === nextPaletteResizeEnabled) return;

        this.setState({
            paletteResizeEnabled: nextPaletteResizeEnabled
        }, () => {
            this.applyPaletteResizeEnabledState(nextPaletteResizeEnabled);
        });
    }

    applyPaletteResizeEnabledState (paletteResizeEnabled) {
        if (!this.workspace || !this.workspace.getFlyout || !this.workspace.getToolbox) return;

        // Stop any active drag session immediately.
        this.handlePaletteResizePointerUp();

        const flyout = this.workspace.getFlyout();
        const toolbox = this.workspace.getToolbox && this.workspace.getToolbox();
        if (!flyout || !toolbox) return;

        const CATEGORY_MENU_WIDTH = 60;

        if (paletteResizeEnabled) {
            // Re-sync the current (default) flyout width into our override system.
            const currentWidth = getResizableFlyoutWidth(flyout);
            if (typeof currentWidth === 'number' && Number.isFinite(currentWidth)) {
                this.setFlyoutWidth(currentWidth);
            }
        } else {
            // Clear width overrides so the auto-hiding palette addon can control layout.
            if (typeof flyout.setWidth === 'function') {
                flyout.setWidth(null);
            }

            const flyoutWidth = getResizableFlyoutWidth(flyout);
            if (typeof flyoutWidth === 'number' && Number.isFinite(flyoutWidth)) {
                toolbox.width = CATEGORY_MENU_WIDTH + flyoutWidth;
            }

            if (this.paletteResizer) {
                this.paletteResizer.style.removeProperty('--blocks-palette-width');
            }

            if (this.state.flyoutWidth !== null) {
                this.setState({flyoutWidth: null});
            }

            this.workspace.resize();
        }
    }
    requestToolboxUpdate () {
        clearTimeout(this.toolboxUpdateTimeout);
        this.toolboxUpdateTimeout = setTimeout(() => {
            this.updateToolbox();
        }, 0);
    }
    setLocale () {
        this.ScratchBlocks.ScratchMsgs.setLocale(this.props.locale);
        this.props.vm.setLocale(this.props.locale, this.props.messages)
            .then(() => {
                if (this.unmounted) return;
                this.workspace.getFlyout().setRecyclingEnabled(false);
                this.props.vm.refreshWorkspace();
                this.requestToolboxUpdate();
                this.withToolboxUpdates(() => {
                    this.workspace.getFlyout().setRecyclingEnabled(true);
                });
            });
    }

    updateBlockColors (theme, blocksThemeChanged) {
        if (!this.workspace || !this.ScratchBlocks) return;

        const newColors = theme.getBlockColors();

        try {
            // Try to override the ScratchBlocks color definitions
            if (this.ScratchBlocks.Colours && this.ScratchBlocks.Colours.overrideColours) {
                this.ScratchBlocks.Colours.overrideColours(newColors);
            }

            if (this.ScratchBlocks.Css && this.ScratchBlocks.Css.inject) {
                this.ScratchBlocks.Css.inject(true, this.ScratchBlocks.Css.mediaPath_ || '');
            }

            // Update flyout background constant (Blockly sets this, not CSS)
            const flyout = this.workspace.getFlyout && this.workspace.getFlyout();
            if (flyout && newColors.flyout && typeof flyout.setBackgroundColour_ === 'function') {
                flyout.setBackgroundColour_(newColors.flyout);
            }

            if (blocksThemeChanged && this.workspace.getAllBlocks) {
                const blocks = this.workspace.getAllBlocks();
                blocks.forEach(block => {
                    if (block.updateColour) {
                        block.updateColour();
                    }
                });
            }

            this.recolorFlyoutBlocks();

            // Update workspace-specific colors directly if available
            const workspace = this.workspace;
            if (workspace) {
                // Update workspace background
                const blocksSvg = this.blocks && this.blocks.querySelector('svg.blocklySvg');
                if (blocksSvg && newColors.workspace) {
                    blocksSvg.style.backgroundColor = newColors.workspace;
                }

                // Update grid color if available
                if (newColors.gridColor && workspace.grid_ && workspace.grid_.pattern) {
                    workspace.grid_.pattern.setAttribute('fill', newColors.gridColor);
                }

                // Update scrollbar colors if available
                if (workspace.scrollbar) {
                    const scrollbar = workspace.scrollbar;
                    if (scrollbar.vScroll && scrollbar.vScroll.outerSvg_) {
                        const vSvg = scrollbar.vScroll.outerSvg_;
                        if (vSvg && newColors.scrollbar) {
                            vSvg.style.fill = newColors.scrollbar;
                        }
                    }
                    if (scrollbar.hScroll && scrollbar.hScroll.outerSvg_) {
                        const hSvg = scrollbar.hScroll.outerSvg_;
                        if (hSvg && newColors.scrollbar) {
                            hSvg.style.fill = newColors.scrollbar;
                        }
                    }
                }
            }

            // Update flyout background element (the path element ScratchBlocks creates)
            if (newColors.flyout) {
                const flyoutBackground = document.querySelector(
                    'svg.blocklyFlyout > path.blocklyFlyoutBackground, ' +
                    'svg.blocklyFlyout > rect.blocklyFlyoutBackground'
                );
                if (flyoutBackground) {
                    flyoutBackground.setAttribute('fill', newColors.flyout);
                }
                // Also update the SVG background
                const flyoutSvg = document.querySelector('svg.blocklyFlyout');
                if (flyoutSvg) {
                    flyoutSvg.style.backgroundColor = newColors.flyout;
                }
            }

            // Update toolbox/palette background element
            if (newColors.toolbox) {
                const toolboxBackground = document.querySelector('svg.blocklyToolbox > path.blocklyToolboxBackground');
                if (toolboxBackground) {
                    toolboxBackground.setAttribute('fill', newColors.toolbox);
                }
                const toolboxSvg = document.querySelector('svg.blocklyToolbox');
                if (toolboxSvg) {
                    toolboxSvg.style.backgroundColor = newColors.toolbox;
                }
            }

            // Update toolbox text colors
            if (newColors.toolboxText || newColors.flyoutLabelColor) {
                const textColor = newColors.toolboxText || newColors.flyoutLabelColor;
                const labels = document.querySelectorAll('.blocklyTreeLabel, .blocklyFlyoutLabelText');
                labels.forEach(label => {
                    label.style.fill = textColor;
                });
            }

            // Update separator lines in toolbox
            if (newColors.toolboxText) {
                const separators = document.querySelectorAll('.blocklyTreeSeparator');
                separators.forEach(separator => {
                    separator.style.borderColor = newColors.toolboxText;
                });
            }

            // Update category icons in toolbox
            const categoryIcons = document.querySelectorAll('.blocklyTreeIcon');
            categoryIcons.forEach(icon => {
                const parentRow = icon.closest('.blocklyTreeRow');
                if (parentRow && newColors.toolboxText) {
                    const label = parentRow.querySelector('.blocklyTreeLabel');
                    if (label) {
                        const categoryType = label.getAttribute('data-category');
                        // Get the color for this category
                        let categoryColor;
                        try {
                            categoryColor = this.ScratchBlocks.Colours.categoryTypeToColorMap[categoryType];
                            if (categoryColor) {
                                icon.style.backgroundColor = categoryColor.colorPrimary;
                            }
                        } catch (e) {
                            // Ignore errors getting category colors
                        }
                    }
                }
            });

            this.requestToolboxUpdate();

            setTimeout(() => {
                if (this.workspace && !this.unmounted) {
                    this.workspace.refreshToolboxSelection_();
                    if (typeof this.workspace.markDraggedBlockAsDirty === 'function') {
                        this.workspace.markDraggedBlockAsDirty();
                    }

                    // Update toolbox and flyout elements again after they re-render
                    if (newColors.toolbox) {
                        const toolboxSvg = document.querySelector('svg.blocklyToolbox');
                        const toolboxBackground = document.querySelector(
                            'svg.blocklyToolbox > path.blocklyToolboxBackground'
                        );
                        if (toolboxSvg) {
                            toolboxSvg.style.setProperty('background-color', newColors.toolbox, 'important');
                        }
                        if (toolboxBackground) {
                            toolboxBackground.setAttribute('fill', newColors.toolbox);
                        }
                    }
                    if (newColors.flyout) {
                        const flyoutSvg = document.querySelector('svg.blocklyFlyout');
                        const flyoutBackground = document.querySelector(
                            'svg.blocklyFlyout > rect.blocklyFlyoutBackground, ' +
                            'svg.blocklyFlyout > path.blocklyFlyoutBackground'
                        );
                        if (flyoutSvg) {
                            flyoutSvg.style.setProperty('background-color', newColors.flyout, 'important');
                        }
                        if (flyoutBackground) {
                            flyoutBackground.setAttribute('fill', newColors.flyout);
                        }
                    }
                    if (newColors.toolboxText || newColors.flyoutLabelColor) {
                        const textColor = newColors.toolboxText || newColors.flyoutLabelColor;
                        const labels = document.querySelectorAll('.blocklyTreeLabel, .blocklyFlyoutLabelText');
                        labels.forEach(label => {
                            label.style.setProperty('fill', textColor, 'important');
                        });
                    }
                    if (newColors.scrollbar) {
                        const scrollbarElements = document.querySelectorAll(
                            '.blocklyScrollbarBackground, .blocklyScrollbarThumb'
                        );
                        scrollbarElements.forEach(el => {
                            el.style.setProperty('fill', newColors.scrollbar, 'important');
                        });
                    }
                }
            }, 100);

            // Additional retry to ensure colors stick after all re-renders
            setTimeout(() => {
                if (this.workspace && !this.unmounted) {
                    if (newColors.toolbox) {
                        const toolboxSvg = document.querySelector('svg.blocklyToolbox');
                        const toolboxBackground = document.querySelector(
                            'svg.blocklyToolbox > path.blocklyToolboxBackground'
                        );
                        if (toolboxSvg) {
                            toolboxSvg.style.setProperty('background-color', newColors.toolbox, 'important');
                        }
                        if (toolboxBackground) {
                            toolboxBackground.setAttribute('fill', newColors.toolbox);
                        }
                    }
                    if (newColors.flyout) {
                        const flyoutSvg = document.querySelector('svg.blocklyFlyout');
                        const flyoutBackground = document.querySelector(
                            'svg.blocklyFlyout > rect.blocklyFlyoutBackground, ' +
                            'svg.blocklyFlyout > path.blocklyFlyoutBackground'
                        );
                        if (flyoutSvg) {
                            flyoutSvg.style.setProperty('background-color', newColors.flyout, 'important');
                        }
                        if (flyoutBackground) {
                            flyoutBackground.setAttribute('fill', newColors.flyout);
                        }
                    }
                }
            }, 300);
        } catch (e) {
            console.error('Error updating block colors:', e);
        }
    }

    updateToolbox () {
        this.toolboxUpdateTimeout = false;

        const categoryId = this.workspace.toolbox_.getSelectedCategoryId();
        const offset = this.workspace.toolbox_.getCategoryScrollOffset();
        this.workspace.updateToolbox(this.props.toolboxXML);
        this._renderedToolboxXML = this.props.toolboxXML;

        // In order to catch any changes that mutate the toolbox during "normal runtime"
        // (variable changes/etc), re-enable toolbox refresh.
        // Using the setter function will rerender the entire toolbox which we just rendered.
        this.workspace.toolboxRefreshEnabled_ = true;

        const currentCategoryPos = this.workspace.toolbox_.getCategoryPositionById(categoryId);
        const currentCategoryLen = this.workspace.toolbox_.getCategoryLengthById(categoryId);
        if (offset < currentCategoryLen) {
            this.workspace.toolbox_.setFlyoutScrollPos(currentCategoryPos + offset);
        } else {
            this.workspace.toolbox_.setFlyoutScrollPos(currentCategoryPos);
        }

        this.recolorFlyoutBlocks();

        const queue = this.toolboxUpdateQueue;
        this.toolboxUpdateQueue = [];
        queue.forEach(fn => fn());
    }

    recolorFlyoutBlocks () {
        if (this.flyoutWorkspace && this.flyoutWorkspace.getAllBlocks) {
            const flyoutBlocks = this.flyoutWorkspace.getAllBlocks();
            flyoutBlocks.forEach(block => {
                if (block.updateColour) {
                    block.updateColour();
                }
            });
        }
    }

    withToolboxUpdates (fn) {
        // if there is a queued toolbox update, we need to wait
        if (this.toolboxStateUpdateTimeout || this.toolboxUpdateTimeout) {
            this.toolboxUpdateQueue.push(fn);
        } else {
            fn();
        }
    }

    attachVM () {
        this.workspace.addChangeListener(this.props.vm.blockListener);
        this.workspace.addChangeListener(this.handleUndoableEdit);
        this.flyoutWorkspace = this.workspace
            .getFlyout()
            .getWorkspace();
        this.flyoutWorkspace.addChangeListener(this.props.vm.flyoutBlockListener);
        this.flyoutWorkspace.addChangeListener(this.props.vm.monitorBlockListener);
        this.props.vm.addListener('SCRIPT_GLOW_ON', this.onScriptGlowOn);
        this.props.vm.addListener('SCRIPT_GLOW_OFF', this.onScriptGlowOff);
        this.props.vm.addListener('BLOCK_GLOW_ON', this.onBlockGlowOn);
        this.props.vm.addListener('BLOCK_GLOW_OFF', this.onBlockGlowOff);
        this.props.vm.addListener('VISUAL_REPORT', this.onVisualReport);
        this.props.vm.addListener('workspaceUpdate', this.onWorkspaceUpdate);
        this.props.vm.addListener('targetsUpdate', this.onTargetsUpdate);
        this.props.vm.addListener('MONITORS_UPDATE', this.handleMonitorsUpdate);
        this.props.vm.addListener('EXTENSION_ADDED', this.handleExtensionAdded);
        this.props.vm.addListener('BLOCKSINFO_UPDATE', this.handleBlocksInfoUpdate);
        this.props.vm.runtime.addListener('EXTENSION_RELOADED', this.handleExtensionReloaded);
        this.props.vm.addListener('EXTENSION_REMOVED', this.handleExtensionsChanged);
        this.props.vm.addListener('EXTENSIONS_REORDERED', this.handleExtensionsChanged);
        this.props.vm.addListener('PERIPHERAL_CONNECTED', this.handleStatusButtonUpdate);
        this.props.vm.addListener('PERIPHERAL_DISCONNECTED', this.handleStatusButtonUpdate);
    }
    detachVM () {
        this.props.vm.removeListener('SCRIPT_GLOW_ON', this.onScriptGlowOn);
        this.props.vm.removeListener('SCRIPT_GLOW_OFF', this.onScriptGlowOff);
        this.props.vm.removeListener('BLOCK_GLOW_ON', this.onBlockGlowOn);
        this.props.vm.removeListener('BLOCK_GLOW_OFF', this.onBlockGlowOff);
        this.props.vm.removeListener('VISUAL_REPORT', this.onVisualReport);
        this.props.vm.removeListener('workspaceUpdate', this.onWorkspaceUpdate);
        this.props.vm.removeListener('targetsUpdate', this.onTargetsUpdate);
        this.props.vm.removeListener('MONITORS_UPDATE', this.handleMonitorsUpdate);
        this.props.vm.removeListener('EXTENSION_ADDED', this.handleExtensionAdded);
        this.props.vm.removeListener('BLOCKSINFO_UPDATE', this.handleBlocksInfoUpdate);
        this.props.vm.runtime.removeListener('EXTENSION_RELOADED', this.handleExtensionReloaded);
        this.props.vm.removeListener('EXTENSION_REMOVED', this.handleExtensionsChanged);
        this.props.vm.removeListener('EXTENSIONS_REORDERED', this.handleExtensionsChanged);
        this.props.vm.removeListener('PERIPHERAL_CONNECTED', this.handleStatusButtonUpdate);
        this.props.vm.removeListener('PERIPHERAL_DISCONNECTED', this.handleStatusButtonUpdate);
    }

    updateToolboxBlockValue (id, value) {
        this.withToolboxUpdates(() => {
            const block = this.workspace
                .getFlyout()
                .getWorkspace()
                .getBlockById(id);
            if (block) {
                block.inputList[0].fieldRow[0].setValue(value);
            }
        });
    }

    onTargetsUpdate () {
        if (this.props.vm.editingTarget && this.workspace.getFlyout()) {
            ['glide', 'move', 'set'].forEach(prefix => {
                this.updateToolboxBlockValue(`${prefix}x`, Math.round(this.props.vm.editingTarget.x).toString());
                this.updateToolboxBlockValue(`${prefix}y`, Math.round(this.props.vm.editingTarget.y).toString());
            });
        }
    }
    onWorkspaceMetricsChange () {
        const target = this.props.vm.editingTarget;
        if (target && target.id) {
            this.props.updateMetrics({
                targetID: target.id,
                scrollX: this.workspace.scrollX,
                scrollY: this.workspace.scrollY,
                scale: this.workspace.scale
            });
        }
    }
    // The workspace records glow state by id whether or not the block is
    // rendered, so a script that is offscreen still comes back glowing.
    onScriptGlowOn (data) {
        this.workspace.glowStack(data.id, true);
    }
    onScriptGlowOff (data) {
        this.workspace.glowStack(data.id, false);
    }
    onBlockGlowOn (data) {
        this.workspace.glowBlock(data.id, true);
    }
    onBlockGlowOff (data) {
        this.workspace.glowBlock(data.id, false);
    }
    onVisualReport (data) {
        const block = this.workspace.getBlockById(data.id);
        if (!block) return;
        const {DropDownDiv, Colours} = this.ScratchBlocks;
        const {formatMessage} = this.props.intl;
        DropDownDiv.hideWithoutAnimation();
        DropDownDiv.clearContent();
        DropDownDiv.getContentDiv().appendChild(createReporterValue({
            value: String(data.fullValue ?? data.value),
            label: formatMessage(messages.copy),
            fullLabel: formatMessage(messages.copyFull),
            success: formatMessage(messages.copied),
            failure: formatMessage(messages.copyFailed),
            buttonClass: styles.copyValue,
            copy: copyText
        }));
        DropDownDiv.setColour(Colours.valueReportBackground, Colours.valueReportBorder);
        DropDownDiv.showPositionedByBlock(this.workspace, block);
    }
    getToolboxXML () {
        // Use try/catch because this requires digging pretty deep into the VM
        // Code inside intentionally ignores several error situations (no stage, etc.)
        // Because they would get caught by this try/catch
        try {
            let {editingTarget: target, runtime} = this.props.vm;
            const stage = runtime.getTargetForStage();
            if (!target) target = stage; // If no editingTarget, use the stage

            const stageCostumes = stage.getCostumes();
            const targetCostumes = target.getCostumes();
            const targetSounds = target.getSounds();
            const dynamicBlocksXML = injectExtensionCategoryTheme(
                this.props.vm.runtime.getBlocksXML(target),
                this.props.theme
            );
            const customAssets = runtime.assetManager.assets;
            return makeToolboxXML(false, target.isStage, target.id, dynamicBlocksXML,
                targetCostumes[targetCostumes.length - 1].name,
                stageCostumes[stageCostumes.length - 1].name,
                targetSounds.length > 0 ? targetSounds[targetSounds.length - 1].name : '',
                this.props.theme.getBlockColors(),
                customAssets.length > 0 ? customAssets[0].name : '',
                getCategoryOrder(this.props.vm)
            );
        } catch {
            return null;
        }
    }
    handleUndoableEdit (event) {
        const target = this.props.vm.editingTarget;
        if (target && target === this.lastWorkspaceTarget) spriteUndo.edited(target, event);
    }
    keepUndoHistory () {
        if (this.lastWorkspaceTarget) spriteUndo.keep(this.lastWorkspaceTarget, this.workspace);
    }
    onWorkspaceUpdate (data) {
        if (this.inCodeMode) return;
        const commandEditing = this.props.vm.editingCommands?.handler;
        const targetId = this.props.vm.editingTarget && this.props.vm.editingTarget.id;
        if (commandEditing && this.lastWorkspaceTargetId === targetId &&
            ((this.workspace.isDragging && this.workspace.isDragging()) ||
                (this.ScratchBlocks.WidgetDiv && this.ScratchBlocks.WidgetDiv.isVisible()) ||
                (this.ScratchBlocks.DropDownDiv && this.ScratchBlocks.DropDownDiv.isVisible()))) {
            clearTimeout(this.collabRefreshTimer);
            this.collabRefreshTimer = setTimeout(() => {
                this.collabRefreshTimer = null;
                if (!this.unmounted) this.props.vm.emitWorkspaceUpdate();
            }, 50);
            return;
        }
        // Batch this with target-dependent extension updates. A sprite switch
        // should describe and rebuild the toolbox once, not once per event.
        this.requestToolboxStateUpdate();

        if (this.props.vm.editingTarget && !this.props.workspaceMetrics.targets[this.props.vm.editingTarget.id]) {
            this.onWorkspaceMetricsChange();
        }

        // Remove and reattach the workspace listener (but allow flyout events)
        this.cancelDeferredWorkspaceLoad();
        this.workspace.removeChangeListener(this.props.vm.blockListener);
        this.workspace.removeChangeListener(this.handleUndoableEdit);
        this.ScratchBlocks.Events.disable();
        const loadSeq = ++this.workspaceLoadSeq;
        let loadFinished = false;
        try {
            const load = loadWorkspace(this.ScratchBlocks, this.workspace, data, {
                onProgress: this.handleScriptLoadProgress,
                onDone: () => {
                    loadFinished = true;
                    if (loadSeq !== this.workspaceLoadSeq) return;
                    this.deferredWorkspaceLoad = null;
                    this.settleReadyWaiters();
                }
            }, !this.props.vm.editingCommands?.handler);
            this.deferredWorkspaceLoad = loadFinished ? null : load;
        } catch (error) {
            // The workspace is likely incomplete. What did update should be
            // functional.
            //
            // Instead of throwing the error, by logging it and continuing as
            // normal lets the other workspace update processes complete in the
            // gui and vm, which lets the vm run even if the workspace is
            // incomplete. Throwing the error would keep things like setting the
            // correct editing target from happening which can interfere with
            // some blocks and processes in the vm.
            if (error.message) {
                error.message = `Workspace Update Error: ${error.message}`;
            }
            log.error(error);
            if (!this.unmounted) this.props.setScriptLoadProgress({phase: 'error'});
        } finally {
            this.ScratchBlocks.Events.enable();
        }
        this.workspace.addChangeListener(this.props.vm.blockListener);
        this.workspace.addChangeListener(this.handleUndoableEdit);

        if (this.props.vm.editingTarget && this.props.workspaceMetrics.targets[this.props.vm.editingTarget.id]) {
            const {scrollX, scrollY, scale} = this.props.workspaceMetrics.targets[this.props.vm.editingTarget.id];
            this.workspace.scrollX = scrollX;
            this.workspace.scrollY = scrollY;
            this.workspace.scale = scale;
            this.workspace.resize();
        }

        const editingTarget = this.props.vm.editingTarget;
        const editingTargetId = editingTarget && editingTarget.id;
        if (!this.props.vm.editingCommands?.handler || this.lastWorkspaceTargetId !== editingTargetId) {
            this.keepUndoHistory();
            if (editingTarget) spriteUndo.restore(editingTarget, this.workspace);
            else this.workspace.clearUndo();
        }
        this.lastWorkspaceTarget = editingTarget;
        this.lastWorkspaceTargetId = editingTargetId;
        this.workspace._mwEditingTargetId = editingTargetId;
        dropWorkspaceWaiters(editingTargetId);
        if (!this.deferredWorkspaceLoad) this.settleReadyWaiters();

        this.workspace.toolboxRefreshEnabled_ = true;
    }
    handleMonitorsUpdate (monitors) {
        // Update the checkboxes of the relevant monitors.
        // TODO: What about monitors that have fields? See todo in scratch-vm blocks.js changeBlock:
        // https://github.com/LLK/scratch-vm/blob/2373f9483edaf705f11d62662f7bb2a57fbb5e28/src/engine/blocks.js#L569-L576
        const flyout = this.workspace.getFlyout();
        for (const monitor of monitors.values()) {
            const blockId = monitor.get('id');
            const isVisible = monitor.get('visible');
            flyout.setCheckboxState(blockId, isVisible);
            // We also need to update the isMonitored flag for this block on the VM, since it's used to determine
            // whether the checkbox is activated or not when the checkbox is re-displayed (e.g. local variables/blocks
            // when switching between sprites).
            const block = this.props.vm.runtime.monitorBlocks.getBlock(blockId);
            if (block) {
                block.isMonitored = isVisible;
            }
        }
    }
    handleExtensionAdded (categoryInfo) {
        const defineBlocks = blockInfoArray => {
            if (blockInfoArray && blockInfoArray.length > 0) {
                const staticBlocksJson = [];
                const dynamicBlocksInfo = [];
                blockInfoArray.forEach(blockInfo => {
                    // Patching uses native extendable Scratch Blocks definitions.
                    if (categoryInfo.id === 'patching') return;
                    if (blockInfo.info && blockInfo.info.isDynamic) {
                        dynamicBlocksInfo.push(blockInfo);
                    } else if (blockInfo.json) {
                        staticBlocksJson.push(injectExtensionBlockTheme(blockInfo.json, this.props.theme));
                    }
                    // otherwise it's a non-block entry such as '---'
                });

                this.ScratchBlocks.defineBlocksWithJsonArray(staticBlocksJson);
                dynamicBlocksInfo.forEach(blockInfo => {
                    // This is creating the block factory / constructor -- NOT a specific instance of the block.
                    // The factory should only know static info about the block: the category info and the opcode.
                    // Anything else will be picked up from the XML attached to the block instance.
                    const extendedOpcode = `${categoryInfo.id}_${blockInfo.info.opcode}`;
                    const blockDefinition = defineDynamicBlock(
                        this.ScratchBlocks,
                        categoryInfo,
                        blockInfo,
                        extendedOpcode,
                        this.props.theme
                    );
                    this.ScratchBlocks.Blocks[extendedOpcode] = blockDefinition;
                });
            }
        };

        // scratch-blocks implements a menu or custom field as a special kind of block ("shadow" block)
        // these actually define blocks and MUST run regardless of the UI state
        defineBlocks(
            Object.getOwnPropertyNames(categoryInfo.customFieldTypes)
                .map(fieldTypeName => categoryInfo.customFieldTypes[fieldTypeName].scratchBlocksDefinition));
        defineBlocks(categoryInfo.menus);
        defineBlocks(categoryInfo.blocks);

        this.requestToolboxStateUpdate();
    }
    handleBlocksInfoUpdate (categoryInfo) {
        // @todo Later we should replace this to avoid all the warnings from redefining blocks.
        this.handleExtensionAdded(categoryInfo);
    }

    handleExtensionReloaded (event) {
        const changed = event ?
            [].concat(event.added || [], event.changed || [], event.removed || []) :
            [];
        if (!changed.length) return;
        clearTimeout(this.flyoutRebuildTimeout);
        this.flyoutRebuildTimeout = setTimeout(() => {
            if (this.unmounted || !this.workspace) return;
            this._renderedToolboxXML = null;
            if (!this.props.isVisible) return;
            const flyout = this.workspace.getFlyout();
            flyout.setRecyclingEnabled(false);
            this.requestToolboxUpdate();
            this.withToolboxUpdates(() => {
                flyout.setRecyclingEnabled(true);
            });
        }, 0);
    }

    handleExtensionsChanged () {
        this.requestToolboxStateUpdate();
    }
    requestToolboxStateUpdate () {
        clearTimeout(this.toolboxStateUpdateTimeout);
        this.toolboxStateUpdateTimeout = setTimeout(() => {
            this.toolboxStateUpdateTimeout = null;
            if (this.unmounted) return;
            const toolboxXML = this.getToolboxXML();
            if (toolboxXML) {
                this.props.updateToolboxState(toolboxXML);
            }
        }, 0);
    }
    handleCategorySelected (categoryId) {
        const extension = extensionData.find(ext => ext.extensionId === categoryId);
        if (extension && extension.launchPeripheralConnectionFlow) {
            this.handleConnectionModalStart(categoryId);
        }

        this.withToolboxUpdates(() => {
            this.workspace.toolbox_.setSelectedCategoryById(categoryId);
        });
    }
    setPaletteResizer (element) {
        this.paletteResizer = element;
    }
    setBlocks (blocks) {
        this.blocks = blocks;
    }
    handleScriptLoadProgress (progress) {
        if (this.unmounted) return;
        const finished = progress.phase === 'idle';
        if (finished || progress.phase === 'error') {
            clearTimeout(this.scriptLoadProgressTimer);
            this.scriptLoadProgressTimer = null;
            this.pendingScriptLoadProgress = null;
            if (finished && !this.scriptLoadProgressShown) return;
            this.scriptLoadProgressShown = !finished;
            this.props.setScriptLoadProgress(finished ? null : progress);
            return;
        }
        if (this.scriptLoadProgressShown) {
            this.props.setScriptLoadProgress(progress);
            return;
        }
        // Most sprite switches finish within a few frames. Showing the
        // indicator for those costs a forced page layout in the busiest frame
        // and only flashes on screen, so wait to see if the load is slow.
        this.pendingScriptLoadProgress = progress;
        if (this.scriptLoadProgressTimer) return;
        this.scriptLoadProgressTimer = setTimeout(() => {
            this.scriptLoadProgressTimer = null;
            const pending = this.pendingScriptLoadProgress;
            this.pendingScriptLoadProgress = null;
            if (!pending || this.unmounted) return;
            this.scriptLoadProgressShown = true;
            this.props.setScriptLoadProgress(pending);
        }, SCRIPT_LOAD_INDICATOR_DELAY_MS);
    }
    cancelDeferredWorkspaceLoad () {
        this.workspaceLoadSeq++;
        clearTimeout(this.scriptLoadProgressTimer);
        this.scriptLoadProgressTimer = null;
        this.pendingScriptLoadProgress = null;
        if (this.scriptLoadProgressShown) {
            this.scriptLoadProgressShown = false;
            this.props.setScriptLoadProgress(null);
        }
        this.deferredWorkspaceLoad = null;
        if (this.workspace && this.workspace.cancelDeferredRender) {
            this.workspace.cancelDeferredRender();
        }
    }
    handlePromptStart (message, defaultValue, callback, optTitle, optVarType) {
        const p = {prompt: {callback, message, defaultValue}};
        p.prompt.title = optTitle ? optTitle :
            this.ScratchBlocks.Msg.VARIABLE_MODAL_TITLE;
        p.prompt.varType = typeof optVarType === 'string' ?
            optVarType : this.ScratchBlocks.SCALAR_VARIABLE_TYPE;
        p.prompt.showVariableOptions = // This flag means that we should show variable/list options about scope
            optVarType !== this.ScratchBlocks.BROADCAST_MESSAGE_VARIABLE_TYPE &&
            p.prompt.title !== this.ScratchBlocks.Msg.RENAME_VARIABLE_MODAL_TITLE &&
            p.prompt.title !== this.ScratchBlocks.Msg.RENAME_LIST_MODAL_TITLE;
        p.prompt.showCloudOption = (optVarType === this.ScratchBlocks.SCALAR_VARIABLE_TYPE) && this.props.canUseCloud;
        this.setState(p);
    }
    handleConnectionModalStart (extensionId) {
        this.props.onOpenConnectionModal(extensionId);
    }
    handleStatusButtonUpdate () {
        this.ScratchBlocks.refreshStatusButtons(this.workspace);
    }
    handleOpenSoundRecorder () {
        this.props.onOpenSoundRecorder();
    }

    /*
     * Pass along information about proposed name and variable options (scope and isCloud)
     * and additional potentially conflicting variable names from the VM
     * to the variable validation prompt callback used in scratch-blocks.
     */
    handlePromptCallback (input, variableOptions) {
        this.state.prompt.callback(
            input,
            this.props.vm.runtime.getAllVarNamesOfType(this.state.prompt.varType),
            variableOptions);
        this.handlePromptClose();
    }
    handlePromptClose () {
        this.setState({prompt: null});
    }
    handleCustomProceduresClose (data) {
        // The custom procedure modal creates blocks with Blockly events
        // disabled; ask the collaboration engine to capture them.
        const collaborationService = CollaborationService.getInstance();
        if (collaborationService.isConnected) {
            collaborationService.flushProcedureBlocks();
        }

        this.props.onRequestCloseCustomProcedures(data);
        const ws = this.workspace;
        ws.refreshToolboxSelection_();
        ws.toolbox_.scrollToCategoryById('myBlocks');
    }
    async handleDrop (dragInfo) {
        const targetId = this.props.vm.editingTarget && this.props.vm.editingTarget.id;
        if (!targetId) {
            this.props.onShowImportError();
            return false;
        }

        try {
            const response = await fetch(dragInfo.payload.bodyUrl);
            if (response.ok === false) throw new Error(`Backpack request failed with status ${response.status}`);
            const payload = await response.json();
            if (!payload || typeof payload !== 'object') throw new Error('Backpack code payload is invalid');
            return this.placeCode(payload, dragInfo.currentOffset, targetId);
        } catch (error) {
            log.error(error);
            this.props.onShowImportError();
            return false;
        }
    }
    async placeCode (payload, point, targetId) {
        try {
            // based on https://github.com/ScratchAddons/ScratchAddons/pull/7028
            const metrics = this.props.workspaceMetrics.targets[targetId];
            if (metrics && point) {
                const {x, y} = point;
                const {left, right} = this.workspace.scrollbar.hScroll.outerSvg_.getBoundingClientRect();
                const {top} = this.workspace.scrollbar.vScroll.outerSvg_.getBoundingClientRect();
                offsetToPosition(
                    payload,
                    (this.props.isRtl ? metrics.scrollX - x + right : -metrics.scrollX + x - left) /
                        metrics.scale,
                    (-metrics.scrollY - top + y) / metrics.scale
                );
            }
            await this.props.vm.shareBlocksToTarget(payload, targetId);

            if (this.props.vm.editingTarget && this.props.vm.editingTarget.id === targetId) {
                this.props.vm.refreshWorkspace();
                this.updateToolbox(); // To show new variables/custom blocks
            }
            return true;
        } catch (error) {
            log.error(error);
            this.props.onShowImportError();
            return false;
        }
    }
    handleScriptDragOver (event) {
        if (isStudentSession() || !acceptsScriptDrop(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
    }
    async handleScriptDrop (event) {
        if (isStudentSession() || !acceptsScriptDrop(event.dataTransfer)) return;
        event.preventDefault();
        event.stopPropagation();
        const point = {x: event.clientX, y: event.clientY};
        const targetId = this.props.vm.editingTarget && this.props.vm.editingTarget.id;
        const payload = await readScriptDrop(event.dataTransfer);
        if (!payload || !targetId) {
            this.props.onShowImportError();
            return;
        }
        await this.placeCode(payload, point, targetId);
    }
    render () {
        /* eslint-disable no-unused-vars */
        const {
            anyModalVisible,
            paletteBesideCode,
            canUseCloud,
            customStageSize,
            customProceduresVisible,
            editorMode,
            extensionLibraryVisible,
            isFullScreen,
            options,
            stageSize,
            vm,
            isRtl,
            isVisible,
            onActivateColorPicker,
            onOpenAssetsModal,
            onOpenConnectionModal,
            onOpenSoundRecorder,
            onOpenCustomExtensionModal,
            onImageStatus,
            onShowImportError,
            reduxOnOpenCustomExtensionModal,
            updateToolboxState,
            onActivateCustomProcedures,
            onActivateBlocksTab,
            onRequestCloseExtensionLibrary,
            onRequestCloseCustomProcedures,
            toolboxXML,
            updateMetrics: updateMetricsProp,
            setScriptLoadProgress: setScriptLoadProgressProp,
            useCatBlocks,
            workspaceMetrics,
            // Consumed here so they are not spread onto the blocks DOM node.
            hasFileHandle,
            isNewDefaultProject,
            locale,
            messages: _messages,
            projectLoadingState,
            theme,
            intl,
            ...props
        } = this.props;
        /* eslint-enable no-unused-vars */
        return (
            <React.Fragment>
                <DroppableBlocks
                    componentRef={this.setBlocks}
                    onDrop={this.handleDrop}
                    style={this.props.paletteBesideCode ? {width: this.paletteWidth()} : null}
                    gridVisible={this.props.theme.wallpaper.gridVisible !== false}
                    paletteWidth={this.paletteWidth()}
                    paletteResizingEnabled={this.state.paletteResizeEnabled && !isFullScreen}
                    onPaletteResizePointerDown={this.handlePaletteResizePointerDown}
                    paletteResizerRef={this.setPaletteResizer}
                    {...props}
                />
                {this.state.prompt ? (
                    <Prompt
                        defaultValue={this.state.prompt.defaultValue}
                        isStage={vm.runtime.getEditingTarget().isStage}
                        showListMessage={this.state.prompt.varType === this.ScratchBlocks.LIST_VARIABLE_TYPE}
                        label={this.state.prompt.message}
                        showCloudOption={this.state.prompt.showCloudOption}
                        showVariableOptions={this.state.prompt.showVariableOptions}
                        title={this.state.prompt.title}
                        vm={vm}
                        onCancel={this.handlePromptClose}
                        onOk={this.handlePromptCallback}
                    />
                ) : null}

                {customProceduresVisible ? (
                    <CustomProcedures
                        options={{
                            media: options.media
                        }}
                        onRequestClose={this.handleCustomProceduresClose}
                    />
                ) : null}
            </React.Fragment>
        );
    }
}

Blocks.propTypes = {
    intl: intlShape,
    extensionDevDispatch: PropTypes.func,
    extensionRuntimeProblems: PropTypes.object,
    isCollaborating: PropTypes.bool,
    hasFileHandle: PropTypes.bool,
    isNewDefaultProject: PropTypes.bool,
    projectLoadingState: PropTypes.string,
    anyModalVisible: PropTypes.bool,
    canUseCloud: PropTypes.bool,
    customStageSize: PropTypes.shape({
        width: PropTypes.number,
        height: PropTypes.number
    }),
    customProceduresVisible: PropTypes.bool,
    editorMode: PropTypes.string,
    extensionLibraryVisible: PropTypes.bool,
    isRtl: PropTypes.bool,
    paletteBesideCode: PropTypes.bool,
    isVisible: PropTypes.bool,
    locale: PropTypes.string.isRequired,
    messages: PropTypes.objectOf(PropTypes.string),
    onActivateColorPicker: PropTypes.func,
    onActivateCustomProcedures: PropTypes.func,
    onActivateBlocksTab: PropTypes.func,
    onOpenAssetsModal: PropTypes.func,
    onOpenConnectionModal: PropTypes.func,
    onOpenSoundRecorder: PropTypes.func,
    onOpenCustomExtensionModal: PropTypes.func,
    onImageStatus: PropTypes.func,
    onShowImportError: PropTypes.func,
    reduxOnOpenCustomExtensionModal: PropTypes.func,
    onRequestCloseCustomProcedures: PropTypes.func,
    onRequestCloseExtensionLibrary: PropTypes.func,
    options: PropTypes.shape({
        media: PropTypes.string,
        zoom: PropTypes.shape({
            controls: PropTypes.bool,
            wheel: PropTypes.bool,
            startScale: PropTypes.number
        }),
        comments: PropTypes.bool,
        collapse: PropTypes.bool
    }),
    stageSize: PropTypes.oneOf(Object.keys(STAGE_DISPLAY_SIZES)).isRequired,
    theme: PropTypes.instanceOf(Theme),
    toolboxXML: PropTypes.string,
    updateMetrics: PropTypes.func,
    setScriptLoadProgress: PropTypes.func,
    updateToolboxState: PropTypes.func,
    useCatBlocks: PropTypes.bool,
    vm: PropTypes.instanceOf(VM).isRequired,
    isFullScreen: PropTypes.bool,
    workspaceMetrics: PropTypes.shape({
        targets: PropTypes.objectOf(PropTypes.object)
    })
};

Blocks.defaultOptions = {
    zoom: {
        controls: true,
        wheel: true,
        startScale: BLOCKS_DEFAULT_SCALE
    },
    grid: {
        spacing: 40,
        length: 2,
        colour: '#ddd'
    },
    comments: true,
    collapse: false,
    sounds: false
};

Blocks.defaultProps = {
    isVisible: true,
    options: Blocks.defaultOptions,
    theme: Theme.defaults.light
};

const mapStateToProps = state => ({
    extensionRuntimeProblems: state.scratchGui.extensionDev.runtimeProblems,
    isCollaborating: isCollaborating(state),
    anyModalVisible: (
        isAnyModalOpen(state.scratchGui.modals) ||
        state.scratchGui.mode.isFullScreen
    ),
    customStageSize: state.scratchGui.customStageSize,
    paletteBesideCode: isPaletteBesideCode(state),
    editorMode: state.scratchGui.editorTab.editorMode,
    extensionLibraryVisible: state.scratchGui.modals.extensionLibrary,
    isFullScreen: state.scratchGui.mode.isFullScreen,
    isRtl: state.locales.isRtl,
    locale: state.locales.locale,
    messages: state.locales.messages,
    toolboxXML: state.scratchGui.toolbox.toolboxXML,
    customProceduresVisible: state.scratchGui.customProcedures.active,
    workspaceMetrics: state.scratchGui.workspaceMetrics,
    useCatBlocks: isTimeTravel2020(state),
    projectLoadingState: state.scratchGui.projectState.loadingState,
    isNewDefaultProject: state.scratchGui.projectState.isNewDefault,
    hasFileHandle: Boolean(state.scratchGui.tw.fileHandle)
});

const mapDispatchToProps = dispatch => ({
    extensionDevDispatch: action => dispatch(action),
    onActivateColorPicker: callback => dispatch(activateColorPicker(callback)),
    onActivateCustomProcedures: (data, callback) => dispatch(activateCustomProcedures(data, callback)),
    onOpenConnectionModal: id => {
        dispatch(setConnectionModalExtensionId(id));
        dispatch(openConnectionModal());
    },
    onOpenSoundRecorder: () => {
        dispatch(activateTab(SOUNDS_TAB_INDEX));
        dispatch(openSoundRecorder());
    },
    reduxOnOpenCustomExtensionModal: () => dispatch(openCustomExtensionModal()),
    onOpenAssetsModal: () => dispatch(openAssetsModal()),
    onRequestCloseExtensionLibrary: () => {
        dispatch(closeExtensionLibrary());
    },
    onRequestCloseCustomProcedures: data => {
        dispatch(deactivateCustomProcedures(data));
    },
    onActivateBlocksTab: () => {
        dispatch(activateTab(BLOCKS_TAB_INDEX));
    },
    updateToolboxState: toolboxXML => {
        dispatch(updateToolbox(toolboxXML));
    },
    updateMetrics: metrics => {
        dispatch(updateMetrics(metrics));
    },
    setScriptLoadProgress: progress => {
        dispatch(setScriptLoadProgress(progress));
    },
    onImageStatus: status => showAlertWithTimeout(dispatch, status),
    onShowImportError: () => dispatch(showStandardAlert('blockImportError'))
});

export default injectIntl(errorBoundaryHOC('Blocks')(
    connect(
        mapStateToProps,
        mapDispatchToProps
    )(LoadScratchBlocksHOC(Blocks))
));

export {Blocks};
