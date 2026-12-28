import {defineMessages, FormattedMessage, intlShape, injectIntl} from 'react-intl';
import PropTypes from 'prop-types';
import React from 'react';
import Button from '../button/button.jsx';
import classNames from 'classnames';
import bindAll from 'lodash.bindall';
import Box from '../box/box.jsx';
import Modal from '../../containers/windowed-modal.jsx';
import FancyCheckbox from '../tw-fancy-checkbox/checkbox.jsx';
import Input from '../forms/input.jsx';
import BufferedInputHOC from '../forms/buffered-input-hoc.jsx';
import {
    ModalSidebar,
    ModalSidebarContent,
    ModalSidebarItem,
    ModalSidebarLayout
} from '../modal-sidebar/modal-sidebar.jsx';
import styles from './settings-modal.css';
import {APP_NAME} from '../../lib/constants/brand.js';
import {isScratchDesktop} from '../../lib/utils/isScratchDesktop';
import {STYLE_GROUPS} from '../../lib/mw-style-settings';
import StylePreview from './style-preview.jsx';
import MenuBarLayoutSetting from './menu-bar-layout.jsx';
import MenuBarFeatureSettings from './menu-bar-settings.jsx';
import {
    LanguagePage, ThemePage, WallpaperPage, FontsPage, ColorThemePage, CustomThemesSettingsPage
} from './appearance-pages.jsx';
import LoadingScreenPage from './loading-screen-page.jsx';
import PrivacyPage from './privacy-page.jsx';
import ShortcutManager from '../shortcut-manager/shortcut-manager.jsx';
import {takeSettingsModalInitialView} from '../../lib/settings/modal-view.js';

import {ChevronDown, ChevronLeft, Search} from 'lucide-react';
import BuildVersionFooter from './build-version-footer.jsx';
import {DEFINITIONS as DEBUGGER_SETTINGS} from '../../lib/debugger/settings.js';
import {DEFINITIONS as VARIABLE_MANAGER_SETTINGS} from '../../lib/variable-manager/settings.js';
import {BooleanSetting, LearnMore, Setting} from './setting.jsx';
import DebuggerBooleanSetting from './debugger-boolean-setting.jsx';
import StageControlBooleanSetting from './stage-control-boolean-setting.jsx';
import ScreenshotSoundUrlSetting from './screenshot-sound-url-setting.jsx';
import SettingsTabs from './settings-tabs.jsx';
import Header from './settings-header.jsx';
import VersionControlPage from './pages/version-control-page.jsx';
import AutosavePage from './pages/autosave-page.jsx';
import VariableManagerPage from './pages/variable-manager-page.jsx';
import DesktopPage from './pages/desktop-page.jsx';
import {getSearchEntries, getSettingsPages} from './settings-navigation.js';
import {searchSettingsPages} from './settings-search.js';

const BufferedInput = BufferedInputHOC(Input);

const messages = defineMessages({
    title: {
        defaultMessage: 'Settings',
        description: 'Title of settings modal',
        id: 'tw.settingsModal.title'
    },
    stageSizeSearch: {id: 'mw.search.size', defaultMessage: 'Custom stage size width height'},
    storeSearch: {id: 'mw.search.store', defaultMessage: 'Store settings in project save theme'},
    sections: {
        defaultMessage: 'Settings sections',
        description: 'Accessible label for the list of pages in the settings window',
        id: 'mw.settingsModal.sections'
    },
    search: {
        defaultMessage: 'Search settings',
        description: 'Placeholder for the search box at the top of the settings window sidebar',
        id: 'mw.settingsModal.search'
    },
    noResults: {
        defaultMessage: 'No settings match',
        description: 'Shown in the settings window sidebar when a search finds nothing',
        id: 'mw.settingsModal.noResults'
    },
    headerFeatured: {
        defaultMessage: 'Playback',
        description: 'Settings modal section',
        id: 'mw.settingsModal.playback'
    },
    headerRemoveLimits: {
        defaultMessage: 'Project compatibility',
        description: 'Settings modal section',
        id: 'mw.settingsModal.projectCompatibility'
    },
    headerDangerZone: {
        defaultMessage: 'Saved project settings',
        description: 'Settings modal section',
        id: 'mw.settingsModal.savedProjectSettings'
    },
    headerExperimental: {
        defaultMessage: 'Experimental',
        id: 'mw.settings.experimental'
    },
    headerEditor: {
        defaultMessage: 'Editor',
        id: 'mw.settings.editor'
    },
    headerInterface: {
        defaultMessage: 'Interface',
        id: 'mw.settings.interface'
    },
    headerEditorDefaults: {
        defaultMessage: 'Defaults on this device',
        id: 'mw.settings.deviceDefaults'
    },
    headerStage: {
        defaultMessage: 'Stage',
        id: 'mw.settings.stageHeader'
    },
    headerStageOverlays: {
        defaultMessage: 'Stage overlays',
        id: 'mw.settings.stageOverlaysHeader'
    },
    headerStageSound: {
        defaultMessage: 'Stage sound',
        id: 'mw.settings.stageSoundHeader'
    },
    headerStageScreenshot: {
        defaultMessage: 'Stage screenshots',
        id: 'mw.settings.stageScreenshotHeader'
    },
    headerCodeArea: {
        defaultMessage: 'Code area',
        description: 'Heading in the editor settings for how the code area responds to clicks and drags',
        id: 'mw.settings.codeAreaHeader'
    },
    headerBlockPalette: {
        defaultMessage: 'Block palette',
        id: 'mw.settings.blockPaletteHeader'
    },
    headerStyles: {
        defaultMessage: 'Styles',
        id: 'mw.settings.stylesHeader'
    },
    headerMenuBar: {
        defaultMessage: 'Menu Bar',
        id: 'mw.settings.menuBarHeader'
    },
    headerMenuBarLayout: {
        defaultMessage: 'Layout',
        id: 'mw.settings.menuBarLayoutHeader'
    },
    headerMenuBarItems: {
        defaultMessage: 'Project analysis metrics',
        id: 'mw.settings.analysisMetrics'
    },
    headerDebugger: {
        defaultMessage: 'Debugger',
        id: 'mw.settings.debuggerHeader'
    }
});

