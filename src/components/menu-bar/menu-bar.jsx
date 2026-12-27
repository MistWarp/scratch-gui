import blockCountStyles from './block-count.module.css';
import {withProjectReplacement} from '../../lib/project-replacement.js';
import {withHistoryWorkspace} from '../../modules/project-history';
import {isProjectOperationActive, withProjectOperation} from '../../lib/project-operation.js';
/* eslint-disable react/no-unused-prop-types */
/* eslint-disable no-unused-vars */
import classNames from 'classnames';
import {connect} from 'react-redux';
import {compose} from 'redux';
import {defineMessages, FormattedMessage, injectIntl, intlShape} from 'react-intl';
import PropTypes from 'prop-types';
import bindAll from 'lodash.bindall';
import {isMac} from '../../lib/utils/browser';
import React from 'react';

import VM from 'scratch-vm';

import Box from '../box/box.jsx';
import Button from '../button/button.jsx';
import CommunityButton from './community-button.jsx';
import openMistWarpShareWindow from '../../lib/mw/open-mw-share-window.js';
import {FIT_STEPS, fitStepsAttribute, measureMenuSlack, nextFitLevel} from '../../lib/mw/menu-bar-fit.js';
import {
    getRememberedPlatformProjectState,
    getMistWarpAction,
    rememberPlatformProject
} from '../../lib/community/publish.js';
import {getProject as getMistWarpProject} from '../../lib/community/api.js';
import communityEnabled from '../../lib/community/enabled.js';
import {projectPageUrl} from '../../lib/community/developer-view-url.js';
import Divider from '../divider/divider.jsx';
import MenuBarMenu from './menu-bar-menu.jsx';
import MenuLabel from './tw-menu-label.jsx';
import {MenuItem, MenuSection, Submenu} from '../menu/menu.jsx';
import ProjectTitleInput from './project-title-input.jsx';
import AuthorInfo from './author-info.jsx';
import SB3Downloader from '../../containers/sb3-downloader.jsx';
import DeletionRestorer from '../../containers/deletion-restorer.jsx';
import TurboMode from '../../containers/turbo-mode.jsx';
import MenuBarHOC from '../../containers/menu-bar-hoc.jsx';
import SettingsMenu from './settings-menu.jsx';
import HelpMenu from './help-menu.jsx';
import TWViewCounter from './tw-view-counter.jsx';

import ChangeUsername from '../../containers/tw-change-username.jsx';
import CloudVariablesToggler from '../../containers/tw-cloud-toggler.jsx';
import TWSaveStatus from './tw-save-status.jsx';
import CollaborationContainer from '../../containers/collaboration-container.jsx';
import {
    commitProject,
    getDefaultAuthor,
    repoExists,
    getRemotes,
    push as gitPush,
    pull as gitPull,
    REPO_DIR as GIT_REPO_DIR,
    getFs as getGitFs
} from '../../lib/git/browser-git';
import {authForRemoteUrl} from '../../lib/git/sync-remotes.js';
import {buildSb3FromFractchTree} from '../../lib/git/fractch-tree';
import {createMwp} from '../../lib/git/mwp.js';
import {
    ensureProjectHistoryHydrated,
    getProjectHistoryState,
    preloadProjectHistory,
    subscribeProjectHistory
} from '../../lib/git/project-history.js';
import downloadBlob from '../../lib/utils/download-blob.js';
import {projectFilename} from '../../lib/utils/safe-filename.js';
import RestorePointAPI from '../../lib/api/restore-points';
import {getShortcutKey} from '../../lib/shortcuts/registry.js';
import formatShortcutDisplay from '../../lib/shortcuts/display.js';
import {isBlocksEditorVisible, isCodeMode} from '../../lib/editor-visibility.js';
import ModeSwitch from '../code-mode/mode-switch.jsx';
import codeModeMessages from '../code-mode/messages.js';

import TWDesktopSettings from './tw-desktop-settings.jsx';
import RoturAccount from './mw-rotur-account.jsx';
import MwEditorNav from './mw-editor-nav.jsx';
import {hasRotur} from '../../lib/rotur/availability.js';
import CollabPresence from './mw-collab-presence.jsx';

import {FEEDBACK_URL, WEBSITE} from '../../lib/constants/brand.js';

import {
    openSettingsModal,
    openRestorePointModal,
    openProjectMetadataModal,
    openGitModal,
    openExtensionManagerModal,
    openExtensionLibrary,
    openVariableManagerModal,
    openProductsModal,
    openGameItemsModal,
    openSimpleDialog
} from '../../reducers/modals';
import {openCollaborationModal} from '../../reducers/collaboration';
import {setPlayer} from '../../reducers/mode';
import {
    getIsUpdating,
    getIsShowingProject,
    requestNewProject
} from '../../reducers/project-state';
import {
    openAboutMenu,
    closeAboutMenu,
    aboutMenuOpen,
    openAccountMenu,
    closeAccountMenu,
    accountMenuOpen,
    openFileMenu,
    closeFileMenu,
    fileMenuOpen,
    openWorkspaceBookmarksMenu,
    closeWorkspaceBookmarksMenu,
    workspaceBookmarksMenuOpen,
    openEditMenu,
    closeEditMenu,
    editMenuOpen,
    openLoginMenu,
    closeLoginMenu,
    loginMenuOpen,
    errorsMenuOpen,
    openErrorsMenu,
    closeErrorsMenu,
    openToolsMenu,
    closeToolsMenu,
    toolsMenuOpen
} from '../../reducers/menus';
import {setFileHandle} from '../../reducers/tw.js';
import {setProjectUnchanged} from '../../reducers/project-changed';
import {showStandardAlert, showAlertWithTimeout, closeAlertWithId} from '../../reducers/alerts';
import {removeRestore} from '../../reducers/restore-deletion';
import {nextUndoSource, undoLatest} from '../../lib/undo-history';
import {latestRedo, latestUndo, subscribeCodeHistory} from '../../lib/code-mode/code-history.js';
import {describeCodeEntry, textUndo} from '../../lib/code-mode/undo-scope.js';
import {isStayedInProjectError, lockedEditor, lockedGuest, runInProject} from '../../lib/locked-editor.js';
import {runShortcut} from '../../lib/shortcuts/event-router.js';
import {isCollaborating as isCodeLocked} from '../../lib/code-mode/apply-pipeline.js';
import {runCodeHistory} from '../../lib/code-mode/code-dialogs.js';
import collectMetadata from '../../lib/collect-metadata';
import LazyScratchBlocks from '../../lib/tw-lazy-scratch-blocks';
import {mediaRecorderSupported} from '../../addons/environment.js';
import addonEnglish from '../../addons/addons-l10n/en.json';
import initBlockCount from '../../lib/menu-bar/block-count-analysis.js';
import {
    getSetting as getMenuBarSetting,
    getSettings as getMenuBarSettings,
    onSettingsChanged
} from '../../lib/menu-bar/settings.js';

import MediaRecorderButton from './media-recorder.jsx';
import {
    bookmarkShortcutHint,
    WorkspaceBookmarkCategory,
    WorkspaceBookmarkItem
} from './workspace-bookmark-item.jsx';

import {
    createWorkspaceBookmarksExportData,
    downloadJsonObject,
    getWorkspaceBookmarkShortcut,
    loadWorkspaceBookmarksPayload,
    mergeWorkspaceBookmarksPayload,
    writeWorkspaceBookmarksToStage
} from '../../lib/mw/workspace-bookmarks.js';

import styles from './menu-bar.css';

// import mystuffIcon from './icon--mystuff.png';
// import profileIcon from './icon--profile.png';

import ChevronDown from './ChevronDown.jsx';

import mistwarpLogo from '../../community/assets/mistwarp-logo.png';

import {
    FilePen, PencilRuler, TriangleAlert, Info,
    FilePlusCorner, Upload, RefreshCcw, ClockPlus, Package, FileInput,
    Save, ArchiveRestore, UserPen, Cloud, PackagePlus, Puzzle,
    GitBranch, FileCog, Bug, Database, Undo, Redo, Handshake, Wrench,
    Download, AppWindow, Computer, Shield, Code, Code2,
    Blocks as BlocksIcon, Menu as MenuIcon, Globe, ExternalLink, Video,
    ShoppingBag, Backpack, Check, Zap,
    Bookmark, BookmarkPlus, Trash2, FolderOpen, FilePlus2
} from 'lucide-react';
import {countAllProblems} from '../../reducers/extension-dev.js';
import {openExtension, openNewExtension} from '../../lib/extension-dev/actions.js';
import extensionDevMessages from '../extension-dev/messages.js';

import sharedMessages from '../../lib/constants/shared-messages';

import SeeInsideButton from './tw-see-inside.jsx';
import {keepingCloudIdentity} from '../../modules/cloud-server';
import {projectSession} from '../../modules/project-session';
import {spriteUndo} from '../../modules/sprite-undo';

const twMessages = defineMessages({
    compileError: {
        id: 'tw.menuBar.compileError',
        defaultMessage: '{sprite}: {error}',
        description: 'Error message in error menu'
    },
    gitPushFailed: {
        id: 'mw.menuBar.gitPushFailed',
        defaultMessage: 'Push failed. {error}',
        description: 'Toast shown when pushing the project to git fails. {error} is the error message.'
    },
    gitPullFailed: {
        id: 'mw.menuBar.gitPullFailed',
        defaultMessage: 'Pull failed. {error}',
        description: 'Toast shown when pulling the project from git fails. {error} is the error message.'
    },
    gitCommitFailed: {
        id: 'mw.menuBar.gitCommitFailed',
        defaultMessage: 'Commit failed. {error}',
        description: 'Toast shown when committing the project to git fails. {error} is the error message.'
    },
    noChanges: {
        id: 'mw.menuBar.noChanges',
        defaultMessage: 'There are no new changes to save.',
        description: 'Explanation under the disabled Save to MistWarp menu item when nothing changed'
    },
    gitCommitPromptMessage: {
        id: 'mw.menuBar.gitCommit.promptMessage',
        defaultMessage: 'Add a short message describing this version.',
        description: 'Text in the prompt asking for a git commit message from the File menu'
    },
    gitPullConfirmTitle: {
        id: 'mw.menuBar.gitPull.confirmTitle',
        defaultMessage: 'Replace code with the remote version?',
        description: 'Title of the confirmation before git pull replaces the open project'
    },
    saveMwpFailed: {
        id: 'mw.menuBar.saveMwpFailed',
        defaultMessage: 'Could not save MistWarp project: {error}',
        description: 'Toast shown when saving the .mwp project file fails. {error} is the error message.'
    },
    mwpFileType: {
        id: 'mw.menuBar.mwpFileType',
        defaultMessage: 'MistWarp Project',
        description: 'File type name shown in the save dialog for .mwp project files'
    },
    newProjectConfirm: {
        id: 'mw.menuBar.newProject.confirm',
        // eslint-disable-next-line max-len
        defaultMessage: 'Starting a new project closes this workspace. A device backup will keep your current code. The saved MistWarp project stays unchanged. Cancel to keep editing.',
        description: 'Confirmation shown before File > New replaces a project with unsaved changes'
    },
    newProjectNoBackupTitle: {
        id: 'mw.menuBar.newProject.noBackupTitle',
        defaultMessage: 'Start anyway without a backup?',
        description: 'Title of the confirmation shown when File > New cannot back up the current project'
    },
    newProjectNoBackup: {
        id: 'mw.menuBar.newProject.noBackup',
        // eslint-disable-next-line max-len
        defaultMessage: 'A device backup of your current project could not be made, for example because this browser is in private mode or out of storage. If you start a new project now, changes you have not saved will be lost.',
        description: 'Explanation shown when File > New cannot back up the current project'
    },
    newProjectNoBackupConfirm: {
        id: 'mw.menuBar.newProject.noBackupConfirm',
        defaultMessage: 'Start without a backup',
        description: 'Button that starts a new project even though the current one could not be backed up'
    },
    newProjectFailed: {
        id: 'mw.menuBar.newProject.failed',
        defaultMessage: 'Could not start a new project. Your current project is still open.',
        description: 'Toast shown when File > New fails'
    },
    applyBeforeUndo: {
        id: 'mw.menuBar.applyBeforeUndo',
        defaultMessage: 'Fix the problems in your code to undo the last change',
        description: 'Shown under a disabled Undo or Redo in the Edit menu when the open file has text that is not live'
    },
    stageName: {
        id: 'mw.menuBar.stageName',
        defaultMessage: 'Stage',
        description: 'Name of the Stage in Edit menu Undo and Redo labels, such as Undo apply to Stage'
    },
    undoTyping: {
        id: 'mw.menuBar.undoTyping',
        defaultMessage: 'Undo typing',
        description: 'Edit menu Undo label when it undoes typing in the open Code mode script tab'
    },
    redoTyping: {
        id: 'mw.menuBar.redoTyping',
        defaultMessage: 'Redo typing',
        description: 'Edit menu Redo label when it redoes typing in the open Code mode script tab'
    },
    undoApplyFile: {
        id: 'mw.menuBar.undoApplyFile',
        defaultMessage: 'Undo code change to {name}',
        description: 'Edit menu Undo label when it undoes the latest apply of a script file. {name} is the sprite.'
    },
    redoApplyFile: {
        id: 'mw.menuBar.redoApplyFile',
        defaultMessage: 'Redo code change to {name}',
        description: 'Edit menu Redo label when it redoes an apply of a script file. {name} is the sprite.'
    },
    undoApplyFiles: {
        id: 'mw.menuBar.undoApplyFiles',
        defaultMessage: 'Undo code change to {count} files',
        description: 'Edit menu Undo label when it undoes a code change to several script files'
    },
    redoApplyFiles: {
        id: 'mw.menuBar.redoApplyFiles',
        defaultMessage: 'Redo code change to {count} files',
        description: 'Edit menu Redo label when it redoes a code change to several script files'
    },
    undoExtensionChange: {
        id: 'mw.menuBar.undoExtensionChange',
        defaultMessage: 'Undo change to {name}',
        description: 'Edit menu Undo label when it undoes an applied change to an extension. {name} is the extension.'
    },
    redoExtensionChange: {
        id: 'mw.menuBar.redoExtensionChange',
        defaultMessage: 'Redo change to {name}',
        description: 'Edit menu Redo label when it redoes an applied change to an extension. {name} is the extension.'
    },
    codeHistoryCollaborating: {
        id: 'mw.menuBar.codeHistoryCollaborating',
        defaultMessage: 'Unavailable during collaboration',
        description: 'Explanation under Undo and Redo while a collaboration session blocks undoing code changes'
    },
    codeTabOnly: {
        id: 'mw.menuBar.scriptsTabOnly',
        defaultMessage: 'Available on the Scripts tab',
        description: 'Explanation under Undo and Redo in the Edit menu while the Costumes or Sounds tab is open'
    },
    cloudSettings: {
        id: 'mw.menuBar.cloudSettings',
        defaultMessage: 'Cloud variable settings',
        description: 'Edit menu item that opens the editor settings where cloud variables can be turned off'
    }
});

const bookmarkMessages = defineMessages({
    defaultName: {
        id: 'tw.workspaceBookmarks.defaultName',
        defaultMessage: 'Bookmark {number}',
        description: 'Suggested name for a new workspace bookmark. {number} is its position in the list.'
    },
    empty: {
        id: 'tw.workspaceBookmarks.empty',
        defaultMessage: 'No bookmarks yet',
        description: 'Shown in the Bookmarks menu when the project has no workspace bookmarks'
    },
    emptyHelp: {
        id: 'tw.workspaceBookmarks.emptyHelp',
        defaultMessage: 'A bookmark remembers a sprite and where you are in its code.',
        description: 'Explanation under the empty Bookmarks menu'
    },
    add: {
        id: 'tw.workspaceBookmarks.add',
        defaultMessage: 'Bookmark this view',
        description: 'Bookmarks menu item that saves the current sprite and code position'
    },
    export: {
        id: 'tw.workspaceBookmarks.export',
        defaultMessage: 'Export bookmarks',
        description: 'Bookmarks menu item that downloads the bookmarks as a file'
    },
    import: {
        id: 'tw.workspaceBookmarks.import',
        defaultMessage: 'Import bookmarks',
        description: 'Bookmarks menu item that adds bookmarks from a file'
    },
    clearAll: {
        id: 'tw.workspaceBookmarks.clearAll',
        defaultMessage: 'Delete all bookmarks',
        description: 'Bookmarks menu item that deletes every workspace bookmark in the project'
    },
    unreadable: {
        id: 'tw.workspaceBookmarks.unreadable',
        // eslint-disable-next-line max-len
        defaultMessage: 'The bookmarks saved in this project could not be read, so bookmarks cannot be changed here. They are left as they are.',
        description: 'Alert when the bookmarks stored in a project are damaged'
    }
});

const menuLabelMessages = defineMessages({
    undo: {
        defaultMessage: 'Undo',
        description: 'Menu bar item for undoing',
        id: 'gui.menuBar.undo'
    },
    redo: {
        defaultMessage: 'Redo',
        description: 'Menu bar item for redoing',
        id: 'gui.menuBar.redo'
    },
    about: {
        id: 'gui.menuBar.about',
        defaultMessage: 'About'
    },
    bookmarks: {
        id: 'tw.workspaceBookmarks.menuLabel',
        defaultMessage: 'Bookmarks',
        description: 'Workspace bookmarks menu label'
    },
    edit: {
        id: 'gui.menuBar.edit',
        defaultMessage: 'Edit',
        description: 'Text for edit dropdown menu'
    },
    errors: {
        id: 'tw.menuBar.errors',
        defaultMessage: 'Project errors'
    },
    file: {
        id: 'gui.menuBar.file',
        defaultMessage: 'File',
        description: 'Text for file dropdown menu'
    },
    more: {
        id: 'mw.menuBar.more',
        defaultMessage: 'More menus'
    },
    moreTitle: {
        id: 'mw.menuBar.moreTitle',
        defaultMessage: 'More',
        description: 'Tooltip for the menu bar button that reveals the remaining menus'
    },
    home: {
        id: 'mw.menuBar.home',
        defaultMessage: 'MistWarp home',
        description: 'Tooltip for the MistWarp logo link in the menu bar'
    },
    tools: {
        id: 'gui.menuBar.tools',
        defaultMessage: 'Project',
        description: 'Text for project management dropdown menu'
    }
});

const AboutButton = props => (
    <Button
        aria-label={props.label}
        className={classNames(styles.menuBarItem, styles.hoverable)}
        iconClassName={styles.aboutIcon}
        iconElem={Info}
        title={props.label}
        onClick={props.onClick}
    />
);

AboutButton.propTypes = {
    label: PropTypes.string.isRequired,
    onClick: PropTypes.func.isRequired
};

// Unlike <MenuItem href="">, this uses an actual <a>
const MenuItemLink = props => (
    <a
        href={props.href}
        rel="noreferrer"
        target="_blank"
        className={styles.menuItemLink}
    >
        <MenuItem>{props.children}</MenuItem>
    </a>
);

MenuItemLink.propTypes = {
    children: PropTypes.node.isRequired,
    href: PropTypes.string.isRequired
};


const shortcutHint = (shortcutId, customShortcuts) =>
    formatShortcutDisplay(getShortcutKey(shortcutId, customShortcuts));

const COLLAPSE_MENU_WIDTH = 700;
const PROJECT_HANDLERS = [
    'handleClickBlockCount', 'handleClickDebugger', 'handleClickMediaRecorder', 'handleClickProjectMetadata',
    'handleClickRedo', 'handleClickToggleEditorMode', 'handleClickTurbo', 'handleClickUndo',
    'handleClickVariableManager', 'handleNewExtension', 'handleOpenExtensionLibrary', 'handleOpenExtensionManager',
    'handleOpenExtensionProblems', 'handleRestoreDeleted', 'handleAddWorkspaceBookmark',
    'handleClearAllWorkspaceBookmarks', 'handleDeleteWorkspaceBookmark', 'handleEditWorkspaceBookmark',
    'handleExportWorkspaceBookmarks', 'handleMergeWorkspaceBookmarks', 'handleSwitchWorkspaceBookmark',
    'handleToggleWorkspaceBookmarkCategoryCollapsed'
];
const KEEPS_BOOKMARKS_OPEN = ['handleDeleteWorkspaceBookmark', 'handleToggleWorkspaceBookmarkCategoryCollapsed'];
const addonMessage = (intl, addonId) => (id, values) => intl.formatMessage({
    id: `${addonId}/${id}`,
    defaultMessage: addonEnglish[`${addonId}/${id}`] || id
}, values);

class MenuBar extends React.Component {
    constructor (props) {
        super(props);
        const history = getProjectHistoryState();
        const historyData = history.phase === 'ready' && history.data ? history.data : null;
        this.state = {
            workspaceBookmarks: [],
            workspaceBookmarksCategories: ['General'],
            workspaceBookmarksCollapsedCategories: [],
            canUndo: true,
            canRedo: true,
            gitRepoExists: Boolean(historyData && historyData.status && historyData.status.initialized),
            gitRemotes: historyData && Array.isArray(historyData.remotes) ? historyData.remotes : [],
            mwpFileHandle: null,
            menuCollapsed: false,
            menuFitLevel: 0,
            moreMenuOpen: false,
            exportMenuOpen: false,
            locked: this.readLocked(),
            mediaRecorderOpenRequest: 0,
            menuBarSettings: getMenuBarSettings(),
            mistwarpProject: getRememberedPlatformProjectState()
        };
        this.menuBarRef = React.createRef();
        this.mainMenuRef = React.createRef();
        this.accountGroupRef = React.createRef();
        this.menuFitSavings = [];
        this.menuFitPending = null;
        this.blockCountRef = React.createRef();
        this.blockCountController = null;
        this.mwpSaving = false;
        this.gitActionInFlight = false;
        this.disposeMenuBarSettings = null;
        this.menuResizeObserver = null;
        this.workspaceBookmarksProjectListener = null;
        // False until the open project's bookmarks have been read, so saving
        // can never replace them with an empty or stale list.
        this.workspaceBookmarksReadable = false;
        this.undoRedoChangeListener = null;
        this.undoRedoWorkspace = null;
        this.unmounted = false;
        bindAll(this, [
            'handleDocumentMouseDown',
            'handleToggleMoreMenu',
            'scheduleMenuFit',
            'handleClickSeeInside',
            'handleClickNew',
            'handleClickNewWindow',
            'handleClickLoadFromComputer',
            'handleClickPackager',
            'handleToggleExportMenu',
            'handleCloseExportMenu',
            'handleClickRestorePoints',
            'handleClickProjectMetadata',
            'handleClickMistWarpShare',
            'handleClickSeeMistWarpPage',
            'refreshMistWarpShared',
            'handleRestoreDeleted',
            'handleClickBlockCount',
            'handleClickTurbo',
            'handleClickUndo',
            'handleClickToggleEditorMode',
            'handleClickRedo',
            'handleClickCollaboration',
            'handleClickAddonSettings',
            'handleClickGitModal',
            'handleClickDebugger',
            'handleClickVariableManager',
            'handleClickProducts',
            'handleClickGameItems',
            'handleClickMediaRecorder',
            'handleOpenExtensionLibrary',
            'handleOpenExtensionManager',
            'handleNewExtension',
            'handleOpenExtensionProblems',
            'handleClickFile',
            'refreshGitMenuState',
            'handleClickGitCommit',
            'handleClickGitPush',
            'handleClickGitPull',
            'handleClickSaveMwp',
            'handleClickSaveMwpAs',
            'handleKeyPress',
            'handleRestoreOption',
            'getSaveToComputerHandler',
            'restoreOptionMessage',
            'loadWorkspaceBookmarksFromProject',
            'saveWorkspaceBookmarksToProject',
            'ensureScratchBlocks',
            'getCurrentWorkspaceBookmarkState',
            'applyWorkspaceBookmarkState',
            'updateUndoRedoState',
            'handleClickWorkspaceBookmarks',
            'handleAddWorkspaceBookmark',
            'handleSwitchWorkspaceBookmark',
            'handleDeleteWorkspaceBookmark',
            'handleEditWorkspaceBookmark',
            'handleToggleWorkspaceBookmarkCategoryCollapsed',
            'handleExportWorkspaceBookmarks',
            'handleImportWorkspaceBookmarks',
            'handleMergeWorkspaceBookmarks',
            'handleClearAllWorkspaceBookmarks',
            'showAlert',
            'showPrompt',
            'showConfirm'
        ]);
        for (const name of PROJECT_HANDLERS) {
            const own = this[name];
            this[name] = (...args) => {
                const plain = args.filter(arg => typeof arg !== 'object' || !arg || !arg.nativeEvent);
                if (!runInProject(this.props.vm, 'menu', {name, args: plain})) return own(...args);
                if (!KEEPS_BOOKMARKS_OPEN.includes(name)) this.props.onRequestCloseWorkspaceBookmarks();
                this.props.onRequestCloseEdit();
                this.props.onRequestCloseTools();
                this.setState({moreMenuOpen: false});
            };
        }
    }
    componentDidMount () {
        this.unmounted = false;
        this.stopWatchingLocked = lockedEditor(this.props.vm).subscribe(() => {
            const locked = this.readLocked();
            this.setState({locked});
            if (locked) {
                this.setState({
                    workspaceBookmarks: locked.bookmarks,
                    workspaceBookmarksCategories: locked.bookmarkCategories,
                    workspaceBookmarksCollapsedCategories: locked.collapsedBookmarkCategories
                });
            }
            if (this.blockCountController) this.blockCountController.update();
        });
        const guest = lockedGuest();
        if (guest) {
            this.stopGuestCommands = guest.onRun((command, value) => {
                if (command === 'menu' && PROJECT_HANDLERS.includes(value.name)) this[value.name](...value.args);
            });
        }
        window.addEventListener('mw:request-new-project', this.handleClickNew);
        document.addEventListener('keydown', this.handleKeyPress);
        document.addEventListener('mousedown', this.handleDocumentMouseDown);
        this.observeMenuBarWidth();
        this.refreshMistWarpShared();
        this.disposeCodeHistory = subscribeCodeHistory(() => {
            if (!this.unmounted) this.setState(state => ({codeHistoryTick: (state.codeHistoryTick || 0) + 1}));
        });
        this.disposeProjectHistory = subscribeProjectHistory(historyState => {
            if (historyState.phase === 'loading') {
                this.setState({gitRepoExists: false, gitRemotes: []});
                return;
            }
            if (historyState.phase !== 'ready' || !historyState.data) return;
            this.setState({
                gitRepoExists: Boolean(historyState.data.status && historyState.data.status.initialized),
                gitRemotes: Array.isArray(historyState.data.remotes) ? historyState.data.remotes : []
            });
        });
        if (this.blockCountRef.current) {
            this.blockCountController = initBlockCount({
                vm: this.props.vm,
                display: this.blockCountRef.current,
                getSetting: getMenuBarSetting,
                getBlockly: this.ensureScratchBlocks,
                getLockedText: () => this.state.locked && (this.state.locked.blockCount || ' '),
                onUpdate: text => lockedGuest() && lockedGuest().setState({blockCount: text}),
                openLocked: () => runInProject(this.props.vm, 'menu', {name: 'handleClickBlockCount', args: []}),
                msg: addonMessage(this.props.intl, 'block-count')
            });
        }
        this.disposeMenuBarSettings = onSettingsChanged(() => {
            const menuBarSettings = getMenuBarSettings();
            this.setState({menuBarSettings}, () => {
                if (this.blockCountController) this.blockCountController.update();
            });
        });

        // Prevent the legacy addon from also injecting a bookmarks menu.
        window.__mistwarpNativeWorkspaceBookmarks = true;

        if (this.props.vm && this.props.vm.runtime) {
            this.workspaceBookmarksProjectListener = () => {
                this.refreshMistWarpShared();
                this.loadWorkspaceBookmarksFromProject();
            };
            this.props.vm.runtime.on('PROJECT_LOADED', this.workspaceBookmarksProjectListener);
        }
        this.loadWorkspaceBookmarksFromProject();

        this.ensureScratchBlocks().then(ScratchBlocks => {
            if (this.unmounted) return;
            const workspace = ScratchBlocks.getMainWorkspace();
            if (workspace) {
                this.undoRedoWorkspace = workspace;
                this.undoRedoChangeListener = () => {
                    if (this.undoRedoUpdateQueued) return;
                    this.undoRedoUpdateQueued = true;
                    setTimeout(() => {
                        this.undoRedoUpdateQueued = false;
                        this.updateUndoRedoState();
                    }, 0);
                };
                workspace.addChangeListener(this.undoRedoChangeListener);
                this.stopWatchingUndo = spriteUndo.onRestored(this.undoRedoChangeListener);
                setTimeout(() => this.updateUndoRedoState(), 100);
            }
        });
    }
    componentDidUpdate (prevProps) {
        this.reportToOuterEditor();
        if (prevProps.restoreDeletion !== this.props.restoreDeletion) {
            this.updateUndoRedoState();
        }
        if (this.props.roturReady && !prevProps.roturReady) {
            this.refreshMistWarpShared();
        }
    }
    componentWillUnmount () {
        this.unmounted = true;
        this.stopWatchingLocked();
        if (this.stopGuestCommands) this.stopGuestCommands();
        if (this.disposeCodeHistory) this.disposeCodeHistory();
        window.removeEventListener('mw:request-new-project', this.handleClickNew);
        document.removeEventListener('keydown', this.handleKeyPress);
        document.removeEventListener('mousedown', this.handleDocumentMouseDown);
        if (this.blockCountController) this.blockCountController.destroy();
        if (this.disposeMenuBarSettings) this.disposeMenuBarSettings();
        if (this.disposeProjectHistory) this.disposeProjectHistory();
        if (this.menuResizeObserver) {
            this.menuResizeObserver.disconnect();
            this.menuResizeObserver = null;
        }
        if (this.menuResizeRaf) {
            cancelAnimationFrame(this.menuResizeRaf);
            this.menuResizeRaf = null;
        }

        if (this.props.vm && this.props.vm.runtime && this.workspaceBookmarksProjectListener) {
            this.props.vm.runtime.off('PROJECT_LOADED', this.workspaceBookmarksProjectListener);
        }

        if (this.undoRedoChangeListener && this.undoRedoWorkspace) {
            this.undoRedoWorkspace.removeChangeListener(this.undoRedoChangeListener);
            this.stopWatchingUndo();
            this.undoRedoChangeListener = null;
            this.undoRedoWorkspace = null;
        }
    }