const settingDefinitions = {
    highQualityPen: {
        label: {
            defaultMessage: 'High Quality Pen',
            description: 'High quality pen setting',
            id: 'tw.settingsModal.highQualityPen'
        },
        help: {
            // eslint-disable-next-line max-len
            defaultMessage: 'Allows pen projects to render at higher resolutions and disables some coordinate rounding in the editor. Not all projects benefit from this setting and it may impact performance.',
            description: 'High quality pen setting help',
            id: 'tw.settingsModal.highQualityPenHelp'
        },
        slug: 'high-quality-pen'
    },
    interpolation: {
        label: {
            defaultMessage: 'Interpolation',
            description: 'Interpolation setting',
            id: 'tw.settingsModal.interpolation'
        },
        help: {
            // eslint-disable-next-line max-len
            defaultMessage: 'Makes projects appear smoother by interpolating sprite motion. Interpolation should not be used on 3D projects, raytracers, pen projects, and laggy projects as interpolation will make them run slower without making them appear smoother.',
            description: 'Interpolation setting help',
            id: 'tw.settingsModal.interpolationHelp'
        },
        slug: 'interpolation'
    },
    infiniteClones: {
        label: {
            defaultMessage: 'Infinite Clones',
            description: 'Infinite Clones setting',
            id: 'tw.settingsModal.infiniteClones'
        },
        help: {
            defaultMessage: 'Disables Scratch\'s 300 clone limit.',
            description: 'Infinite Clones setting help',
            id: 'tw.settingsModal.infiniteClonesHelp'
        },
        slug: 'infinite-clones'
    },
    removeFencing: {
        label: {
            defaultMessage: 'Remove Fencing',
            description: 'Remove Fencing setting',
            id: 'tw.settingsModal.removeFencing'
        },
        help: {
            // eslint-disable-next-line max-len
            defaultMessage: 'Allows sprites to move offscreen, become as large or as small as they want, and makes touching blocks work offscreen.',
            description: 'Remove Fencing setting help',
            id: 'tw.settingsModal.removeFencingHelp'
        },
        slug: 'remove-fencing'
    },
    removeMiscLimits: {
        label: {
            defaultMessage: 'Remove Miscellaneous Limits',
            description: 'Remove Miscellaneous Limits setting',
            id: 'tw.settingsModal.removeMiscLimits'
        },
        help: {
            defaultMessage: 'Removes sound effect limits and pen size limits.',
            description: 'Remove Miscellaneous Limits setting help',
            id: 'tw.settingsModal.removeMiscLimitsHelp'
        },
        slug: 'remove-misc-limits'
    },
    warpTimer: {
        label: {
            defaultMessage: 'Warp Timer',
            description: 'Warp Timer setting',
            id: 'tw.settingsModal.warpTimer'
        },
        help: {
            // eslint-disable-next-line max-len
            defaultMessage: 'Makes scripts check if they are stuck in a long or infinite loop and run at a low framerate instead of getting stuck until the loop finishes. This fixes most crashes but has a significant performance impact, so it\'s only enabled by default in the editor.',
            description: 'Warp Timer help',
            id: 'tw.settingsModal.warpTimerHelp'
        },
        slug: 'warp-timer'
    },
    caseSensitiveLists: {
        label: {
            defaultMessage: 'Case Sensitive Lists',
            description: 'Case Sensitive Lists setting',
            id: 'tw.settingsModal.caseSensitiveLists'
        },
        help: {
            // eslint-disable-next-line max-len
            defaultMessage: 'Makes lists case sensitive. This means that \'a\' and \'A\' are different values. This is not recommended for most projects but can improve speed massively for list heavy projects.',
            description: 'Case Sensitive Lists help',
            id: 'tw.settingsModal.caseSensitiveListsHelp'
        }
    },
    realLayerIndexes: {
        label: {
            defaultMessage: 'Real Layer Indexes',
            description: 'Real Layer Indexes label',
            id: 'tw.settingsModal.realLayerIndexes'
        },
        help: {
            // eslint-disable-next-line max-len
            defaultMessage: 'Changes layer indexes to change the position in the render order array without limiting the number of layers to the number of drawables.',
            description: 'Real Layer Indexes help',
            id: 'tw.settingsModal.realLayerIndexesHelp'
        }
    },
    squareStageCorners: {
        label: {
            defaultMessage: 'Square Stage Corners',
            id: 'mw.settingsModal.squareStageCorners'
        },
        help: {
            defaultMessage: 'Removes the rounded corners from the stage.',
            id: 'mw.settingsModal.squareStageCornersHelp'
        }
    },
    hideDeleteButton: {
        label: {
            defaultMessage: 'Hide Delete Button',
            id: 'mw.settingsModal.hideDeleteButton'
        },
        help: {
            defaultMessage: 'Hides the delete button on sprites, costumes, and sounds.',
            id: 'mw.settingsModal.hideDeleteButtonHelp'
        }
    },
    hideExtensionButton: {
        label: {
            defaultMessage: 'Hide Extension Button',
            id: 'mw.settingsModal.hideExtensionButton'
        },
        help: {
            defaultMessage: 'Hides the add extension button in the bottom-left of the block palette.',
            id: 'mw.settingsModal.hideExtensionButtonHelp'
        }
    },
    hideBackpack: {
        label: {
            defaultMessage: 'Hide Backpack',
            id: 'mw.settingsModal.hideBackpack'
        },
        help: {
            defaultMessage: 'Hides the backpack bar at the bottom of the editor.',
            id: 'mw.settingsModal.hideBackpackHelp'
        }
    },
    hideOperatorArrows: {
        label: {
            defaultMessage: 'Hide Extendable Operator Arrows',
            id: 'mw.settingsModal.hideOperatorArrows'
        },
        help: {
            defaultMessage: 'Hides the arrows used to add or remove inputs on extendable ' +
                'operator blocks like +, and, or and join. You can still add or remove inputs ' +
                'by right-clicking the block.',
            id: 'mw.settingsModal.hideOperatorArrowsHelp'
        }
    },
    disableCompiler: {
        label: {
            defaultMessage: 'Disable compiler in editor',
            id: 'mw.settingsModal.disableCompiler'
        },
        help: {
            // eslint-disable-next-line max-len
            defaultMessage: 'Turns the compiler off whenever a project opens in the editor on this device. Scripts run slower but behave more like vanilla Scratch, which helps when debugging compiler-specific issues.',
            id: 'mw.settingsModal.disableCompilerHelp'
        }
    },
    disableCloudVariables: {
        label: {
            defaultMessage: 'Disable cloud variables in editor',
            id: 'mw.settingsModal.disableCloudVariables'
        },
        help: {
            // eslint-disable-next-line max-len
            defaultMessage: 'Keeps cloud variables local whenever a project opens in the editor on this device, so nothing is sent to or received from the cloud variable server.',
            id: 'mw.settingsModal.disableCloudVariablesHelp'
        }
    },
    vanillaPalette: {
        label: {
            defaultMessage: 'Vanilla Compatible Blocks Only',
            id: 'mw.settingsModal.vanillaPalette'
        },
        help: {
            defaultMessage: 'Hides blocks that vanilla Scratch cannot run, such as the return block, ' +
                'the switch/case blocks, extra Strings blocks and the whole Assets category. ' +
                'Extendable operators stay ' +
                'visible because they are saved in a vanilla compatible way.',
            id: 'mw.settingsModal.vanillaPaletteHelp'
        }
    },
    jumpToDefinition: {
        label: {
            defaultMessage: 'Jump to custom block definition',
            description: 'Label of the setting that makes Shift+Click on a custom block scroll to its definition',
            id: 'mw.settingsModal.jumpToDefinition'
        },
        help: {
            defaultMessage: 'Shift+Click or middle-click a custom block to scroll to its define block.',
            description: 'Help text for the jump to custom block definition setting',
            id: 'mw.settingsModal.jumpToDefinitionHelp'
        }
    },
    twoColumnCategories: {
        label: {
            defaultMessage: 'Two-Column Category Menu',
            id: 'mw.settingsModal.twoColumnCategories'
        },
        help: {
            defaultMessage: 'Moves the block categories above the block palette and splits them into ' +
                'two columns, like in Scratch 2.0. Extension categories are listed underneath.',
            id: 'mw.settingsModal.twoColumnCategoriesHelp'
        }
    },
    unclipPalette: {
        label: {
            defaultMessage: 'Unclip Block Palette',
            id: 'mw.settingsModal.unclipPalette'
        },
        help: {
            defaultMessage: 'While the block palette is hovered, blocks that are wider than the ' +
                'palette overflow past its edge instead of being cut off.',
            id: 'mw.settingsModal.unclipPaletteHelp'
        }
    },
    showPauseButton: {
        label: {
            defaultMessage: 'Show Pause Button',
            id: 'mw.settingsModal.showPauseButton'
        },
        help: {
            defaultMessage: 'Adds a pause/play button between the green flag and stop button that ' +
                'freezes the project in place. The project can also be paused with Alt+X (Option+X on macOS).',
            id: 'mw.settingsModal.showPauseButtonHelp'
        }
    },
    showStepButton: {
        label: {
            defaultMessage: 'Show Frame Step Button',
            id: 'mw.settingsModal.showStepButton'
        },
        help: {
            defaultMessage: 'While the project is paused, adds a button that advances it by exactly one ' +
                'frame so you can watch behavior change step by step.',
            id: 'mw.settingsModal.showStepButtonHelp'
        }
    },
    showMousePosition: {
        label: {
            defaultMessage: 'Show Mouse Position',
            id: 'mw.settingsModal.showMousePosition'
        },
        help: {
            defaultMessage: 'Displays the current mouse x/y position next to the stage controls.',
            id: 'mw.settingsModal.showMousePositionHelp'
        }
    },
    showCloneCounter: {
        label: {
            defaultMessage: 'Show Clone Counter',
            id: 'mw.settingsModal.showCloneCounter'
        },
        help: {
            defaultMessage: 'Shows the total number of active clones next to the stage controls.',
            id: 'mw.settingsModal.showCloneCounterHelp'
        }
    },
    showVolumeSlider: {
        label: {
            defaultMessage: 'Show Volume Slider',
            id: 'mw.settingsModal.showVolumeSlider'
        },
        help: {
            defaultMessage: 'Adds a volume slider next to the green flag controls.',
            id: 'mw.settingsModal.showVolumeSliderHelp'
        }
    },
    muteCtrlClick: {
        label: {
            defaultMessage: 'Ctrl+Click Green Flag to Mute',
            id: 'mw.settingsModal.muteCtrlClick'
        },
        help: {
            defaultMessage: 'Ctrl+Click (Cmd+Click on macOS) the green flag to mute or unmute the project.',
            id: 'mw.settingsModal.muteCtrlClickHelp'
        }
    },
    stageScreenshot: {
        label: {
            defaultMessage: 'Show Screenshot Button',
            id: 'mw.settingsModal.stageScreenshot'
        },
        help: {
            defaultMessage: 'Adds a camera button to the stage header that copies the stage to the clipboard.',
            id: 'mw.settingsModal.stageScreenshotHelp'
        }
    },
    screenshotNotifications: {
        label: {
            defaultMessage: 'Show Screenshot Preview',
            id: 'mw.settingsModal.screenshotNotifications'
        },
        help: {
            defaultMessage: 'Shows a small preview popup after a stage screenshot is captured.',
            id: 'mw.settingsModal.screenshotNotificationsHelp'
        }
    }
};