    readLocked () {
        const {guest, phase} = lockedEditor(this.props.vm).getState();
        return phase === 'off' ? null : guest;
    }

    isBlocksTabVisible () {
        return this.state.locked ? this.state.locked.blocksTab : this.props.blocksTabVisible;
    }

    reportToOuterEditor () {
        const guest = lockedGuest();
        if (!guest) return;
        guest.setState({
            blocksTab: Boolean(this.props.blocksTabVisible),
            bookmarks: this.state.workspaceBookmarks.map(({name, category, timestamp}) => ({
                name, category, timestamp
            })),
            bookmarkCategories: this.state.workspaceBookmarksCategories,
            canRedo: Boolean(this.resolveUndo('redo')),
            canUndo: Boolean(this.resolveUndo('undo')),
            collapsedBookmarkCategories: this.state.workspaceBookmarksCollapsedCategories
        });
    }

    handleClickBlockCount () {
        this.blockCountRef.current.click();
    }

    handleClickTurbo () {
        this.props.vm.setTurboMode(!this.props.vm.runtime.turboMode);
        this.props.onRequestCloseEdit();
    }

    observeMenuBarWidth () {
        const el = this.menuBarRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        this.menuResizeObserver = new ResizeObserver(this.scheduleMenuFit);
        [el, this.mainMenuRef.current, this.accountGroupRef.current, this.blockCountRef.current]
            .filter(Boolean)
            .forEach(target => this.menuResizeObserver.observe(target));
    }

    scheduleMenuFit () {
        if (this.menuResizeRaf) return;
        this.menuResizeRaf = requestAnimationFrame(() => {
            this.menuResizeRaf = null;
            if (!this.unmounted) this.updateMenuFit();
        });
    }

    updateMenuFit () {
        const bar = this.menuBarRef.current;
        const menu = this.mainMenuRef.current;
        if (!bar || !menu) return;
        const slack = measureMenuSlack(menu);
        const level = this.state.menuFitLevel;
        if (this.menuFitPending && this.menuFitPending.level === level) {
            this.menuFitSavings[level] = slack - this.menuFitPending.slack;
        }
        this.menuFitPending = null;
        const nextLevel = nextFitLevel(level, slack, this.menuFitSavings);
        if (nextLevel > level) this.menuFitPending = {level: nextLevel, slack};
        const collapsed = bar.getBoundingClientRect().width < COLLAPSE_MENU_WIDTH ||
            nextLevel >= FIT_STEPS.length;
        if (nextLevel === level && collapsed === this.state.menuCollapsed) return;
        this.setState(prevState => ({
            menuFitLevel: nextLevel,
            menuCollapsed: collapsed,
            moreMenuOpen: collapsed === prevState.menuCollapsed ? prevState.moreMenuOpen : false
        }), this.scheduleMenuFit);
    }

    handleDocumentMouseDown (e) {
        if (!this.state.moreMenuOpen) return;
        const el = this.menuBarRef.current;
        if (el && el.contains(e.target)) return;
        this.setState({moreMenuOpen: false});
    }

    handleToggleMoreMenu () {
        this.setState(prevState => ({moreMenuOpen: !prevState.moreMenuOpen}));
    }

    showAlert (title, message) {
        return new Promise(resolve => {
            this.props.openSimpleDialog({
                type: 'alert',
                title,
                message,
                onOk: () => resolve()
            });
        });
    }

    showPrompt (title, message, defaultValue = '') {
        return new Promise(resolve => {
            this.props.openSimpleDialog({
                type: 'prompt',
                title,
                message,
                defaultValue,
                onOk: value => resolve(value),
                onCancel: () => resolve(null)
            });
        });
    }

    showConfirm (title, message, confirmLabel) {
        return new Promise(resolve => {
            this.props.openSimpleDialog({
                type: 'confirm',
                title,
                message,
                choices: confirmLabel ? [{value: 'confirm', label: confirmLabel}] : null,
                onOk: () => resolve(true),
                onCancel: () => resolve(false)
            });
        });
    }

    async backUpBeforeNewProject () {
        try {
            await RestorePointAPI.createSafetyRestorePoint(this.props.vm, this.props.projectTitle);
            return true;
        } catch (error) {
            if (isStayedInProjectError(error)) return false;
            // Private browsing and full storage both end up here.
            // eslint-disable-next-line no-console
            console.warn('Could not back up the project before starting a new one:', error);
            // Nothing unsaved would be lost.
            if (!this.props.projectChanged) return true;
            return this.showConfirm(
                this.props.intl.formatMessage(twMessages.newProjectNoBackupTitle),
                this.props.intl.formatMessage(twMessages.newProjectNoBackup),
                this.props.intl.formatMessage(twMessages.newProjectNoBackupConfirm)
            );
        }
    }

    async handleClickNew () {
        if (this.newProjectPending || isProjectOperationActive(this.props.vm)) return false;
        if (lockedGuest()) {
            lockedGuest().command('newProject');
            return false;
        }
        this.newProjectPending = true;
        this.props.onRequestCloseFile();
        try {
            const readyToReplaceProject = await this.props.confirmReadyToReplaceProject(
                this.props.intl.formatMessage(twMessages.newProjectConfirm)
            );
            if (!readyToReplaceProject) return false;
            if (!(await this.backUpBeforeNewProject())) return false;
            await Promise.resolve(this.props.onClickNew(false));
            return true;
        } catch (error) {
            // eslint-disable-next-line no-console
            console.error(error);
            this.showToastMessage(this.props.intl.formatMessage(twMessages.newProjectFailed), 'error');
            return false;
        } finally {
            this.newProjectPending = false;
        }
    }
    handleClickNewWindow () {
        this.props.onClickNewWindow();
        this.props.onRequestCloseFile();
    }
    handleClickLoadFromComputer () {
        this.props.onRequestCloseFile();
        this.props.onStartSelectingFileUpload();
    }
    handleClickPackager () {
        this.props.onClickPackager();
        this.props.onRequestCloseFile();
    }
    handleClickRestorePoints () {
        this.props.onClickRestorePoints();
        this.props.onRequestCloseFile();
    }
    handleClickProjectMetadata () {
        this.props.onClickProjectMetadata();
        this.props.onRequestCloseTools();
    }
    handleClickAddRestorePoint = () => {
        if (this.props.vm) {
            this.props.vm.emit('TRIGGER_MANUAL_RESTORE_POINT');
        }
        this.props.onRequestCloseFile();
    };
    handleClickCollaboration () {
        this.props.onClickCollaboration();
        this.props.onRequestCloseTools();
    }
    handleClickAddonSettings () {
        this.props.onRequestCloseEdit();
        this.props.onClickAddonSettings();
    }
    handleClickGitModal () {
        this.props.onClickGitModal();
        this.props.onRequestCloseTools();
    }
    handleClickDebugger () {
        window.__mistwarpDebuggerToggle();
        this.props.onRequestCloseTools();
    }
    handleClickVariableManager () {
        this.props.onClickVariableManager();
        this.props.onRequestCloseTools();
    }
    handleClickProducts () {
        this.props.onClickProducts();
        this.props.onRequestCloseEdit();
    }
    handleClickGameItems () {
        this.props.onClickGameItems();
        this.props.onRequestCloseEdit();
    }
    handleClickMediaRecorder () {
        this.setState(state => ({mediaRecorderOpenRequest: state.mediaRecorderOpenRequest + 1}));
        this.props.onRequestCloseTools();
    }
    handleOpenExtensionLibrary () {
        this.props.onRequestCloseTools();
        this.props.onOpenExtensionLibrary();
    }
    handleOpenExtensionManager () {
        this.props.onRequestCloseTools();
        this.props.onOpenExtensionManagerModal();
    }
    handleNewExtension () {
        this.props.onRequestCloseTools();
        this.props.onNewExtension();
    }
    handleOpenExtensionProblems () {
        this.props.onRequestCloseTools();
        this.props.onOpenExtensionProblemsFor(this.props.extensionProblemFirstId);
    }
    handleRestoreDeleted () {
        this.restoreDeletionOnly();
    }
    refreshMistWarpShared () {
        const remembered = communityEnabled ? getRememberedPlatformProjectState() : null;
        if (!remembered) {
            this.setState({mistwarpProject: null});
            return;
        }
        this.setState({mistwarpProject: remembered});
        getMistWarpProject(remembered.id)
            .then(data => {
                const current = getRememberedPlatformProjectState();
                if (!current || String(current.id) !== String(remembered.id)) return;
                rememberPlatformProject(data.project);
                this.setState({mistwarpProject: data.project});
            })
            .catch(e => {
                if (e && e.status === 404) {
                    const current = getRememberedPlatformProjectState();
                    if (!current || String(current.id) !== String(remembered.id)) return;
                    rememberPlatformProject(null);
                    this.setState({mistwarpProject: null});
                }
            });
    }
    handleClickMistWarpShare () {
        this.props.onRequestCloseFile();
        openMistWarpShareWindow({
            vm: this.props.vm,
            initialTitle: this.props.projectTitle,
            action: getMistWarpAction(this.state.mistwarpProject, this.props.projectChanged),
            onPublished: result => {
                this.setState({
                    mistwarpProject: {id: result.id, isOwner: true, shared: !!result.shared, url: result.url}
                });
                this.props.onProjectUnchanged();
            }
        });
    }
    handleClickSeeMistWarpPage () {
        this.props.onRequestCloseFile();
        const stored = this.state.mistwarpProject;
        if (stored) {
            const vanity = typeof stored.vanitySlug === 'string' ? stored.vanitySlug.trim() : '';
            const pageUrl = stored.url || (/^[A-Za-z0-9-]{3,40}$/.test(vanity) ?
                `/p/${encodeURIComponent(vanity)}` : `/project/${stored.id}`);
            window.location.href = projectPageUrl(pageUrl, this.props.codeMode);
        }
    }

    handleClickFile () {
        this.setState({exportMenuOpen: false});
        this.props.onClickFile();
        this.refreshMistWarpShared();
        this.refreshGitMenuState();
    }

    handleToggleExportMenu (event) {
        event.stopPropagation();
        this.setState(state => ({exportMenuOpen: !state.exportMenuOpen}));
    }

    handleCloseExportMenu (event) {
        event.stopPropagation();
        this.setState({exportMenuOpen: false});
    }

    async refreshGitMenuState () {
        const history = getProjectHistoryState();
        if (history.phase === 'ready' && history.data) {
            this.setState({
                gitRepoExists: Boolean(history.data.status && history.data.status.initialized),
                gitRemotes: Array.isArray(history.data.remotes) ? history.data.remotes : []
            });
            return;
        }
        try {
            if (!(await repoExists())) {
                this.setState({gitRepoExists: false, gitRemotes: []});
                return;
            }
            const remotes = await getRemotes(this.props.vm).catch(() => []);
            this.setState({
                gitRepoExists: true,
                gitRemotes: Array.isArray(remotes) ? remotes : []
            });
        } catch (e) {
            this.setState({gitRepoExists: false, gitRemotes: []});
        }
    }

    gitAuth (name) {
        const remote = this.state.gitRemotes.find(item => item.name === name);
        return authForRemoteUrl(remote ? remote.url : '');
    }

    async handleClickGitPush (remote) {
        if (this.gitActionInFlight) return false;
        this.gitActionInFlight = true;
        this.props.onRequestCloseFile();
        this.props.onShowGitStatus('gitPushing');
        try {
            await ensureProjectHistoryHydrated(this.props.vm);
            await gitPush({
                vm: this.props.vm,
                remote,
                setUpstream: true,
                onAuth: this.gitAuth(remote)
            });
            this.props.onGitStatusDone('gitPushSuccess');
            return true;
        } catch (e) {
            console.error(e);
            this.props.onCloseGitStatus('gitPushing');
            this.showToastMessage(this.props.intl.formatMessage(twMessages.gitPushFailed, {
                error: e && e.message ? e.message : String(e)
            }), 'error');
            return false;
        } finally {
            this.gitActionInFlight = false;
        }
    }

    async handleClickGitPull (remote) {
        if (this.gitActionInFlight) return false;
        this.gitActionInFlight = true;
        this.props.onRequestCloseFile();
        try {
            {
                const ok = await this.showConfirm(
                    this.props.intl.formatMessage(twMessages.gitPullConfirmTitle),
                    this.props.intl.formatMessage({
                        // eslint-disable-next-line max-len
                        defaultMessage: 'Pulling replaces your project with the pushed version. A device backup is saved first. Continue?',
                        description: 'Confirmation before git pull replaces the open project',
                        id: 'mw.menuBar.gitPull.confirmReplace'
                    })
                );
                if (!ok) return false;
            }
            this.props.onShowGitStatus('gitPulling');
            await ensureProjectHistoryHydrated(this.props.vm);
            await withProjectReplacement(this.props.vm, this.props.projectTitle, async () => {
                await gitPull({
                    vm: this.props.vm,
                    remote,
                    onAuth: this.gitAuth(remote)
                });
                // The working tree changed; rebuild the project and reload it.
                const fs = getGitFs();
                const bytes = await buildSb3FromFractchTree({fs: fs.promises, dir: GIT_REPO_DIR});
                const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
                this.props.vm.quit();
                await keepingCloudIdentity(this.props.vm, () =>
                    this.props.vm.loadProject(buffer, {skipGitImport: true, mwPreserveProjectSource: true}));
            });
            projectSession(this.props.vm).pendingDiskOverwrite = true;
            this.props.vm.renderer.draw();
            this.props.onGitStatusDone('gitPullSuccess');
            return true;
        } catch (e) {
            console.error(e);
            this.props.onCloseGitStatus('gitPulling');
            this.showToastMessage(this.props.intl.formatMessage(twMessages.gitPullFailed, {
                error: e && e.message ? e.message : String(e)
            }), 'error');
            return false;
        } finally {
            this.gitActionInFlight = false;
        }
    }

    async handleClickGitCommit () {
        if (this.gitActionInFlight) return false;
        this.gitActionInFlight = true;
        this.props.onRequestCloseFile();
        try {
            const message = await this.showPrompt(
                this.props.intl.formatMessage({
                    defaultMessage: 'Commit message',
                    description: 'Prompt title when committing to git from the File menu',
                    id: 'mw.menuBar.gitCommit.prompt'
                }),
                this.props.intl.formatMessage(twMessages.gitCommitPromptMessage),
                ''
            );
            if (message === null || !message.trim()) {
                return false;
            }
            this.props.onShowGitStatus('gitCommitting');
            await withProjectOperation(this.props.vm, async () => {
                await ensureProjectHistoryHydrated(this.props.vm);
                await withHistoryWorkspace(() => commitProject({
                    vm: this.props.vm,
                    message: message.trim(),
                    author: getDefaultAuthor()
                }));
            });
            await preloadProjectHistory(this.props.vm, {force: true});
            this.props.onGitStatusDone('gitCommitSuccess');
            return true;
        } catch (e) {
            console.error(e);
            this.props.onCloseGitStatus('gitCommitting');
            this.showToastMessage(this.props.intl.formatMessage(twMessages.gitCommitFailed, {
                error: e && e.message ? e.message : String(e)
            }), 'error');
            return false;
        } finally {
            this.gitActionInFlight = false;
        }
    }

    async saveMwp (saveAs) {
        this.props.onRequestCloseFile();
        if (this.mwpSaving) return false;
        this.mwpSaving = true;
        try {
            const fileType = this.props.intl.formatMessage(twMessages.mwpFileType);
            const filename = projectFilename(this.props.projectTitle, fileType, 'mwp');
            let handle = saveAs ? null : this.state.mwpFileHandle;
            if (!handle && this.props.showSaveFilePicker) {
                handle = await this.props.showSaveFilePicker({
                    suggestedName: filename,
                    types: [{
                        description: fileType,
                        accept: {'application/x-mistwarp-project': ['.mwp']}
                    }],
                    excludeAcceptAllOption: true
                });
            }
            // Loading cloud history and packing the archive can take a while.
            this.props.onShowGitStatus('savingMwp');
            const platformProject = getRememberedPlatformProjectState();
            const exported = await withProjectOperation(this.props.vm, async () => {
                await ensureProjectHistoryHydrated(this.props.vm);
                return withHistoryWorkspace(() => createMwp({
                    vm: this.props.vm,
                    projectId: platformProject && platformProject.id,
                    remixParent: platformProject && platformProject.remixParent,
                    baseCommit: platformProject && platformProject.remixBaseCommit,
                    message: 'Initial version',
                    commitChanges: false,
                    compact: true
                }));
            });
            if (handle) {
                const writable = await handle.createWritable();
                await writable.write(exported.blob);
                await writable.close();
                this.setState({mwpFileHandle: handle});
            } else {
                downloadBlob(filename, exported.blob);
            }
            this.props.onGitStatusDone('twSaveToDiskSuccess');
            try {
                await preloadProjectHistory(this.props.vm, {force: true});
            } catch (error) {
                console.warn('Could not refresh project history after saving:', error);
            }
            return true;
        } catch (error) {
            this.props.onCloseGitStatus('savingMwp');
            if (error && error.name === 'AbortError') return false;
            this.props.showToast(
                this.props.intl.formatMessage(twMessages.saveMwpFailed, {
                    error: error && error.message ? error.message : String(error)
                }),
                'error'
            );
            return false;
        } finally {
            this.mwpSaving = false;
        }
    }

    handleClickSaveMwp () {
        return this.saveMwp(false);
    }

    handleClickSaveMwpAs () {
        return this.saveMwp(true);
    }
    handleRestoreOption (restoreFun) {
        return () => {
            restoreFun();
            this.props.onRequestCloseEdit();
        };
    }
    handleKeyPress (event) {
        // Workspace bookmarks shortcuts (Ctrl+Alt+1..0 to switch, Ctrl+Alt+T to add)
        // Ignore when typing.
        const target = event.target;
        const isTyping = target && (
            target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable
        );
        if (isTyping || this.props.isPlayerOnly || !this.props.blocksTabVisible) return;
        const shortcut = getWorkspaceBookmarkShortcut(event, isMac);
        if (!shortcut) return;
        event.preventDefault();
        if (shortcut.type === 'add') {
            void this.handleAddWorkspaceBookmark();
        } else {
            void this.handleSwitchWorkspaceBookmark(shortcut.index);
        }
    }

    loadWorkspaceBookmarksFromProject () {
        if (this.state.locked) return;
        const vm = this.props.vm;
        const stage = vm && vm.runtime && vm.runtime.getTargetForStage();
        if (!stage || !stage.comments) {
            this.workspaceBookmarksReadable = false;
            return;
        }
        const {payload, readable} = loadWorkspaceBookmarksPayload(stage);
        this.workspaceBookmarksReadable = readable;
        if (!readable) {
            // eslint-disable-next-line no-console
            console.warn('Workspace bookmarks in this project could not be read; leaving them unchanged.');
        }
        this.setState({
            workspaceBookmarks: payload.bookmarks,
            workspaceBookmarksCategories: payload.categories,
            workspaceBookmarksCollapsedCategories: payload.collapsedCategories
        });
    }

    async ensureWorkspaceBookmarksWritable () {
        if (!this.workspaceBookmarksReadable) this.loadWorkspaceBookmarksFromProject();
        if (this.workspaceBookmarksReadable) return true;
        this.props.onRequestCloseWorkspaceBookmarks();
        await this.showAlert(
            this.props.intl.formatMessage({
                defaultMessage: 'Error',
                id: 'tw.workspaceBookmarks.errorTitle'
            }),
            this.props.intl.formatMessage(bookmarkMessages.unreadable)
        );
        return false;
    }

    saveWorkspaceBookmarksToProject () {
        // Never overwrite bookmarks that were not read successfully.
        if (!this.workspaceBookmarksReadable) return;
        try {
            const vm = this.props.vm;
            if (!vm || !vm.runtime) return;
            const stage = vm.runtime.getTargetForStage();
            if (!stage || !stage.comments) return;

            writeWorkspaceBookmarksToStage(stage, {
                bookmarks: this.state.workspaceBookmarks,
                categories: this.state.workspaceBookmarksCategories,
                collapsedCategories: this.state.workspaceBookmarksCollapsedCategories
            });

            if (vm.runtime.emitProjectChanged) {
                vm.runtime.emitProjectChanged();
            }
        } catch (e) {
            // eslint-disable-next-line no-console
            console.warn('Failed to save workspace bookmarks:', e);
        }
    }

    ensureScratchBlocks () {
        if (LazyScratchBlocks.isLoaded()) {
            return Promise.resolve(LazyScratchBlocks.get());
        }
        return LazyScratchBlocks.load().then(() => LazyScratchBlocks.get());
    }

    async getCurrentWorkspaceBookmarkState () {
        const ScratchBlocks = await this.ensureScratchBlocks();
        const workspace = ScratchBlocks.getMainWorkspace();
        if (!workspace) return null;

        const metrics = workspace.getMetrics();
        const currentTarget = this.props.vm ? this.props.vm.editingTarget : null;

        return {
            scrollX: metrics.viewLeft,
            scrollY: metrics.viewTop,
            scale: workspace.scale,
            targetId: currentTarget ? currentTarget.id : null
        };
    }

    async applyWorkspaceBookmarkState (state) {
        if (!state) return;

        const vm = this.props.vm;
        if (!vm || !vm.runtime) return;

        if (state.targetId && state.targetId !== vm.editingTarget?.id) {
            const target = vm.runtime.getTargetById(state.targetId);
            if (target) {
                vm.setEditingTarget(state.targetId);
            }
        }

        const ScratchBlocks = await this.ensureScratchBlocks();
        const workspace = ScratchBlocks.getMainWorkspace();
        if (workspace && workspace.scrollbar) {
            workspace.setScale(state.scale);
            const scrollX = state.scrollX - workspace.getMetrics().contentLeft;
            const scrollY = state.scrollY - workspace.getMetrics().contentTop;
            workspace.scrollbar.set(scrollX, scrollY);
        }
    }

    handleClickWorkspaceBookmarks () {
        this.props.onClickWorkspaceBookmarks();
        // Pick up bookmarks changed elsewhere, such as by a collaborator.
        this.loadWorkspaceBookmarksFromProject();
    }

    async handleAddWorkspaceBookmark () {
        const maxTabs = 20;
        const enableCategories = true;

        if (!(await this.ensureWorkspaceBookmarksWritable())) return;
        if (this.state.workspaceBookmarks.length >= maxTabs) {
            await this.showAlert(
                this.props.intl.formatMessage({
                    defaultMessage: 'Error',
                    id: 'tw.workspaceBookmarks.errorTitle'
                }),
                this.props.intl.formatMessage({
                    defaultMessage: 'Maximum number of bookmarks reached ({max})',
                    description: 'Alert when too many bookmarks exist',
                    id: 'tw.workspaceBookmarks.maxReached'
                }, {max: maxTabs})
            );
            return;
        }

        const state = await this.getCurrentWorkspaceBookmarkState();
        if (!state) return;

        const name = await this.showPrompt(
            this.props.intl.formatMessage({
                defaultMessage: 'Bookmark Name',
                id: 'tw.workspaceBookmarks.nameTitle'
            }),
            this.props.intl.formatMessage({
                defaultMessage: 'Bookmark name:',
                description: 'Prompt title for bookmark name',
                id: 'tw.workspaceBookmarks.namePrompt'
            }),
            this.props.intl.formatMessage(bookmarkMessages.defaultName, {
                number: this.state.workspaceBookmarks.length + 1
            })
        );
        if (name === null) return;

        let category = 'General';
        if (enableCategories) {
            const categoryList = this.state.workspaceBookmarksCategories.join(', ');
            const categoryInput = await this.showPrompt(
                this.props.intl.formatMessage({
                    defaultMessage: 'Bookmark Category',
                    id: 'tw.workspaceBookmarks.categoryTitle'
                }),
                this.props.intl.formatMessage({
                    defaultMessage: 'Category (existing: {categories})',
                    description: 'Prompt for bookmark category',
                    id: 'tw.workspaceBookmarks.categoryPrompt'
                }, {categories: categoryList}),
                'General'
            );
            if (categoryInput === null) return;
            category = categoryInput.trim() || 'General';
        }

        const bookmark = {
            name: (name.trim() || this.props.intl.formatMessage(bookmarkMessages.defaultName, {
                number: this.state.workspaceBookmarks.length + 1
            })),
            category,
            state,
            timestamp: Date.now()
        };

        this.setState(prev => {
            const categories = new Set(prev.workspaceBookmarksCategories);
            categories.add(category);
            return {
                workspaceBookmarks: [...prev.workspaceBookmarks, bookmark],
                workspaceBookmarksCategories: [...categories]
            };
        }, () => {
            this.saveWorkspaceBookmarksToProject();
            this.props.onRequestCloseWorkspaceBookmarks();
        });
    }

    async handleSwitchWorkspaceBookmark (index) {
        if (index < 0 || index >= this.state.workspaceBookmarks.length) return;
        await this.applyWorkspaceBookmarkState(this.state.workspaceBookmarks[index].state);
        this.props.onRequestCloseWorkspaceBookmarks();
    }

    handleDeleteWorkspaceBookmark (index) {
        if (index < 0 || index >= this.state.workspaceBookmarks.length) return;
        this.setState(prev => {
            const next = [...prev.workspaceBookmarks];
            next.splice(index, 1);
            return {workspaceBookmarks: next};
        }, () => {
            this.saveWorkspaceBookmarksToProject();
        });
    }

    async handleEditWorkspaceBookmark (index) {
        const enableCategories = true;
        if (index < 0 || index >= this.state.workspaceBookmarks.length) return;
        const bookmark = this.state.workspaceBookmarks[index];

        const newName = await this.showPrompt(
            this.props.intl.formatMessage({
                defaultMessage: 'Bookmark Name',
                id: 'tw.workspaceBookmarks.nameTitle'
            }),
            this.props.intl.formatMessage({
                defaultMessage: 'Bookmark name:',
                description: 'Prompt title for bookmark name',
                id: 'tw.workspaceBookmarks.namePrompt'
            }),
            bookmark.name
        );
        if (newName === null || newName.trim() === '') {
            this.props.onRequestCloseWorkspaceBookmarks();
            return;
        }

        const currentCategory = bookmark.category || 'General';
        let categoryInput = null;
        if (enableCategories) {
            const categoryList = this.state.workspaceBookmarksCategories.join(', ');
            categoryInput = await this.showPrompt(
                this.props.intl.formatMessage({
                    defaultMessage: 'Bookmark Category',
                    id: 'tw.workspaceBookmarks.categoryTitle'
                }),
                this.props.intl.formatMessage({
                    defaultMessage: 'Category (existing: {categories})',
                    description: 'Prompt for bookmark category',
                    id: 'tw.workspaceBookmarks.categoryPrompt'
                }, {categories: categoryList}),
                currentCategory
            );
        }
        const newCategory = categoryInput === null ? currentCategory : categoryInput.trim() || 'General';

        this.setState(prev => {
            const currentIndex = prev.workspaceBookmarks.findIndex(item => item.timestamp === bookmark.timestamp);
            if (currentIndex === -1) return null;
            const next = [...prev.workspaceBookmarks];
            next[currentIndex] = {
                ...next[currentIndex],
                name: newName.trim(),
                category: newCategory
            };
            const categories = new Set(prev.workspaceBookmarksCategories);
            categories.add(newCategory);
            return {
                workspaceBookmarks: next,
                workspaceBookmarksCategories: [...categories]
            };
        }, () => {
            this.saveWorkspaceBookmarksToProject();
            this.props.onRequestCloseWorkspaceBookmarks();
        });
    }