const createBooleanSetting = (key, definition) => {
    const SettingComponent = props => (
        <BooleanSetting
            value={typeof props.value === 'undefined' ? false : props.value}
            onChange={props.onChange}
            label={<FormattedMessage {...definition.label} />}
            help={<FormattedMessage {...definition.help} />}
            slug={definition.slug}
        />
    );

    SettingComponent.propTypes = {
        value: PropTypes.bool,
        onChange: PropTypes.func.isRequired
    };
    // Lets the settings search find the page this setting is on.
    SettingComponent.searchMessages = [definition.label, definition.help];

    SettingComponent.displayName = key;
    return SettingComponent;
};

const HighQualityPen = createBooleanSetting('HighQualityPen', settingDefinitions.highQualityPen);
const Interpolation = createBooleanSetting('Interpolation', settingDefinitions.interpolation);
const InfiniteClones = createBooleanSetting('InfiniteClones', settingDefinitions.infiniteClones);
const RemoveFencing = createBooleanSetting('RemoveFencing', settingDefinitions.removeFencing);
const RemoveMiscLimits = createBooleanSetting('RemoveMiscLimits', settingDefinitions.removeMiscLimits);
const WarpTimer = createBooleanSetting('WarpTimer', settingDefinitions.warpTimer);
const CaseSensitiveLists = createBooleanSetting('CaseSensitiveLists', settingDefinitions.caseSensitiveLists);
const RealLayerIndexes = createBooleanSetting('RealLayerIndexes', settingDefinitions.realLayerIndexes);
const SquareStageCorners = createBooleanSetting('SquareStageCorners', settingDefinitions.squareStageCorners);
const HideDeleteButton = createBooleanSetting('HideDeleteButton', settingDefinitions.hideDeleteButton);
const HideExtensionButton = createBooleanSetting('HideExtensionButton', settingDefinitions.hideExtensionButton);
const HideBackpack = createBooleanSetting('HideBackpack', settingDefinitions.hideBackpack);
const HideOperatorArrows = createBooleanSetting('HideOperatorArrows', settingDefinitions.hideOperatorArrows);
const DisableCompiler = createBooleanSetting('DisableCompiler', settingDefinitions.disableCompiler);
const DisableCloudVariables = createBooleanSetting('DisableCloudVariables', settingDefinitions.disableCloudVariables);
const UnclipPalette = createBooleanSetting('UnclipPalette', settingDefinitions.unclipPalette);
const JumpToDefinition = createBooleanSetting('JumpToDefinition', settingDefinitions.jumpToDefinition);
const TwoColumnCategories = createBooleanSetting('TwoColumnCategories', settingDefinitions.twoColumnCategories);
const VanillaPalette = createBooleanSetting('VanillaPalette', settingDefinitions.vanillaPalette);

const STYLE_OPTIONS = {
    'tab-style': [
        {value: 'mistwarp', label: 'MistWarp'},
        {value: 'turbowarp', label: 'TurboWarp'},
        {value: 'scratchbox', label: 'ScratchBox'}
    ],
    'tab-looks': [
        {value: 'default', label: 'Default'},
        {value: 'icon-only', label: 'Icon Only'},
        {value: 'text-only', label: 'Text Only'}
    ],
    'window-style': [
        {value: 'mistwarp', label: 'MistWarp'},
        {value: 'macos', label: 'macOS'},
        {value: 'windows10', label: 'Windows 10'}
    ]
};

const getOptionCss = (groupId, value) => {
    const group = STYLE_GROUPS.find(g => g.id === groupId);
    if (!group) return null;
    const option = group.options.find(o => o.value === value);
    return option ? option.css : null;
};

const StyleOption = ({groupId, option, selected, onSelect}) => {
    const handleClick = React.useCallback(() => onSelect(option.value), [onSelect, option.value]);
    return (
        <button
            type="button"
            className={classNames(styles.styleOption, {[styles.styleOptionSelected]: selected})}
            aria-pressed={selected}
            onClick={handleClick}
        >
            <div className={styles.stylePreview}>
                <StylePreview
                    type={groupId === 'window-style' ? 'window' : 'tabs'}
                    variant={option.value}
                    css={getOptionCss(groupId, option.value)}
                />
            </div>
            <span className={styles.styleOptionLabel}>{option.label}</span>
        </button>
    );
};
StyleOption.propTypes = {
    groupId: PropTypes.string.isRequired,
    option: PropTypes.shape({
        value: PropTypes.string,
        label: PropTypes.string
    }).isRequired,
    selected: PropTypes.bool,
    onSelect: PropTypes.func.isRequired
};

const StyleSelect = ({groupId, label, value, onChange}) => (
    <div className={styles.setting}>
        <div className={styles.label}>{label}</div>
        <div className={styles.stylePicker}>
            {STYLE_OPTIONS[groupId].map(option => (
                <StyleOption
                    key={option.value}
                    groupId={groupId}
                    option={option}
                    selected={value === option.value}
                    onSelect={onChange}
                />
            ))}
        </div>
    </div>
);
StyleSelect.propTypes = {
    groupId: PropTypes.string.isRequired,
    label: PropTypes.node,
    value: PropTypes.string,
    onChange: PropTypes.func.isRequired
};

const TabStyleSelect = props => (
    <StyleSelect
        groupId="tab-style"
        label={<FormattedMessage
            defaultMessage="Tab style"
            id="mw.settingsModal.tabStyle"
        />}
        value={props.value}
        onChange={props.onChange}
    />
);
TabStyleSelect.propTypes = {value: PropTypes.string, onChange: PropTypes.func};

const TabLooksSelect = props => (
    <StyleSelect
        groupId="tab-looks"
        label={<FormattedMessage
            defaultMessage="Tab icons and labels"
            id="mw.settingsModal.tabContent"
        />}
        value={props.value}
        onChange={props.onChange}
    />
);
TabLooksSelect.propTypes = {value: PropTypes.string, onChange: PropTypes.func};

const WindowStyleSelect = props => {
    if (typeof window.EditorPreload !== 'undefined') {
        return (
            <p>
                <FormattedMessage
                    defaultMessage="Cannot set custom window styling on desktop"
                    id="mw.settingsModal.windowStyleDesktop"
                />
            </p>
        );
    }
    return (
        <StyleSelect
            groupId="window-style"
            label={<FormattedMessage
                defaultMessage="Window style"
                id="mw.settingsModal.windowStyle"
            />}
            value={props.value}
            onChange={props.onChange}
        />
    );
};
WindowStyleSelect.propTypes = {value: PropTypes.string, onChange: PropTypes.func};

const CustomFPS = ({framerate, onChange, onCustomizeFramerate}) => (
    <Setting
        active={framerate !== 30}
        primary={
            <div className={styles.label}>
                <label className={styles.label}>
                    <FancyCheckbox
                        className={styles.checkbox}
                        checked={framerate !== 30}
                        onChange={onChange}
                    />
                    <FormattedMessage
                        defaultMessage="Custom framerate"
                        description="Checkbox that switches between the default 30 FPS and a custom framerate"
                        id="mw.settingsModal.customFramerate"
                    />
                </label>
                <BufferedInput
                    className={styles.numberInput}
                    type="number"
                    value={framerate}
                    min="0.1"
                    step="0.1"
                    aria-label="Custom framerate"
                    onSubmit={onCustomizeFramerate}
                />
                <span>{'FPS'}</span>
            </div>
        }
        help={
            <FormattedMessage
                // eslint-disable-next-line max-len
                defaultMessage="Runs scripts at the selected framerate. Many projects expect 30 FPS and may run too quickly at higher values. Try Interpolation first if you only want smoother motion."
                description="FPS setting help"
                id="tw.settingsModal.fpsHelp"
            />
        }
        slug="custom-fps"
    />
);

CustomFPS.propTypes = {
    framerate: PropTypes.number,
    onChange: PropTypes.func,
    onCustomizeFramerate: PropTypes.func
};

const CustomStageSize = ({
    customStageSizeEnabled,
    stageWidth,
    onStageWidthChange,
    stageHeight,
    onStageHeightChange
}) => (
    <Setting
        active={customStageSizeEnabled}
        primary={
            <div className={classNames(styles.label, styles.customStageSize)}>
                <FormattedMessage
                    defaultMessage="Custom Stage Size:"
                    description="Custom Stage Size option"
                    id="tw.settingsModal.customStageSize"
                />
                <BufferedInput
                    aria-label="Stage width"
                    value={stageWidth}
                    onSubmit={onStageWidthChange}
                    className={styles.customStageSizeInput}
                    type="number"
                    min="0"
                    max="1024"
                    step="1"
                />
                <span>{'×'}</span>
                <BufferedInput
                    aria-label="Stage height"
                    value={stageHeight}
                    onSubmit={onStageHeightChange}
                    className={styles.customStageSizeInput}
                    type="number"
                    min="0"
                    max="1024"
                    step="1"
                />
            </div>
        }
        secondary={
            (stageWidth >= 1000 || stageHeight >= 1000) && (
                <div className={styles.warning}>
                    <FormattedMessage
                        // eslint-disable-next-line max-len
                        defaultMessage="Using a custom stage size this large is not recommended! Instead, use a lower size with the same aspect ratio and let fullscreen mode upscale it to match the user's display."
                        description="Warning about using stages that are too large in settings modal"
                        id="tw.settingsModal.largeStageWarning"
                    />
                    <LearnMore slug="custom-stage-size" />
                </div>
            )
        }
        help={
            <FormattedMessage
                // eslint-disable-next-line max-len
                defaultMessage="Changes the size of the Scratch stage from 480x360 to something else. Try 640x360 to make the stage widescreen. Very few projects will handle this properly."
                description="Custom Stage Size option"
                id="tw.settingsModal.customStageSizeHelp"
            />
        }
        slug="custom-stage-size"
    />
);
CustomStageSize.propTypes = {
    customStageSizeEnabled: PropTypes.bool,
    stageWidth: PropTypes.number,
    onStageWidthChange: PropTypes.func,
    stageHeight: PropTypes.number,
    onStageHeightChange: PropTypes.func
};