    handleToggleWorkspaceBookmarkCategoryCollapsed (category) {
        this.setState(prev => {
            const set = new Set(prev.workspaceBookmarksCollapsedCategories);
            if (set.has(category)) {
                set.delete(category);
            } else {
                set.add(category);
            }
            return {workspaceBookmarksCollapsedCategories: [...set]};
        }, () => {
            this.saveWorkspaceBookmarksToProject();
        });
    }

    handleExportWorkspaceBookmarks () {
        const data = createWorkspaceBookmarksExportData({
            bookmarks: this.state.workspaceBookmarks,
            categories: this.state.workspaceBookmarksCategories,
            collapsedCategories: this.state.workspaceBookmarksCollapsedCategories
        });
        downloadJsonObject(data, `workspace-bookmarks-${Date.now()}.json`);
        this.props.onRequestCloseWorkspaceBookmarks();
    }

    async handleImportWorkspaceBookmarks () {
        if (!(await this.ensureWorkspaceBookmarksWritable())) return;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.addEventListener('change', e => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = ev => {
                try {
                    const data = JSON.parse(ev.target.result);
                    if (!data || !Array.isArray(data.bookmarks)) {
                        throw new Error('Invalid format');
                    }
                    this.handleMergeWorkspaceBookmarks(data);
                } catch {
                    this.showAlert(
                        this.props.intl.formatMessage({
                            defaultMessage: 'Error',
                            id: 'tw.workspaceBookmarks.importErrorTitle'
                        }),
                        this.props.intl.formatMessage({
                            defaultMessage: 'Failed to import bookmarks. Please check the file format.',
                            description: 'Alert when import fails',
                            id: 'tw.workspaceBookmarks.importFailed'
                        })
                    );
                }
            };
            reader.readAsText(file);
        });
        input.click();
        this.props.onRequestCloseWorkspaceBookmarks();
    }

    handleMergeWorkspaceBookmarks (data) {
        this.setState(prev => {
            const merged = mergeWorkspaceBookmarksPayload({
                bookmarks: prev.workspaceBookmarks,
                categories: prev.workspaceBookmarksCategories,
                collapsedCategories: prev.workspaceBookmarksCollapsedCategories
            }, data);
            return {
                workspaceBookmarks: merged.bookmarks,
                workspaceBookmarksCategories: merged.categories
            };
        }, async () => {
            this.saveWorkspaceBookmarksToProject();
            await this.showAlert(
                this.props.intl.formatMessage({
                    defaultMessage: 'Success',
                    id: 'tw.workspaceBookmarks.importTitle'
                }),
                this.props.intl.formatMessage({
                    defaultMessage: 'Successfully imported {count} bookmarks!',
                    description: 'Alert after importing bookmarks',
                    id: 'tw.workspaceBookmarks.importSuccess'
                }, {count: data.bookmarks.length})
            );
        });
    }

    async handleClearAllWorkspaceBookmarks () {
        if (this.state.workspaceBookmarks.length === 0) {
            this.props.onRequestCloseWorkspaceBookmarks();
            return;
        }
        const ok = await this.showConfirm(
            this.props.intl.formatMessage({
                defaultMessage: 'Confirm',
                id: 'tw.workspaceBookmarks.clearTitle'
            }),
            this.props.intl.formatMessage({
                defaultMessage: 'Are you sure you want to delete all {count} bookmarks? This action cannot be undone.',
                description: 'Confirmation when clearing bookmarks',
                id: 'tw.workspaceBookmarks.clearAllConfirm'
            }, {count: this.state.workspaceBookmarks.length})
        );
        if (!ok) {
            this.props.onRequestCloseWorkspaceBookmarks();
            return;
        }
        this.setState({
            workspaceBookmarks: [],
            workspaceBookmarksCategories: ['General'],
            workspaceBookmarksCollapsedCategories: []
        }, () => {
            this.saveWorkspaceBookmarksToProject();
            this.props.onRequestCloseWorkspaceBookmarks();
        });
    }
    getSaveToComputerHandler (downloadProjectCallback) {
        return () => {
            this.props.onRequestCloseFile();
            downloadProjectCallback();
            if (this.props.onProjectTelemetryEvent) {
                const metadata = collectMetadata(this.props.vm, this.props.projectTitle, this.props.locale);
                this.props.onProjectTelemetryEvent('projectDidSave', metadata);
            }
        };
    }
    showToastMessage (message, type = 'info') {
        if (this.props.showToast) {
            this.props.showToast(message, type);
        }
    }
    restoreOptionMessage (deletedItem) {
        switch (deletedItem) {
        case 'Sprite':
            return (<FormattedMessage
                defaultMessage="Restore Sprite"
                description="Menu bar item for restoring the last deleted sprite."
                id="gui.menuBar.restoreSprite"
            />);
        case 'Sound':
            return (<FormattedMessage
                defaultMessage="Restore Sound"
                description="Menu bar item for restoring the last deleted sound."
                id="gui.menuBar.restoreSound"
            />);
        case 'Costume':
            return (<FormattedMessage
                defaultMessage="Restore Costume"
                description="Menu bar item for restoring the last deleted costume."
                id="gui.menuBar.restoreCostume"
            />);
        default: {
            return (<FormattedMessage
                defaultMessage="Restore"
                description="Menu bar item for restoring the last deleted item in its disabled state." /* eslint-disable-line max-len */
                id="gui.menuBar.restore"
            />);
        }
        }
    }
    handleClickSeeInside () {
        this.props.onClickSeeInside();
    }
    resolveUndo (direction) {
        if (this.props.isPlayerOnly) return null;
        const undo = direction === 'undo';
        let targetId = this.codeHistoryTarget();
        if (this.props.codeMode) {
            const text = textUndo();
            if (text && (undo ? text.canUndo : text.canRedo)) {
                return {kind: 'typing', run: () => (undo ? text.undo() : text.redo())};
            }
            if (text && text.dirty) return null;
            targetId = text ? text.targetId : null;
        }
        const blocksVisible = !this.props.codeMode && this.props.blocksTabVisible;
        const entry = isCodeLocked(this.props.vm) ? null : (undo ? latestUndo(targetId) : latestRedo(targetId));
        const code = entry ? {kind: 'code', entry, run: () => this.runCodeHistory(direction, entry)} : null;
        if (!undo) {
            if (blocksVisible && this.state.canRedo) return {kind: 'blocks', run: () => this.redoBlocks()};
            return code;
        }
        const workspace = blocksVisible && LazyScratchBlocks.isLoaded() ?
            LazyScratchBlocks.get().getMainWorkspace() : null;
        const source = nextUndoSource(workspace, this.props.restoreDeletion, entry);
        if (source === 'code') return code;
        if (source === 'deletion') {
            return {kind: 'deletion', run: () => (blocksVisible ? this.undoBlocks() : this.restoreDeletionOnly())};
        }
        if (blocksVisible && this.state.canUndo) return {kind: 'blocks', run: () => this.undoBlocks()};
        return null;
    }
    restoreDeletionOnly () {
        return undoLatest({
            workspace: null,
            deletion: this.props.restoreDeletion,
            onRestored: this.props.onDeletionRestored,
            onRestoreError: this.props.onShowRestoreError
        });
    }
    undoLabel (direction, action) {
        const {intl} = this.props;
        const undo = direction === 'undo';
        if (action && action.kind === 'typing') {
            return intl.formatMessage(undo ? twMessages.undoTyping : twMessages.redoTyping);
        }
        const described = action && action.kind === 'code' ? describeCodeEntry(this.props.vm, action.entry, {
            stageName: intl.formatMessage(twMessages.stageName)
        }) : null;
        if (described && described.kind === 'file') {
            return intl.formatMessage(undo ? twMessages.undoApplyFile : twMessages.redoApplyFile,
                {name: described.name});
        }
        if (described && described.kind === 'files') {
            return intl.formatMessage(undo ? twMessages.undoApplyFiles : twMessages.redoApplyFiles,
                {count: described.count});
        }
        if (described && described.kind === 'extension') {
            return intl.formatMessage(undo ? twMessages.undoExtensionChange : twMessages.redoExtensionChange,
                {name: described.name});
        }
        return intl.formatMessage(undo ? menuLabelMessages.undo : menuLabelMessages.redo);
    }
    handleClickUndo () {
        const action = this.resolveUndo('undo');
        if (action) action.run();
    }
    handleClickRedo () {
        const action = this.resolveUndo('redo');
        if (action) action.run();
    }
    undoBlocks () {
        if (this.props.isPlayerOnly || !this.props.blocksTabVisible || !this.state.canUndo) return;
        this.ensureScratchBlocks()
            .then(ScratchBlocks => {
                if (this.unmounted) return false;
                return undoLatest({
                    workspace: ScratchBlocks.getMainWorkspace(),
                    deletion: this.props.restoreDeletion,
                    onRestored: this.props.onDeletionRestored,
                    onRestoreError: this.props.onShowRestoreError
                });
            })
            .then(() => {
                if (!this.unmounted) this.updateUndoRedoState();
            });
    }
    codeHistoryTarget () {
        const vm = this.props.vm;
        if (this.props.codeMode || !vm || !vm.editingTarget) return null;
        return vm.editingTarget.id;
    }
    runCodeHistory (direction, entry) {
        if (!entry || isCodeLocked(this.props.vm)) return;
        runCodeHistory({
            vm: this.props.vm,
            dispatch: this.props.dispatchAction,
            intl: this.props.intl,
            direction,
            entry
        });
    }
    handleClickToggleEditorMode () {
        this.props.onRequestCloseEdit();
        this.setState({moreMenuOpen: false});
        runShortcut('toggleEditorMode');
    }
    redoBlocks () {
        if (!this.props.isPlayerOnly && this.props.blocksTabVisible && this.state.canRedo) {
            this.ensureScratchBlocks().then(ScratchBlocks => {
                if (this.unmounted) return;
                const workspace = ScratchBlocks.getMainWorkspace();
                if (workspace) {
                    workspace.undo(true);
                    this.updateUndoRedoState();
                }
            });
        }
    }
    updateUndoRedoState () {
        if (this.props.isPlayerOnly) return;
        this.ensureScratchBlocks().then(ScratchBlocks => {
            if (this.unmounted) return;
            const workspace = ScratchBlocks.getMainWorkspace();
            const canUndo = nextUndoSource(workspace, this.props.restoreDeletion) === 'deletion' ||
                (!!workspace && (workspace.hasUndoStack ?
                    workspace.hasUndoStack() : (workspace.undoStack_ && workspace.undoStack_.length > 0)));
            const canRedo = !!workspace && (workspace.hasRedoStack ?
                workspace.hasRedoStack() : (workspace.redoStack_ && workspace.redoStack_.length > 0));
            if (canUndo !== this.state.canUndo || canRedo !== this.state.canRedo) {
                this.setState({canUndo, canRedo});
            }
        });
    }
    buildAboutMenu (onClickAbout) {
        if (!onClickAbout) {
            // hide the button
            return null;
        }
        if (typeof onClickAbout === 'function') {
            // make a button which calls a function
            return (
                <AboutButton
                    label={this.props.intl.formatMessage(menuLabelMessages.about)}
                    onClick={onClickAbout}
                />
            );
        }
        // assume it's an array of objects
        // each item must have a 'title' FormattedMessage and a 'handleClick' function
        // generate a menu with items for each object in the array
        return (
            <MenuLabel
                ariaLabel={this.props.intl.formatMessage(menuLabelMessages.about)}
                open={this.props.aboutMenuOpen}
                onOpen={this.props.onRequestOpenAbout}
                onClose={this.props.onRequestCloseAbout}
            >
                <Info
                    className={styles.aboutIcon}
                    size={20}
                />
                <MenuBarMenu
                    className={classNames(styles.menuBarMenu)}
                    mobileTitle={this.props.intl.formatMessage(menuLabelMessages.about)}
                    onMobileClose={this.props.onRequestCloseAbout}
                    open={this.props.aboutMenuOpen}
                    place={this.props.isRtl ? 'right' : 'left'}
                >
                    {
                        onClickAbout.map(itemProps => {
                            const AboutIcon = {
                                computer: Computer,
                                shield: Shield,
                                info: Info,
                                code: Code
                            }[itemProps.icon];
                            return (
                                <MenuItem
                                    key={itemProps.title}
                                    isRtl={this.props.isRtl}
                                    onClick={this.wrapAboutMenuCallback(itemProps.onClick)}
                                >
                                    {AboutIcon ? <AboutIcon /> : null}
                                    {itemProps.title}
                                </MenuItem>
                            );
                        })
                    }
                </MenuBarMenu>
            </MenuLabel>
        );
    }
    renderWorkspaceBookmarkItems () {
        const bookmarks = this.state.workspaceBookmarks;
        const switchDisabled = !this.isBlocksTabVisible();
        const renderItem = index => (
            <WorkspaceBookmarkItem
                key={`${bookmarks[index].timestamp}-${index}`}
                disabled={switchDisabled}
                index={index}
                intl={this.props.intl}
                name={String(bookmarks[index].name)}
                onDelete={this.handleDeleteWorkspaceBookmark}
                onRename={this.handleEditWorkspaceBookmark}
                onSwitch={this.handleSwitchWorkspaceBookmark}
            />
        );
        const categoryOf = bookmark => bookmark.category || 'General';
        const usedCategories = [...new Set(bookmarks.map(categoryOf))];
        if (usedCategories.length < 2) {
            return bookmarks.map((_bookmark, index) => renderItem(index));
        }
        // Group by category, keeping each bookmark's index for its shortcut.
        const orderedCategories = [
            ...this.state.workspaceBookmarksCategories.filter(category => usedCategories.includes(category)),
            ...usedCategories.filter(category => !this.state.workspaceBookmarksCategories.includes(category))
        ];
        return orderedCategories.map(category => {
            const collapsed = this.state.workspaceBookmarksCollapsedCategories.includes(category);
            return (
                <React.Fragment key={`category-${category}`}>
                    <WorkspaceBookmarkCategory
                        category={category}
                        collapsed={collapsed}
                        onToggle={this.handleToggleWorkspaceBookmarkCategoryCollapsed}
                    />
                    {collapsed ? null : bookmarks
                        .map((bookmark, index) => (categoryOf(bookmark) === category ? renderItem(index) : null))}
                </React.Fragment>
            );
        });
    }
    renderWorkspaceBookmarksMenu () {
        const label = this.props.intl.formatMessage(menuLabelMessages.bookmarks);
        const hasBookmarks = this.state.workspaceBookmarks.length > 0;
        const codeTabReason = this.isBlocksTabVisible() ?
            null : this.props.intl.formatMessage(twMessages.codeTabOnly);
        return (
            <MenuLabel
                ariaLabel={label}
                dataItem="bookmarks"
                open={this.props.workspaceBookmarksMenuOpen}
                onOpen={this.handleClickWorkspaceBookmarks}
                onClose={this.props.onRequestCloseWorkspaceBookmarks}
            >
                <Bookmark size={20} />
                <span className={styles.collapsibleLabel}>{label}</span>
                <ChevronDown size={8} />
                <MenuBarMenu
                    className={classNames(styles.menuBarMenu)}
                    mobileBack
                    mobileTitle={label}
                    onMobileClose={this.props.onRequestCloseWorkspaceBookmarks}
                    open={this.props.workspaceBookmarksMenuOpen}
                    place={this.props.isRtl ? 'left' : 'right'}
                >
                    {hasBookmarks ? this.renderWorkspaceBookmarkItems() : (
                        <MenuItem
                            disabled
                            subtitle={this.props.intl.formatMessage(bookmarkMessages.emptyHelp)}
                        >
                            <Bookmark />
                            {this.props.intl.formatMessage(bookmarkMessages.empty)}
                        </MenuItem>
                    )}
                    <MenuSection>
                        <MenuItem
                            disabled={!this.isBlocksTabVisible()}
                            onClick={this.handleAddWorkspaceBookmark}
                            shortcut={bookmarkShortcutHint('T')}
                            subtitle={codeTabReason}
                        >
                            <BookmarkPlus />
                            {this.props.intl.formatMessage(bookmarkMessages.add)}
                        </MenuItem>
                    </MenuSection>
                    <MenuSection>
                        <MenuItem
                            disabled={!hasBookmarks}
                            onClick={this.handleExportWorkspaceBookmarks}
                        >
                            <Download />
                            {this.props.intl.formatMessage(bookmarkMessages.export)}
                        </MenuItem>
                        <MenuItem onClick={this.handleImportWorkspaceBookmarks}>
                            <FolderOpen />
                            {this.props.intl.formatMessage(bookmarkMessages.import)}
                        </MenuItem>
                        <MenuItem
                            disabled={!hasBookmarks}
                            onClick={this.handleClearAllWorkspaceBookmarks}
                        >
                            <Trash2 />
                            {this.props.intl.formatMessage(bookmarkMessages.clearAll)}
                        </MenuItem>
                    </MenuSection>
                </MenuBarMenu>
            </MenuLabel>
        );
    }
    wrapAboutMenuCallback (callback) {
        return () => {
            callback();
            this.props.onRequestCloseAbout();
        };
    }
    render () {
        const mistwarpAction = communityEnabled ?
            getMistWarpAction(this.state.mistwarpProject, this.props.projectChanged) :
            null;
        // A project loaded from Scratch, not one on MistWarp: products, game items and collaboration need a MistWarp
        // project.
        const isScratchProject = !this.state.mistwarpProject &&
            /^\d+$/.test(String(this.props.projectId || '')) && this.props.projectId !== '0';
        const newProjectMessage = (
            <FormattedMessage
                defaultMessage="New"
                description="Menu bar item for creating a new project"
                id="gui.menuBar.new"
            />
        );
        // Show the About button only if we have a handler for it (like in the desktop app)
        const aboutButton = this.buildAboutMenu(this.props.onClickAbout);
        const codeLocked = isCodeLocked(this.props.vm);
        const {locked} = this.state;
        const undoAction = locked ? locked.canUndo && {} : this.resolveUndo('undo');
        const redoAction = locked ? locked.canRedo && {} : this.resolveUndo('redo');
        const errors = locked ? locked.errors : this.props.errors;
        const codeMode = locked ? locked.codeMode : this.props.codeMode;
        const problemCount = locked ? locked.problems : this.props.extensionProblemCount;
        const codeHistoryReason = codeLocked ?
            this.props.intl.formatMessage(twMessages.codeHistoryCollaborating) : null;
        let undoUnavailableReason = null;
        const unappliedText = this.props.codeMode && !this.props.isPlayerOnly ? textUndo() : null;
        if (locked) {
            undoUnavailableReason = null;
        } else if (codeLocked) {
            undoUnavailableReason = codeHistoryReason;
        } else if (unappliedText && unappliedText.dirty) {
            undoUnavailableReason = this.props.intl.formatMessage(twMessages.applyBeforeUndo);
        } else if (!this.props.isPlayerOnly && !this.props.codeMode && !this.props.blocksTabVisible) {
            undoUnavailableReason = this.props.intl.formatMessage(twMessages.codeTabOnly);
        }
        const menuBar = (
            <Box
                className={classNames(
                    this.props.className,
                    styles.menuBar,
                    {
                        [styles.iconsOnly]: this.state.menuBarSettings.menu_labels === 'icons',
                        [styles.labelsOnly]: this.state.menuBarSettings.menu_labels === 'labels'
                    }
                )}
                data-menu-fit={fitStepsAttribute(this.state.menuFitLevel)}
                ref={this.menuBarRef}
            >
                <div
                    ref={this.mainMenuRef}
                    className={classNames(
                        styles.mainMenu,
                        {
                            [styles[`main-menu-align-${this.props.theme.menuBarAlign || 'left'}`]]: true
                        }
                    )}
                >
                    <a
                        href={this.props.isStudent ? `${WEBSITE}classroom` : WEBSITE}
                        className={classNames(styles.menuBarItem, styles.hoverable, styles.homeLink)}
                        title={this.props.intl.formatMessage(menuLabelMessages.home)}
                        data-mw-item="__home"
                    >
                        <img
                            src={mistwarpLogo}
                            alt="MistWarp"
                            className={styles.homeLogo}
                        />
                        <span className={styles.homeWordmark}>
                            {'MistWarp'}
                        </span>
                    </a>
                    {this.state.menuCollapsed && (
                        <button
                            type="button"
                            className={classNames(styles.menuBarItem, styles.hoverable, styles.moreMenuButton, {
                                [styles.active]: this.state.moreMenuOpen
                            })}
                            aria-expanded={this.state.moreMenuOpen}
                            aria-haspopup="menu"
                            aria-label={this.props.intl.formatMessage(menuLabelMessages.more)}
                            onClick={this.handleToggleMoreMenu}
                            title={this.props.intl.formatMessage(menuLabelMessages.moreTitle)}
                        >
                            <MenuIcon size={20} />
                        </button>
                    )}
                    <div
                        className={classNames(styles.fileGroup, {
                            [styles.fileGroupCollapsed]: this.state.menuCollapsed,
                            [styles.fileGroupExpanded]: this.state.menuCollapsed && this.state.moreMenuOpen
                        })}
                    >
                        {errors.length > 0 && <div data-mw-item="__errors">
                            <MenuLabel
                                ariaLabel={this.props.intl.formatMessage(menuLabelMessages.errors)}
                                open={this.props.errorsMenuOpen}
                                onOpen={this.props.onClickErrors}
                                onClose={this.props.onRequestCloseErrors}
                            >
                                <TriangleAlert size={20} />
                                <ChevronDown size={8} />
                                <MenuBarMenu
                                    className={classNames(styles.menuBarMenu)}
                                    mobileBack
                                    mobileTitle={this.props.intl.formatMessage(menuLabelMessages.errors)}
                                    onMobileClose={this.props.onRequestCloseErrors}
                                    open={this.props.errorsMenuOpen}
                                    place={this.props.isRtl ? 'left' : 'right'}
                                >
                                    {this.props.isStudent ? null : (
                                        <MenuSection>
                                            <MenuItemLink href={FEEDBACK_URL}>
                                                <FormattedMessage
                                                    defaultMessage="Some scripts encountered errors."
                                                    description="Link in error menu"
                                                    id="tw.menuBar.reportError1"
                                                />
                                            </MenuItemLink>
                                            <MenuItemLink href={FEEDBACK_URL}>
                                                <FormattedMessage
                                                    defaultMessage="This is a bug. Please report it."
                                                    description="Link in error menu"
                                                    id="tw.menuBar.reportError2"
                                                />
                                            </MenuItemLink>
                                        </MenuSection>
                                    )}
                                    <MenuSection>
                                        {errors.map(({id, sprite, error}) => (
                                            <MenuItem key={id}>
                                                {this.props.intl.formatMessage(twMessages.compileError, {
                                                    sprite,
                                                    error
                                                })}
                                            </MenuItem>
                                        ))}
                                    </MenuSection>
                                </MenuBarMenu>
                            </MenuLabel>
                        </div>}
                        {(this.props.canManageFiles) && (
                            <MenuLabel
                                ariaLabel={this.props.intl.formatMessage(menuLabelMessages.file)}
                                dataItem="file"
                                open={this.props.fileMenuOpen}
                                onOpen={this.handleClickFile}
                                onClose={this.props.onRequestCloseFile}
                            >
                                <FilePen
                                    width={20}
                                    height={20}
                                    size={20}
                                />
                                <span className={styles.collapsibleLabel}>
                                    <FormattedMessage
                                        defaultMessage="File"
                                        description="Text for file dropdown menu"
                                        id="gui.menuBar.file"
                                    />
                                </span>
                                <ChevronDown size={8} />
                                <MenuBarMenu
                                    className={classNames(styles.menuBarMenu)}
                                    mobileBack
                                    mobileTitle={this.props.intl.formatMessage(menuLabelMessages.file)}
                                    onMobileClose={this.props.onRequestCloseFile}
                                    open={this.props.fileMenuOpen}
                                    place={this.props.isRtl ? 'left' : 'right'}
                                >
                                    <MenuItem
                                        isRtl={this.props.isRtl}
                                        onClick={this.handleClickNew}
                                    >
                                        <FilePlusCorner />
                                        {newProjectMessage}
                                    </MenuItem>
                                    {this.props.onClickNewWindow && (
                                        <MenuItem
                                            isRtl={this.props.isRtl}
                                            onClick={this.handleClickNewWindow}
                                        >
                                            <AppWindow />
                                            <FormattedMessage
                                                defaultMessage="New window"
                                                // eslint-disable-next-line max-len
                                                description="Part of desktop app. Menu bar item that creates a new window."
                                                id="tw.menuBar.newWindow"
                                            />
                                        </MenuItem>
                                    )}
                                    {this.props.roturReady && !(this.props.isStudent && mistwarpAction === 'remix') ? (
                                        <MenuSection>
                                            <MenuItem
                                                disabled={!mistwarpAction}
                                                onClick={this.handleClickMistWarpShare}
                                                shortcut={this.state.mistwarpProject ?
                                                    shortcutHint('save', this.props.customShortcuts) : null}
                                                subtitle={mistwarpAction ?
                                                    null : this.props.intl.formatMessage(twMessages.noChanges)}
                                            >
                                                <Globe />
                                                {mistwarpAction === 'remix' ? (
                                                    <FormattedMessage
                                                        defaultMessage="Remix to MistWarp"
                                                        description="File menu item to remix a MistWarp project"
                                                        id="mw.menuBar.remix"
                                                    />
                                                ) : (
                                                    <FormattedMessage
                                                        defaultMessage="Save to MistWarp"
                                                        description="File menu item to save the project to MistWarp"
                                                        id="mw.menuBar.share"
                                                    />
                                                )}
                                            </MenuItem>
                                            {this.state.mistwarpProject && !this.props.isStudent ? (
                                                <MenuItem onClick={this.handleClickSeeMistWarpPage}>
                                                    <ExternalLink />
                                                    <FormattedMessage
                                                        defaultMessage="See project page"
                                                        description="File menu item opening the MistWarp project page"
                                                        id="mw.menuBar.projectPage"
                                                    />
                                                </MenuItem>
                                            ) : null}
                                        </MenuSection>
                                    ) : null}
                                    <MenuSection>
                                        <MenuItem
                                            onClick={this.handleClickLoadFromComputer}
                                            shortcut={shortcutHint('loadFromComputer', this.props.customShortcuts)}
                                        >
                                            <Upload />
                                            {this.props.intl.formatMessage(sharedMessages.loadFromComputerTitle)}
                                        </MenuItem>
                                        <MenuItem
                                            onClick={this.handleClickSaveMwp}
                                            shortcut={this.state.mistwarpProject ?
                                                null : shortcutHint('save', this.props.customShortcuts)}
                                        >
                                            <Save />
                                            <FormattedMessage
                                                defaultMessage="Save to your computer"
                                                description="File menu item to save the .mwp file with full history"
                                                id="mw.menuBar.saveMwp"
                                            />
                                        </MenuItem>
                                        {this.state.mwpFileHandle ? (
                                            <MenuItem
                                                onClick={this.handleClickSaveMwpAs}
                                            >
                                                <FileInput />
                                                <FormattedMessage
                                                    defaultMessage="Save as…"
                                                    description="File menu item to save a new native project file"
                                                    id="mw.menuBar.saveMwpAs"
                                                />
                                            </MenuItem>
                                        ) : null}
                                        <SB3Downloader
                                            showSaveFilePicker={this.props.showSaveFilePicker}
                                        >
                                            {(_className, downloadProject) => (
                                                <MenuItem
                                                    expanded={this.state.exportMenuOpen}
                                                    onClick={this.handleToggleExportMenu}
                                                >
                                                    <div className={styles.submenuRow}>
                                                        <Download />
                                                        <span className={styles.submenuRowLabel}>
                                                            <FormattedMessage
                                                                defaultMessage="Export"
                                                                description={
                                                                    'File menu submenu for other project formats'
                                                                }
                                                                id="mw.menuBar.export"
                                                            />
                                                        </span>
                                                        <ChevronDown className={styles.submenuCaret} />
                                                    </div>
                                                    <Submenu
                                                        place={this.props.isRtl ? 'left' : 'right'}
                                                        backLabel={(
                                                            <FormattedMessage
                                                                defaultMessage="Back"
                                                                description="Back button in a mobile submenu"
                                                                id="gui.menu.back"
                                                            />
                                                        )}
                                                        onBack={this.handleCloseExportMenu}
                                                    >
                                                        <MenuItem
                                                            onClick={this.getSaveToComputerHandler(downloadProject)}
                                                        >
                                                            <Save />
                                                            <FormattedMessage
                                                                defaultMessage="Scratch project (.sb3)"
                                                                description={
                                                                    'Export as SB3 without history'
                                                                }
                                                                id="mw.menuBar.exportSb3"
                                                            />
                                                        </MenuItem>
                                                        {this.props.onClickPackager ? (
                                                            <MenuItem
                                                                onClick={this.handleClickPackager}
                                                                shortcut={shortcutHint(
                                                                    'packageProject',
                                                                    this.props.customShortcuts
                                                                )}
                                                            >
                                                                <Package />
                                                                <FormattedMessage
                                                                    defaultMessage="Package project"
                                                                    // eslint-disable-next-line max-len
                                                                    description="Menu item to open the current project in the packager"
                                                                    id="tw.menuBar.package"
                                                                />
                                                            </MenuItem>
                                                        ) : null}
                                                    </Submenu>
                                                </MenuItem>
                                            )}
                                        </SB3Downloader>
                                    </MenuSection>
                                    {this.props.isPlayerOnly ? null : (
                                        <MenuSection>
                                            <MenuItem
                                                onClick={this.handleClickRestorePoints}
                                                shortcut={shortcutHint('restorePoints', this.props.customShortcuts)}
                                            >
                                                <RefreshCcw />
                                                <FormattedMessage
                                                    defaultMessage="Device backups"
                                                    description="Menu bar item to manage local device backups"
                                                    id="tw.menuBar.restorePoints"
                                                />
                                            </MenuItem>
                                            <MenuItem onClick={this.handleClickAddRestorePoint}>
                                                <ClockPlus />
                                                <FormattedMessage
                                                    defaultMessage="Create device backup"
                                                    // eslint-disable-next-line max-len
                                                    description="Menu bar item to create a manual local backup immediately"
                                                    id="tw.menuBar.createRestorePoint"
                                                />
                                            </MenuItem>
                                        </MenuSection>
                                    )}
                                </MenuBarMenu>
                            </MenuLabel>
                        )}
                        <MenuLabel
                            ariaLabel={this.props.intl.formatMessage(menuLabelMessages.edit)}
                            dataItem="edit"
                            open={this.props.editMenuOpen}
                            onOpen={this.props.onClickEdit}
                            onClose={this.props.onRequestCloseEdit}
                        >
                            <PencilRuler size={20} />
                            <span className={styles.collapsibleLabel}>
                                <FormattedMessage
                                    defaultMessage="Edit"
                                    description="Text for edit dropdown menu"
                                    id="gui.menuBar.edit"
                                />
                            </span>
                            <ChevronDown size={8} />
                            <MenuBarMenu
                                className={classNames(styles.menuBarMenu)}
                                mobileBack
                                mobileTitle={this.props.intl.formatMessage(menuLabelMessages.edit)}
                                onMobileClose={this.props.onRequestCloseEdit}
                                open={this.props.editMenuOpen}
                                place={this.props.isRtl ? 'left' : 'right'}
                            >
                                {this.props.isMobileEditor && !this.props.isPlayerOnly ? (
                                    <MenuSection>
                                        <MenuItem
                                            onClick={this.handleClickToggleEditorMode}
                                            shortcut={shortcutHint('toggleEditorMode', this.props.customShortcuts)}
                                        >
                                            {codeMode ? <BlocksIcon /> : <Code />}
                                            {this.props.intl.formatMessage(codeMode ?
                                                codeModeMessages.switchToBlocks :
                                                codeModeMessages.switchToCode)}
                                        </MenuItem>
                                    </MenuSection>
                                ) : null}
                                <MenuSection>
                                    {this.props.isPlayerOnly ? null : (
                                        <DeletionRestorer>{(handleRestore, {restorable, deletedItem}) => (
                                            <MenuItem
                                                disabled={locked ? !locked.restorable : !restorable}
                                                onClick={locked ?
                                                    this.handleRestoreDeleted : this.handleRestoreOption(handleRestore)}
                                            >
                                                <ArchiveRestore />
                                                {this.restoreOptionMessage(locked ? locked.restorable : deletedItem)}
                                            </MenuItem>
                                        )}</DeletionRestorer>
                                    )}
                                </MenuSection>
                                {this.props.isPlayerOnly ? null : (
                                    <MenuSection>
                                        <MenuItem
                                            disabled={!undoAction}
                                            onClick={this.handleClickUndo}
                                            shortcut={shortcutHint('undo', this.props.customShortcuts)}
                                            subtitle={undoAction ? null : undoUnavailableReason}
                                        >
                                            <Undo />
                                            {this.undoLabel('undo', undoAction)}
                                        </MenuItem>
                                        <MenuItem
                                            disabled={!redoAction}
                                            onClick={this.handleClickRedo}
                                            shortcut={shortcutHint('redo', this.props.customShortcuts)}
                                            subtitle={redoAction ? null : undoUnavailableReason}
                                        >
                                            <Redo />
                                            {this.undoLabel('redo', redoAction)}
                                        </MenuItem>
                                    </MenuSection>
                                )}
                                <MenuSection>
                                    <TurboMode>{(toggleTurboMode, {turboMode}) => (
                                        <MenuItem onClick={locked ? this.handleClickTurbo : toggleTurboMode}>
                                            <Zap />
                                            {(locked ? locked.turbo : turboMode) ? (
                                                <FormattedMessage
                                                    defaultMessage="Turn off Turbo Mode"
                                                    description="Menu bar item for turning off turbo mode"
                                                    id="gui.menuBar.turboModeOff"
                                                />
                                            ) : (
                                                <FormattedMessage
                                                    defaultMessage="Turn on Turbo Mode"
                                                    description="Menu bar item for turning on turbo mode"
                                                    id="gui.menuBar.turboModeOn"
                                                />
                                            )}
                                        </MenuItem>
                                    )}</TurboMode>
                                </MenuSection>
                                <MenuSection>
                                    {this.props.onClickAddonSettings && (
                                        <MenuItem
                                            onClick={this.handleClickAddonSettings}
                                        >
                                            <Puzzle />
                                            <FormattedMessage
                                                defaultMessage="Addons"
                                                description="Menu bar item to open addon settings"
                                                id="tw.menuBar.addons"
                                            />
                                        </MenuItem>
                                    )}
                                    {this.props.onClickDesktopSettings &&
                                        <TWDesktopSettings onClick={this.props.onClickDesktopSettings} />}
                                    <ChangeUsername>{changeUsername => (
                                        <MenuItem onClick={changeUsername}>
                                            <UserPen />
                                            <FormattedMessage
                                                defaultMessage="Change Username"
                                                description="Menu bar item for changing the username"
                                                id="tw.menuBar.changeUsername"
                                            />
                                        </MenuItem>
                                    )}</ChangeUsername>
                                    {this.props.isStudent ? null : (
                                        <CloudVariablesToggler>{(
                                            toggleCloudVariables, {enabled, canUseCloudVariables}
                                        ) => (
                                            canUseCloudVariables ? (
                                                <MenuItem onClick={toggleCloudVariables}>
                                                    <Cloud />
                                                    {enabled ? (
                                                        <FormattedMessage
                                                            defaultMessage="Disable Cloud Variables"
                                                            description="Menu bar item for disabling cloud variables"
                                                            id="tw.menuBar.cloudOff"
                                                        />
                                                    ) : (
                                                        <FormattedMessage
                                                            defaultMessage="Enable Cloud Variables"
                                                            description="Menu bar item for enabling cloud variables"
                                                            id="tw.menuBar.cloudOn"
                                                        />
                                                    )}
                                                </MenuItem>
                                            ) : (
                                                // The editor decides cloud variables when a project opens,
                                                // so this opens the setting that controls it instead.
                                                <MenuItem onClick={this.handleRestoreOption(toggleCloudVariables)}>
                                                    <Cloud />
                                                    {this.props.intl.formatMessage(twMessages.cloudSettings)}
                                                </MenuItem>
                                            )
                                        )}</CloudVariablesToggler>
                                    )}
                                </MenuSection>
                                {hasRotur() && !this.props.isPlayerOnly && !isScratchProject && <MenuSection>
                                    <MenuItem onClick={this.handleClickProducts}>
                                        <ShoppingBag size={20} />
                                        <FormattedMessage
                                            defaultMessage="Products"
                                            description="Menu bar item to manage project products"
                                            id="mw.menuBar.products"
                                        />
                                    </MenuItem>
                                    <MenuItem onClick={this.handleClickGameItems}>
                                        <Backpack size={20} />
                                        <FormattedMessage
                                            defaultMessage="Project items"
                                            description="Menu bar item to manage collectable project items"
                                            id="mw.menuBar.gameItems"
                                        />
                                    </MenuItem>
                                </MenuSection>}
                            </MenuBarMenu>
                        </MenuLabel>
                        {this.props.isPlayerOnly ? null : (
                            <MenuLabel
                                ariaLabel={this.props.intl.formatMessage(menuLabelMessages.tools)}
                                dataItem="tools"
                                open={this.props.toolsMenuOpen}
                                onOpen={this.props.onClickTools}
                                onClose={this.props.onRequestCloseTools}
                            >
                                <Wrench size={20} />
                                <span className={styles.collapsibleLabel}>
                                    <FormattedMessage
                                        defaultMessage="Project"
                                        description="Text for project management dropdown menu"
                                        id="gui.menuBar.tools"
                                    />
                                </span>
                                <ChevronDown size={8} />
                                <MenuBarMenu
                                    className={classNames(styles.menuBarMenu)}
                                    mobileBack
                                    mobileTitle={this.props.intl.formatMessage(menuLabelMessages.tools)}
                                    onMobileClose={this.props.onRequestCloseTools}
                                    open={this.props.toolsMenuOpen}
                                    place={this.props.isRtl ? 'left' : 'right'}
                                >
                                    <MenuSection>
                                        {hasRotur() && <MenuItem
                                            onClick={this.handleClickGitModal}
                                        >
                                            <GitBranch />
                                            <FormattedMessage
                                                defaultMessage="Project history"
                                                description="Menu bar item to open pushed project history"
                                                id="mw.menuBar.git"
                                            />
                                        </MenuItem>}
                                        {hasRotur() && !isScratchProject && <MenuItem
                                            onClick={this.handleClickCollaboration}
                                        >
                                            <Handshake size={20} />
                                            <FormattedMessage
                                                defaultMessage="Live Collaboration"
                                                description="Menu bar item for live collaboration"
                                                id="tw.menuBar.collaboration"
                                            />
                                        </MenuItem>}
                                        <MenuItem onClick={this.handleClickProjectMetadata}>
                                            <Info />
                                            <FormattedMessage
                                                defaultMessage="Project metadata"
                                                // eslint-disable-next-line max-len
                                                description="Menu bar item to view the open project's metadata (author, dates, contents)"
                                                id="mw.menuBar.projectMetadata"
                                            />
                                        </MenuItem>
                                        {!this.props.isPlayerOnly && mediaRecorderSupported && (
                                            <MenuItem onClick={this.handleClickMediaRecorder}>
                                                <Video />
                                                <FormattedMessage
                                                    defaultMessage="Record project video"
                                                    description="Menu bar item to open the project video recorder"
                                                    id="mw.menuBar.recordProjectVideo"
                                                />
                                            </MenuItem>
                                        )}
                                    </MenuSection>
                                    {window.__mistwarpDebuggerToggle || this.props.onClickVariableManager ? (
                                        <MenuSection>
                                            {window.__mistwarpDebuggerToggle && (
                                                <MenuItem
                                                    onClick={this.handleClickDebugger}
                                                >
                                                    <Bug />
                                                    <FormattedMessage
                                                        defaultMessage="Debugger"
                                                        description="Menu bar item to toggle the debugger"
                                                        id="tw.menuBar.debugger"
                                                    />
                                                </MenuItem>
                                            )}
                                            {this.props.onClickVariableManager && (
                                                <MenuItem
                                                    onClick={this.handleClickVariableManager}
                                                >
                                                    <Database />
                                                    <FormattedMessage
                                                        defaultMessage="Variable Manager"
                                                        description="Menu bar item to toggle the variable manager"
                                                        id="tw.menuBar.variableManager"
                                                    />
                                                </MenuItem>
                                            )}
                                        </MenuSection>
                                    ) : null}
                                    <MenuSection>
                                        <MenuItem
                                            onClick={this.handleOpenExtensionLibrary}
                                            shortcut={shortcutHint('extensionLibrary', this.props.customShortcuts)}
                                        >
                                            <PackagePlus />
                                            <FormattedMessage
                                                defaultMessage="Add Extension"
                                                description="Menu bar item for adding or importing extensions"
                                                id="tw.menuBar.extensions.addImport"
                                            />
                                        </MenuItem>
                                        <MenuItem
                                            onClick={this.handleNewExtension}
                                        >
                                            <FilePlus2 />
                                            {this.props.intl.formatMessage(extensionDevMessages.newExtensionMenu)}
                                        </MenuItem>
                                        <MenuItem
                                            onClick={this.handleOpenExtensionManager}
                                            shortcut={shortcutHint('extensionManager', this.props.customShortcuts)}
                                        >
                                            <FileCog />
                                            <FormattedMessage
                                                defaultMessage="Show Extensions in Code Mode"
                                                // eslint-disable-next-line max-len
                                                description="Menu bar item that switches to Code mode and shows the project's extensions"
                                                id="mw.menuBar.extensions.reveal"
                                            />
                                        </MenuItem>
                                        {problemCount > 0 ? (
                                            <MenuItem
                                                onClick={this.handleOpenExtensionProblems}
                                            >
                                                <TriangleAlert />
                                                {this.props.intl.formatMessage(extensionDevMessages.problemsMenu, {
                                                    count: problemCount
                                                })}
                                            </MenuItem>
                                        ) : null}
                                    </MenuSection>
                                </MenuBarMenu>
                            </MenuLabel>
                        )}
                        {(this.props.canChangeTheme || this.props.canChangeLanguage) && <SettingsMenu />}
                        <HelpMenu />
                    </div>

                    {!this.props.isPlayerOnly && (
                        <div
                            data-mw-item="editor-mode"
                            className={styles.menuBarLayoutItem}
                        >
                            <ModeSwitch />
                        </div>
                    )}

                    {!this.props.isPlayerOnly && (
                        <button
                            type="button"
                            className={blockCountStyles['sa-block-count-display']}
                            data-mw-item="block-count"
                            ref={this.blockCountRef}
                        />
                    )}

                    <div
                        data-mw-item="__divider"
                        className={styles.menuBarLayoutItem}
                    >
                        <Divider className={styles.divider} />
                    </div>

                    {this.props.canEditTitle ? (
                        <div
                            data-mw-item="project-title"
                            className={classNames(styles.menuBarItem, styles.growable)}
                        >
                            <ProjectTitleInput
                                className={classNames(styles.titleFieldGrowable)}
                            />
                        </div>
                    ) : (this.props.authorUsername && !this.props.isStudent ? (
                        <AuthorInfo
                            className={styles.authorInfo}
                            imageUrl={this.props.authorThumbnailUrl}
                            projectId={this.props.projectId}
                            projectTitle={this.props.projectTitle}
                            userId={this.props.authorId}
                            username={this.props.authorUsername}
                        />
                    ) : null)}

                    {(this.props.isShowingProject || this.props.isUpdating) && !this.props.isStudent &&
                        this.props.projectId && this.props.projectId !== '0' ? (
                            <div
                                data-mw-item="__view-counter"
                                className={classNames(styles.menuBarItem, styles.viewCounter)}
                            >
                                <TWViewCounter projectId={this.props.projectId} />
                            </div>
                        ) : null}
                    <div
                        data-mw-item="community"
                        className={classNames(styles.menuBarItem, styles.communityButtonWrapper)}
                    >
                        {this.props.isStudent ? null : this.props.enableCommunity ? (
                            this.state.mistwarpProject ? (
                                <CommunityButton
                                    className={styles.menuBarButton}
                                    /* eslint-disable-next-line react/jsx-no-bind */
                                    onClick={this.handleClickSeeMistWarpPage}
                                />
                            ) : null
                        ) : (this.props.enableSeeInside ? (
                            <SeeInsideButton
                                className={styles.menuBarButton}
                                onClick={this.handleClickSeeInside}
                            />
                        ) : [])}
                    </div>
                </div>

                <div
                    data-mw-item="__account-group"
                    className={styles.accountInfoGroup}
                    ref={this.accountGroupRef}
                >
                    {this.props.isPlayerOnly ? null : (
                        <div
                            data-mw-item="save-status"
                            className={classNames(styles.menuBarLayoutItem, styles.saveStatusSlot)}
                        >
                            <TWSaveStatus
                                showSaveFilePicker={this.props.showSaveFilePicker}
                            />
                        </div>
                    )}
                    {aboutButton && (
                        <div
                            data-mw-item="about"
                            className={styles.menuBarLayoutItem}
                        >
                            {aboutButton}
                        </div>
                    )}
                    <div
                        data-mw-item="collab-presence"
                        className={styles.menuBarLayoutItem}
                    >
                        <CollabPresence />
                    </div>
                    <div
                        data-mw-item="mw-editor-nav"
                        className={classNames(styles.menuBarLayoutItem, styles.editorNavSlot)}
                    >
                        <MwEditorNav isPlatformProject={Boolean(this.state.mistwarpProject)} />
                    </div>
                    <div
                        data-mw-item="rotur-account"
                        className={classNames(styles.menuBarLayoutItem, styles.roturAccountSlot)}
                    >
                        <RoturAccount />
                    </div>
                </div>
            </Box>
        );

        return (
            <React.Fragment>
                {menuBar}
                {!this.props.isPlayerOnly && mediaRecorderSupported && (
                    <MediaRecorderButton
                        openRequest={this.state.mediaRecorderOpenRequest}
                        projectTitle={this.props.projectTitle}
                        vm={this.props.vm}
                    />
                )}
            </React.Fragment>
        );
    }
}