CustomStageSize.searchMessages = [messages.stageSizeSearch];

const StoreProjectOptions = ({
    onStoreProjectOptions,
    storeThemeInProject,
    onStoreThemeInProjectChange
}) => (
    <div className={styles.setting}>
        <div>
            <Button
                onClick={onStoreProjectOptions}
                variant="primary"
            >
                <FormattedMessage
                    defaultMessage="Store settings in project"
                    description="Button in settings modal"
                    id="tw.settingsModal.storeProjectOptions"
                />
            </Button>
            <p>
                <FormattedMessage
                    // eslint-disable-next-line max-len
                    defaultMessage="Changing stage size also stores the current runtime options in this project. Otherwise, use this button to store them. {APP_NAME} does not store the warp timer or compiler preference in the project."
                    description="Help text for the store settings in project button"
                    id="mw.settingsModal.runtimeStorageHelp"
                    values={{
                        APP_NAME
                    }}
                />
            </p>

            <label className={styles.label}>
                <FancyCheckbox
                    className={styles.checkbox}
                    checked={storeThemeInProject}
                    onChange={onStoreThemeInProjectChange}
                />
                <FormattedMessage
                    defaultMessage="Store theme in project"
                    description="Checkbox under the store settings in project button"
                    id="mw.settingsModal.storeThemeInProject"
                />
            </label>
            <p>
                <FormattedMessage
                    // eslint-disable-next-line max-len
                    defaultMessage='Also save the current theme when you click "Store settings in project." Viewers can choose whether to apply it. Turning this off leaves any stored theme in place.'
                    description="Help text for the store theme in project checkbox"
                    id="mw.settingsModal.includeThemeHelp"
                />
            </p>
        </div>
    </div>
);
StoreProjectOptions.searchMessages = [messages.storeSearch];

StoreProjectOptions.propTypes = {
    onStoreProjectOptions: PropTypes.func,
    storeThemeInProject: PropTypes.bool,
    onStoreThemeInProjectChange: PropTypes.func
};

const ArrangeMenuItems = () => (
    <details className={styles.arrange}>
        <summary>
            <ChevronDown
                size={16}
                aria-hidden="true"
            />
            <FormattedMessage
                id="mw.settings.arrange"
                defaultMessage="Arrange and show menu items"
            />
        </summary>
        <MenuBarLayoutSetting />
    </details>
);