MenuBar.propTypes = {
    enableSeeInside: PropTypes.bool,
    onClickSeeInside: PropTypes.func,
    aboutMenuOpen: PropTypes.bool,
    accountMenuOpen: PropTypes.bool,
    authorId: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]),
    authorThumbnailUrl: PropTypes.string,
    authorUsername: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]),
    blocksTabVisible: PropTypes.bool,
    codeMode: PropTypes.bool,
    dispatchAction: PropTypes.func,
    canChangeLanguage: PropTypes.bool,
    canChangeTheme: PropTypes.bool,
    canEditTitle: PropTypes.bool,
    canManageFiles: PropTypes.bool,
    className: PropTypes.string,
    logo: PropTypes.string,
    errors: PropTypes.arrayOf(PropTypes.shape({
        sprite: PropTypes.string,
        error: PropTypes.string,
        id: PropTypes.number
    })),
    errorsMenuOpen: PropTypes.bool,
    onClickErrors: PropTypes.func,
    onRequestCloseErrors: PropTypes.func,
    confirmReadyToReplaceProject: PropTypes.func,
    currentLocale: PropTypes.string.isRequired,
    customShortcuts: PropTypes.objectOf(PropTypes.string),
    editMenuOpen: PropTypes.bool,
    editorMenuOpen: PropTypes.bool,
    enableCommunity: PropTypes.bool,
    fileMenuOpen: PropTypes.bool,
    workspaceBookmarksMenuOpen: PropTypes.bool,
    toolsMenuOpen: PropTypes.bool,
    handleSaveProject: PropTypes.func,
    intl: intlShape,
    isMobileEditor: PropTypes.bool,
    isPlayerOnly: PropTypes.bool,
    isRtl: PropTypes.bool,
    onDeletionRestored: PropTypes.func,
    onShowRestoreError: PropTypes.func,
    restoreDeletion: PropTypes.shape({
        restoreFun: PropTypes.func,
        sequence: PropTypes.number
    }),
    isShowingProject: PropTypes.bool,
    isUpdating: PropTypes.bool,
    locale: PropTypes.string.isRequired,
    loginMenuOpen: PropTypes.bool,
    onClickAbout: PropTypes.oneOfType([
        PropTypes.func, // button mode: call this callback when the About button is clicked
        PropTypes.arrayOf( // menu mode: list of items in the About menu
            PropTypes.shape({
                title: PropTypes.string, // text for the menu item
                onClick: PropTypes.func // call this callback when the menu item is clicked
            })
        )
    ]),
    onClickAccount: PropTypes.func,
    onClickAddonSettings: PropTypes.func,
    onClickCollaboration: PropTypes.func,
    onClickDesktopSettings: PropTypes.func,
    onClickPackager: PropTypes.func,
    onClickRestorePoints: PropTypes.func,
    onClickProjectMetadata: PropTypes.func,
    onClickProducts: PropTypes.func,
    onClickGameItems: PropTypes.func,
    onClickVariableManager: PropTypes.func,
    onClickAddRestorePoint: PropTypes.func,
    onClickExtensionManager: PropTypes.func,
    extensionProblemCount: PropTypes.number,
    extensionProblemFirstId: PropTypes.string,
    onNewExtension: PropTypes.func,
    onOpenExtensionProblemsFor: PropTypes.func,
    openSimpleDialog: PropTypes.func.isRequired,
    showToast: PropTypes.func,
    onClickEdit: PropTypes.func,
    onClickEditor: PropTypes.func,
    onClickFile: PropTypes.func,
    onClickWorkspaceBookmarks: PropTypes.func,
    onClickLogin: PropTypes.func,
    onClickNew: PropTypes.func,
    onClickNewWindow: PropTypes.func,
    onClickPreferencesModal: PropTypes.func,
    onClickGitModal: PropTypes.func,

    onOpenSettingsModal: PropTypes.func,
    onLogOut: PropTypes.func,
    onOpenExtensionLibrary: PropTypes.func,
    onOpenExtensionManagerModal: PropTypes.func,
    onOpenRegistration: PropTypes.func,
    onProjectTelemetryEvent: PropTypes.func,
    onRequestCloseAbout: PropTypes.func,
    onRequestCloseAccount: PropTypes.func,
    onRequestCloseEdit: PropTypes.func,
    onRequestCloseEditor: PropTypes.func,
    onRequestCloseFile: PropTypes.func,
    onRequestCloseWorkspaceBookmarks: PropTypes.func,
    onRequestCloseLogin: PropTypes.func,
    onClickTools: PropTypes.func,
    onRequestCloseTools: PropTypes.func,
    onRequestOpenAbout: PropTypes.func,
    onStartSelectingFileUpload: PropTypes.func,
    onToggleLoginOpen: PropTypes.func,
    projectId: PropTypes.string,
    projectTitle: PropTypes.string,
    projectChanged: PropTypes.bool,
    roturReady: PropTypes.bool,
    isStudent: PropTypes.bool,
    onProjectUnchanged: PropTypes.func,
    onShowGitStatus: PropTypes.func,
    onCloseGitStatus: PropTypes.func,
    onGitStatusDone: PropTypes.func,
    showSaveFilePicker: PropTypes.func,
    theme: PropTypes.shape({
        menuBarAlign: PropTypes.string
    }),
    vm: PropTypes.instanceOf(VM).isRequired
};