const pageConfigurations = {
    general: {
        sections: [
            {
                headerMessage: 'headerFeatured',
                settings: [
                    {
                        component: CustomFPS,
                        props: props => ({
                            framerate: props.framerate,
                            onChange: props.onFramerateChange,
                            onCustomizeFramerate: props.onCustomizeFramerate
                        })
                    },
                    {
                        component: Interpolation,
                        props: props => ({
                            value: props.interpolation,
                            onChange: props.onInterpolationChange
                        })
                    },
                    {
                        component: HighQualityPen,
                        props: props => ({
                            value: props.highQualityPen,
                            onChange: props.onHighQualityPenChange
                        })
                    },
                    {
                        component: WarpTimer,
                        props: props => ({
                            value: props.warpTimer,
                            onChange: props.onWarpTimerChange
                        })
                    }
                ]
            },
            {
                headerMessage: 'headerRemoveLimits',
                settings: [
                    {
                        component: InfiniteClones,
                        props: props => ({
                            value: props.infiniteClones,
                            onChange: props.onInfiniteClonesChange
                        })
                    },
                    {
                        component: RemoveFencing,
                        props: props => ({
                            value: props.removeFencing,
                            onChange: props.onRemoveFencingChange
                        })
                    },
                    {
                        component: RemoveMiscLimits,
                        props: props => ({
                            value: props.removeLimits,
                            onChange: props.onRemoveLimitsChange
                        })
                    }
                ]
            },
            {
                headerMessage: 'headerDangerZone',
                settings: [
                    {
                        component: CustomStageSize,
                        props: props => props,
                        condition: props => !props.isEmbedded
                    },
                    {
                        component: StoreProjectOptions,
                        props: props => props,
                        condition: props => !props.isEmbedded
                    }
                ]
            }
        ]
    },
    stage: {
        sections: [
            {
                headerMessage: 'headerStage',
                settings: [
                    {
                        component: DebuggerBooleanSetting,
                        props: () => ({
                            settingId: 'stage_pause_button',
                            label: <FormattedMessage {...settingDefinitions.showPauseButton.label} />,
                            help: <FormattedMessage {...settingDefinitions.showPauseButton.help} />
                        })
                    },
                    {
                        component: DebuggerBooleanSetting,
                        props: () => ({
                            settingId: 'stage_step_button',
                            label: <FormattedMessage {...settingDefinitions.showStepButton.label} />,
                            help: <FormattedMessage {...settingDefinitions.showStepButton.help} />
                        })
                    },
                    {
                        component: SquareStageCorners,
                        props: props => ({
                            value: props.squareStageCorners,
                            onChange: props.onSquareStageCornersChange
                        })
                    }
                ]
            },
            {
                headerMessage: 'headerStageOverlays',
                settings: [
                    {
                        component: StageControlBooleanSetting,
                        props: () => ({
                            settingId: 'mouse_position',
                            label: <FormattedMessage {...settingDefinitions.showMousePosition.label} />,
                            help: <FormattedMessage {...settingDefinitions.showMousePosition.help} />
                        })
                    },
                    {
                        component: StageControlBooleanSetting,
                        props: () => ({
                            settingId: 'clone_counter',
                            label: <FormattedMessage {...settingDefinitions.showCloneCounter.label} />,
                            help: <FormattedMessage {...settingDefinitions.showCloneCounter.help} />
                        })
                    }
                ]
            },
            {
                headerMessage: 'headerStageSound',
                settings: [
                    {
                        component: StageControlBooleanSetting,
                        props: () => ({
                            settingId: 'volume_slider',
                            label: <FormattedMessage {...settingDefinitions.showVolumeSlider.label} />,
                            help: <FormattedMessage {...settingDefinitions.showVolumeSlider.help} />
                        })
                    },
                    {
                        component: StageControlBooleanSetting,
                        props: () => ({
                            settingId: 'mute_ctrl_click',
                            label: <FormattedMessage {...settingDefinitions.muteCtrlClick.label} />,
                            help: <FormattedMessage {...settingDefinitions.muteCtrlClick.help} />
                        })
                    }
                ]
            },
            {
                headerMessage: 'headerStageScreenshot',
                settings: [
                    {
                        component: StageControlBooleanSetting,
                        props: () => ({
                            settingId: 'screenshot',
                            label: <FormattedMessage {...settingDefinitions.stageScreenshot.label} />,
                            help: <FormattedMessage {...settingDefinitions.stageScreenshot.help} />
                        })
                    },
                    {
                        component: StageControlBooleanSetting,
                        props: () => ({
                            settingId: 'screenshot_notifications',
                            label: <FormattedMessage {...settingDefinitions.screenshotNotifications.label} />,
                            help: <FormattedMessage {...settingDefinitions.screenshotNotifications.help} />
                        })
                    },
                    {
                        component: ScreenshotSoundUrlSetting,
                        props: () => ({})
                    }
                ]
            }
        ]
    },
    palette: {
        sections: [
            {
                headerMessage: 'headerCodeArea',
                settings: [
                    {
                        component: JumpToDefinition,
                        props: props => ({
                            value: props.jumpToDefinition,
                            onChange: props.onJumpToDefinitionChange
                        })
                    }
                ]
            },
            {
                headerMessage: 'headerBlockPalette',
                settings: [
                    {
                        component: HideExtensionButton,
                        props: props => ({
                            value: props.hideExtensionButton,
                            onChange: props.onHideExtensionButtonChange
                        })
                    },
                    {
                        component: HideOperatorArrows,
                        props: props => ({
                            value: props.hideOperatorArrows,
                            onChange: props.onHideOperatorArrowsChange
                        })
                    },
                    {
                        component: TwoColumnCategories,
                        props: props => ({
                            value: props.twoColumnCategories,
                            onChange: props.onTwoColumnCategoriesChange
                        })
                    },
                    {
                        component: UnclipPalette,
                        props: props => ({
                            value: props.unclipPalette,
                            onChange: props.onUnclipPaletteChange
                        })
                    },
                    {
                        component: VanillaPalette,
                        props: props => ({
                            value: props.vanillaPalette,
                            onChange: props.onVanillaPaletteChange
                        })
                    }
                ]
            }
        ]
    },
    editor: {
        sections: [
            {
                headerMessage: 'headerInterface',
                settings: [
                    {
                        component: HideDeleteButton,
                        props: props => ({
                            value: props.hideDeleteButton,
                            onChange: props.onHideDeleteButtonChange
                        })
                    },
                    {
                        component: HideBackpack,
                        props: props => ({
                            value: props.hideBackpack,
                            onChange: props.onHideBackpackChange
                        })
                    }
                ]
            },
            {
                headerMessage: 'headerEditorDefaults',
                settings: [
                    {
                        component: DisableCompiler,
                        props: props => ({
                            value: props.disableCompiler,
                            onChange: props.onDisableCompilerChange
                        })
                    },
                    {
                        component: DisableCloudVariables,
                        props: props => ({
                            value: props.disableCloudVariables,
                            onChange: props.onDisableCloudVariablesChange
                        }),
                        condition: () => !isScratchDesktop()
                    }
                ]
            }
        ]
    },
    styles: {
        sections: [
            {
                headerMessage: 'headerStyles',
                settings: [
                    {
                        component: TabStyleSelect,
                        props: props => ({
                            value: props.tabStyle,
                            onChange: props.onTabStyleChange
                        })
                    },
                    {
                        component: TabLooksSelect,
                        props: props => ({
                            value: props.tabLooks,
                            onChange: props.onTabLooksChange
                        })
                    },
                    {
                        component: WindowStyleSelect,
                        props: props => ({
                            value: props.windowStyle,
                            onChange: props.onWindowStyleChange
                        })
                    }
                ]
            }
        ]
    },
    menuBar: {
        sections: [
            {
                headerMessage: 'headerMenuBarLayout',
                settings: [
                    {
                        component: MenuBarFeatureSettings,
                        props: () => ({ids: ['menu_labels']})
                    },
                    {
                        component: ArrangeMenuItems,
                        props: () => ({})
                    }
                ]
            },
            {
                headerMessage: 'headerMenuBarItems',
                settings: [
                    {
                        component: MenuBarFeatureSettings,
                        props: () => ({
                            ids: [
                                'show_block_count',
                                'show_costume_count',
                                'show_sound_count',
                                'show_complexity_score'
                            ]
                        })
                    }
                ]
            }
        ]
    },
    experimental: {
        sections: [
            {
                headerMessage: 'headerExperimental',
                settings: [
                    {
                        component: RealLayerIndexes,
                        props: props => ({
                            value: props.realLayerIndexes,
                            onChange: props.onRealLayerIndexesChange
                        })
                    },
                    {
                        component: CaseSensitiveLists,
                        props: props => ({
                            value: props.caseSensitiveLists,
                            onChange: props.onCaseSensitiveListsChange
                        })
                    }
                ]
            }
        ]
    }
};

// Sidebar ids of the pages built from pageConfigurations.
const CONFIGURED_PAGE_VIEWS = {
    general: 'general',
    editor: 'editor',
    stage: 'stage',
    palette: 'palette',
    styles: 'appearance',
    menuBar: 'menuBar',
    experimental: 'experimental'
};

const DEBUGGER_ROWS = DEBUGGER_SETTINGS.filter(setting =>
    !['stage_pause_button', 'stage_step_button'].includes(setting.id));

const visibleSections = (config, props) => config.sections.map(section => ({
    ...section,
    settings: section.settings.filter(setting => !setting.condition || setting.condition(props))
})).filter(section => section.settings.length);

const getSettingsPageText = (intl, props) => {
    const pageText = {};
    for (const [configId, view] of Object.entries(CONFIGURED_PAGE_VIEWS)) {
        const text = [];
        for (const section of visibleSections(pageConfigurations[configId], props)) {
            text.push(intl.formatMessage(messages[section.headerMessage]));
            for (const setting of section.settings) {
                if (setting.component === DebuggerBooleanSetting || setting.component === StageControlBooleanSetting) {
                    const {label, help} = setting.props(props);
                    text.push(intl.formatMessage(label.props), intl.formatMessage(help.props));
                }
                for (const message of setting.component.searchMessages || []) {
                    text.push(intl.formatMessage(message));
                }
            }
        }
        pageText[view] = text;
    }
    pageText.debugger = DEBUGGER_ROWS.map(setting => `${setting.label} ${setting.help}`);
    pageText.variableManager = VARIABLE_MANAGER_SETTINGS.map(setting => `${setting.label} ${setting.help}`);
    return pageText;
};