MenuBar.contextTypes = {
    store: PropTypes.object
};

const countProblemsFor = (devState, id) => countAllProblems({
    staticProblems: {[id]: devState.staticProblems[id] || []},
    loadProblems: {[id]: devState.loadProblems[id] || []},
    runtimeProblems: {[id]: devState.runtimeProblems[id] || []}
});

const firstProblemExtension = devState => {
    const ids = Object.keys(devState.loadProblems).concat(
        Object.keys(devState.staticProblems),
        Object.keys(devState.runtimeProblems)
    );
    return ids.find(id => countProblemsFor(devState, id) > 0) || null;
};

const mapStateToProps = (state, ownProps) => {
    const loadingState = state.scratchGui.projectState.loadingState;
    return {
        authorUsername: state.scratchGui.tw.author.username,
        authorThumbnailUrl: state.scratchGui.tw.author.thumbnail,
        blocksTabVisible: isBlocksEditorVisible(state),
        codeMode: isCodeMode(state),
        projectId: state.scratchGui.projectState.projectId,
        aboutMenuOpen: aboutMenuOpen(state),
        extensionProblemCount: countAllProblems(state.scratchGui.extensionDev),
        extensionProblemFirstId: firstProblemExtension(state.scratchGui.extensionDev),
        accountMenuOpen: accountMenuOpen(state),
        currentLocale: state.locales.locale,
        customShortcuts: state.scratchGui.shortcuts && state.scratchGui.shortcuts.customShortcuts,
        fileMenuOpen: fileMenuOpen(state),
        editMenuOpen: editMenuOpen(state),
        workspaceBookmarksMenuOpen: workspaceBookmarksMenuOpen(state),
        errors: state.scratchGui.tw.compileErrors,
        errorsMenuOpen: errorsMenuOpen(state),
        toolsMenuOpen: toolsMenuOpen(state),
        isPlayerOnly: state.scratchGui.mode.isPlayerOnly,
        isRtl: state.locales.isRtl,
        isUpdating: getIsUpdating(loadingState),
        isShowingProject: getIsShowingProject(loadingState),
        locale: state.locales.locale,
        loginMenuOpen: loginMenuOpen(state),
        projectTitle: state.scratchGui.projectTitle,
        projectChanged: state.scratchGui.projectChanged,
        restoreDeletion: state.scratchGui.restoreDeletion,
        roturReady: state.scratchGui.rotur && state.scratchGui.rotur.status === 'ready',
        isStudent: Boolean(state.scratchGui.rotur && state.scratchGui.rotur.isStudent),
        theme: state.scratchGui.theme.theme,
        vm: state.scratchGui.vm
    };
};