const UnwrappedPageRenderer = ({config, intl, ...props}) => (
    <Box className={styles.body}>
        {visibleSections(config, props).map((section, sectionIdx) => (
            <React.Fragment key={sectionIdx}>
                <Header>
                    {intl.formatMessage(messages[section.headerMessage])}
                </Header>
                {section.settings.map((setting, settingIdx) => {
                    const SettingComponent = setting.component;
                    const settingProps = setting.props(props);

                    return (<SettingComponent
                        key={settingIdx}
                        {...settingProps}
                    />);
                })}
            </React.Fragment>
        ))}
    </Box>
);

UnwrappedPageRenderer.propTypes = {
    config: PropTypes.object.isRequired,
    intl: intlShape.isRequired
};

const PageRenderer = injectIntl(UnwrappedPageRenderer);

const GeneralPage = props => (<PageRenderer
    config={pageConfigurations.general}
    {...props}
/>);
const ExperimentalPage = props => (<PageRenderer
    config={pageConfigurations.experimental}
    {...props}
/>);
const EditorPage = props => (<PageRenderer
    config={pageConfigurations.editor}
    {...props}
/>);
const StylesPage = props => (<PageRenderer
    config={pageConfigurations.styles}
    {...props}
/>);
const MenuBarPage = props => (<PageRenderer
    config={pageConfigurations.menuBar}
    {...props}
/>);

const UnwrappedDebuggerPage = ({intl}) => (
    <Box className={styles.body}>
        <Header>{intl.formatMessage(messages.headerDebugger)}</Header>
        {DEBUGGER_ROWS.map(setting => (
            <DebuggerBooleanSetting
                key={setting.id}
                settingId={setting.id}
                label={setting.label}
                help={setting.help}
            />
        ))}
    </Box>
);

UnwrappedDebuggerPage.propTypes = {
    intl: intlShape.isRequired
};

const DebuggerPage = injectIntl(UnwrappedDebuggerPage);

const SettingsRouter = ({view, ...handlers}) => {
    switch (view) {
    case 'general':
        return <GeneralPage {...handlers} />;
    case 'language':
        return <LanguagePage />;
    case 'shortcuts':
        return <ShortcutManager />;
    case 'privacy':
        return <PrivacyPage />;
    case 'theme':
        return (
            <React.Fragment>
                <ColorThemePage />
                <MenuBarPage {...handlers} />
            </React.Fragment>
        );
    case 'customThemes':
        return <CustomThemesSettingsPage />;
    case 'appearance':
        return <StylesPage {...handlers} />;
    case 'blocks':
        return <ThemePage />;
    case 'wallpaper':
        return <WallpaperPage />;
    case 'fonts':
        return <FontsPage />;
    case 'editor':
        return <EditorPage {...handlers} />;
    case 'stage':
    case 'palette':
        return (
            <PageRenderer
                config={pageConfigurations[view]}
                {...handlers}
            />
        );
    case 'loadingScreen':
        return <LoadingScreenPage />;
    case 'debugger':
        return <DebuggerPage {...handlers} />;
    case 'versionControl':
        return <VersionControlPage {...handlers} />;
    case 'autosave':
        return <AutosavePage {...handlers} />;
    case 'variableManager':
        return <VariableManagerPage {...handlers} />;
    case 'desktop':
        return <DesktopPage {...handlers} />;
    case 'experimental':
        return <ExperimentalPage {...handlers} />;
    default:
        return null;
    }
};

SettingsRouter.propTypes = {
    view: PropTypes.string.isRequired,
    onStoreProjectOptions: PropTypes.func
};