const mapDispatchToProps = dispatch => ({
    dispatchAction: action => dispatch(action),
    onClickSeeInside: () => dispatch(setPlayer(false)),
    onOpenExtensionLibrary: () => dispatch(openExtensionLibrary()),
    onClickAccount: () => dispatch(openAccountMenu()),
    onRequestCloseAccount: () => dispatch(closeAccountMenu()),
    onClickCollaboration: () => dispatch(openCollaborationModal()),
    onClickFile: () => dispatch(openFileMenu()),
    onRequestCloseFile: () => dispatch(closeFileMenu()),
    onProjectUnchanged: () => dispatch(setProjectUnchanged()),
    onShowGitStatus: alertId => dispatch(showStandardAlert(alertId)),
    onDeletionRestored: restoreFun => dispatch(removeRestore(restoreFun)),
    onShowRestoreError: () => dispatch(showStandardAlert('assetRestoreError')),
    onCloseGitStatus: alertId => dispatch(closeAlertWithId(alertId)),
    onGitStatusDone: alertId => showAlertWithTimeout(dispatch, alertId),
    onClickWorkspaceBookmarks: () => dispatch(openWorkspaceBookmarksMenu()),
    onRequestCloseWorkspaceBookmarks: () => dispatch(closeWorkspaceBookmarksMenu()),
    onClickEdit: () => dispatch(openEditMenu()),
    onRequestCloseEdit: () => dispatch(closeEditMenu()),
    onClickErrors: () => dispatch(openErrorsMenu()),
    onRequestCloseErrors: () => dispatch(closeErrorsMenu()),
    onClickTools: () => dispatch(openToolsMenu()),
    onRequestCloseTools: () => dispatch(closeToolsMenu()),
    onClickLogin: () => dispatch(openLoginMenu()),
    onRequestCloseLogin: () => dispatch(closeLoginMenu()),
    onRequestOpenAbout: () => dispatch(openAboutMenu()),
    onRequestCloseAbout: () => dispatch(closeAboutMenu()),
    onClickRestorePoints: () => dispatch(openRestorePointModal()),
    onClickProjectMetadata: () => dispatch(openProjectMetadataModal()),
    onClickProducts: () => dispatch(openProductsModal()),
    onClickGameItems: () => dispatch(openGameItemsModal()),
    onClickVariableManager: () => dispatch(openVariableManagerModal()),
    onClickExtensionManager: () => dispatch(openExtensionManagerModal()),
    onNewExtension: () => openNewExtension(dispatch, null),
    onOpenExtensionProblemsFor: id => openExtension(dispatch, id),
    onClickGitModal: () => {
        dispatch(closeEditMenu());
        dispatch(openGitModal());
    },
    onOpenSettingsModal: () => dispatch(openSettingsModal()),
    onClickNew: needSave => {
        dispatch(setPlayer(false));
        dispatch(requestNewProject(needSave));
        dispatch(setFileHandle(null));
    }
});

export default compose(
    injectIntl,
    MenuBarHOC,
    connect(
        mapStateToProps,
        mapDispatchToProps
    )
)(MenuBar);

export {MenuBar, mapDispatchToProps};