class SettingsModalComponent extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleNavigate',
            'handleSearchChange',
            'handleSearchKeyDown',
            'handleSelectSearchResult',
            'handleStoreProjectOptions',
            'handleMobileBack'
        ]);

        this.panel = React.createRef();
        this.search = React.createRef();
        this.navigateHandlers = new Map();
        this.searchResultHandlers = new Map();

        const requestedView = takeSettingsModalInitialView();
        const id = requestedView === 'menuBar' ? 'theme' : requestedView;
        const valid = this.getPages().some(page => page.tabs.some(tab => tab.id === id));
        this.openMenuBar = requestedView === 'menuBar';
        this.state = {
            currentView: valid && id !== 'addons' ? id : 'general',
            mobileView: requestedView ? 'content' : 'list',
            searchQuery: ''
        };
    }

    componentDidMount () {
        if (this.openMenuBar) this.handleNavigate('menuBar', true);
    }

    getPages () {
        return getSettingsPages(this.props.intl, typeof window.EditorPreload !== 'undefined',
            Boolean(this.props.onClickAddonSettings));
    }

    getSearchResults (pages) {
        const {intl} = this.props;
        return searchSettingsPages(getSearchEntries(pages, intl), this.state.searchQuery,
            getSettingsPageText(intl, this.props));
    }

    handleNavigate (id, focus = false) {
        if (id === 'addons' || id.startsWith('addon:')) {
            this.props.onClose();
            if (id === 'addons') this.props.onClickAddonSettings();
            else this.props.onClickAddonSettings(id.slice(6));
            return;
        }
        const currentView = id === 'menuBar' ? 'theme' : id;
        this.setState({currentView, mobileView: 'content'}, () => {
            const panel = this.panel.current;
            if (!panel) return;
            panel.scrollTop = 0;
            if (focus) panel.focus({preventScroll: true});
            if (this.state.searchQuery && focus && id !== 'menuBar') {
                const rows = panel.querySelectorAll(`.${styles.setting}, .${styles.menuBarSettingRow}, summary`);
                const candidates = Array.from(rows).map(row => ({row, label: row.textContent}));
                const [match] = searchSettingsPages(candidates, this.state.searchQuery);
                if (match) {
                    const control = match.row.querySelector('input:enabled, button:enabled') || match.row;
                    if (control.tabIndex >= 0) control.focus({preventScroll: true});
                    match.row.scrollIntoView({block: 'center'});
                    return;
                }
            }
            if (id === 'menuBar') {
                const menu = panel.querySelector('[data-menu-appearance]');
                if (menu) {
                    menu.focus({preventScroll: true});
                    menu.scrollIntoView({block: 'start'});
                }
            }
        });
    }

    // Sidebar items get one cached click handler per page id, so their onClick stays the same between renders.
    getNavigateHandler (id) {
        if (!this.navigateHandlers.has(id)) {
            this.navigateHandlers.set(id, event => {
                this.lastItem = event?.currentTarget;
                this.handleNavigate(id, true);
            });
        }
        return this.navigateHandlers.get(id);
    }

    getSearchResultHandler (id) {
        if (!this.searchResultHandlers.has(id)) {
            this.searchResultHandlers.set(id, () => this.handleSelectSearchResult(id));
        }
        return this.searchResultHandlers.get(id);
    }

    handleSearchChange (e) {
        this.setState({searchQuery: e.target.value});
    }

    handleSearchKeyDown (e) {
        if (e.key !== 'Enter') return;
        const pages = this.getPages();
        const [firstResult] = this.getSearchResults(pages);
        if (firstResult) {
            e.preventDefault();
            this.handleSelectSearchResult(firstResult.id);
        }
    }

    handleSelectSearchResult (id) {
        this.lastItem = this.search.current;
        this.handleNavigate(id, true);
    }

    handleMobileBack () {
        this.setState({mobileView: 'list'}, () => {
            const target = this.lastItem || this.search.current;
            if (target) target.focus();
        });
    }

    handleStoreProjectOptions () {
        this.props.onStoreProjectOptions();
    }

    render () {
        const {intl} = this.props;
        const {currentView, searchQuery} = this.state;

        const pages = this.getPages();
        const activePage = pages.find(page => page.tabs.some(tab => tab.id === currentView));
        const tabbed = activePage.tabs.length > 1;
        const searchResults = searchQuery.trim() ? this.getSearchResults(pages) : null;

        return (
            <Modal
                className={styles.modalContent}
                onRequestClose={this.props.onClose}
                contentLabel={intl.formatMessage(messages.title)}
                id="settingsModal"
                width={880}
                height={550}
            >
                <ModalSidebarLayout mobileView={this.state.mobileView}>
                    <ModalSidebar
                        ariaLabel={intl.formatMessage(messages.sections)}
                        width="wide"
                        header={
                            <div className={styles.sidebarSearch}>
                                <Search
                                    aria-hidden="true"
                                    className={styles.sidebarSearchIcon}
                                    size={15}
                                />
                                <input
                                    ref={this.search}
                                    aria-label={intl.formatMessage(messages.search)}
                                    className={styles.sidebarSearchInput}
                                    placeholder={intl.formatMessage(messages.search)}
                                    type="search"
                                    value={searchQuery}
                                    onChange={this.handleSearchChange}
                                    onKeyDown={this.handleSearchKeyDown}
                                />
                            </div>
                        }
                    >
                        {searchResults ? (
                            searchResults.length > 0 ? searchResults.map(result => (
                                <ModalSidebarItem
                                    key={result.id}
                                    icon={result.icon}
                                    label={result.label}
                                    selected={currentView === (result.id === 'menuBar' ? 'theme' : result.id)}
                                    onClick={this.getSearchResultHandler(result.id)}
                                />
                            )) : (
                                <p
                                    className={styles.sidebarNoResults}
                                    role="status"
                                >
                                    {intl.formatMessage(messages.noResults)}
                                </p>
                            )
                        ) : pages.map(page => (
                            <ModalSidebarItem
                                key={page.id}
                                icon={page.icon}
                                label={page.label}
                                selected={page === activePage}
                                onClick={this.getNavigateHandler(page.tabs[0].id)}
                            />
                        ))}
                    </ModalSidebar>
                    <ModalSidebarContent className={styles.contentArea}>
                        <button
                            type="button"
                            className={styles.mobileBackButton}
                            onClick={this.handleMobileBack}
                        >
                            <ChevronLeft size={18} />
                            <FormattedMessage
                                defaultMessage="Settings"
                                description="Back button in the settings window on mobile"
                                id="tw.settingsModal.back"
                            />
                        </button>
                        {tabbed && (
                            <SettingsTabs
                                page={activePage}
                                currentView={currentView}
                                onNavigate={this.handleNavigate}
                            />
                        )}
                        <div
                            ref={this.panel}
                            className={styles.panel}
                            role={tabbed ? 'tabpanel' : 'region'}
                            aria-label={tabbed ? null : activePage.label}
                            aria-labelledby={tabbed ? `mw-settings-tab-${currentView}` : null}
                            id="mw-settings-panel"
                            tabIndex={0}
                        >
                            <SettingsRouter
                                key={currentView}
                                view={currentView}
                                {...this.props}
                                onStoreProjectOptions={this.handleStoreProjectOptions}
                            />
                            <BuildVersionFooter />
                        </div>
                    </ModalSidebarContent>
                </ModalSidebarLayout>
            </Modal>
        );
    }
}

SettingsModalComponent.propTypes = {
    intl: intlShape,
    onClose: PropTypes.func,
    onClickAddonSettings: PropTypes.func,
    isEmbedded: PropTypes.bool,
    framerate: PropTypes.number,
    onFramerateChange: PropTypes.func,
    onCustomizeFramerate: PropTypes.func,
    highQualityPen: PropTypes.bool,
    onHighQualityPenChange: PropTypes.func,
    interpolation: PropTypes.bool,
    onInterpolationChange: PropTypes.func,
    infiniteClones: PropTypes.bool,
    onInfiniteClonesChange: PropTypes.func,
    removeFencing: PropTypes.bool,
    onRemoveFencingChange: PropTypes.func,
    removeLimits: PropTypes.bool,
    onRemoveLimitsChange: PropTypes.func,
    warpTimer: PropTypes.bool,
    onWarpTimerChange: PropTypes.func,
    caseSensitiveLists: PropTypes.bool,
    onCaseSensitiveListsChange: PropTypes.func,
    realLayerIndexes: PropTypes.bool,
    onRealLayerIndexesChange: PropTypes.func,
    squareStageCorners: PropTypes.bool,
    onSquareStageCornersChange: PropTypes.func,
    hideDeleteButton: PropTypes.bool,
    onHideDeleteButtonChange: PropTypes.func,
    hideExtensionButton: PropTypes.bool,
    onHideExtensionButtonChange: PropTypes.func,
    unclipPalette: PropTypes.bool,
    onUnclipPaletteChange: PropTypes.func,
    jumpToDefinition: PropTypes.bool,
    onJumpToDefinitionChange: PropTypes.func,
    twoColumnCategories: PropTypes.bool,
    onTwoColumnCategoriesChange: PropTypes.func,
    hideBackpack: PropTypes.bool,
    onHideBackpackChange: PropTypes.func,
    hideOperatorArrows: PropTypes.bool,
    onHideOperatorArrowsChange: PropTypes.func,
    disableCompiler: PropTypes.bool,
    onDisableCompilerChange: PropTypes.func,
    disableCloudVariables: PropTypes.bool,
    onDisableCloudVariablesChange: PropTypes.func,
    vanillaPalette: PropTypes.bool,
    onVanillaPaletteChange: PropTypes.func,
    tabStyle: PropTypes.string,
    onTabStyleChange: PropTypes.func,
    tabLooks: PropTypes.string,
    onTabLooksChange: PropTypes.func,
    windowStyle: PropTypes.string,
    onWindowStyleChange: PropTypes.func,
    customStageSizeEnabled: PropTypes.bool,
    stageWidth: PropTypes.number,
    onStageWidthChange: PropTypes.func,
    stageHeight: PropTypes.number,
    onStageHeightChange: PropTypes.func,
    onStoreProjectOptions: PropTypes.func,
    storeThemeInProject: PropTypes.bool,
    onStoreThemeInProjectChange: PropTypes.func
};

export default injectIntl(SettingsModalComponent);

export {CustomFPS, SettingsModalComponent};
