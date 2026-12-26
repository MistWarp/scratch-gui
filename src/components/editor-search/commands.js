import {
    Archive,
    Backpack,
    Blocks as BlocksIcon,
    Bug,
    CircleHelp,
    Code,
    FileText,
    Flag,
    FolderOpen,
    History,
    Image as ImageIcon,
    Keyboard,
    Library,
    Maximize,
    Package,
    PackagePlus,
    Paintbrush,
    Save,
    Settings,
    Square,
    Users,
    Variable,
    Volume2,
    Zap
} from 'lucide-react';
import {defineMessages} from 'react-intl';

import {HELP_ENTRIES} from '../../lib/help/index.js';
import {switchToBlocks, switchToCode} from '../../lib/code-mode/mode-switch.js';
import {lockedGuest} from '../../lib/locked-editor.js';
import {formatShortcutKey} from '../../lib/shortcuts/command-palette.js';
import {executeShortcut, getShortcuts} from '../../lib/shortcuts/event-router.js';
import {searchable} from '../../modules/editor-search';
import {openCollaborationModal} from '../../reducers/collaboration.js';
import {
    BLOCKS_TAB_INDEX,
    COSTUMES_TAB_INDEX,
    SOUNDS_TAB_INDEX,
    showBlocksTab
} from '../../reducers/editor-tab.js';
import {
    openBackdropLibrary,
    openDebuggerModal,
    openExtensionLibrary,
    openExtensionManagerModal,
    openGitModal,
    openHelp,
    openProjectMetadataModal,
    openRestorePointModal,
    openSettingsModal,
    openShortcutManagerModal,
    openVariableManagerModal
} from '../../reducers/modals.js';

const labels = defineMessages({
    run: {
        id: 'gui.searchPalette.command.run',
        defaultMessage: 'Run the project',
        description: 'Command in the search window that clicks the green flag'
    },
    stop: {
        id: 'gui.searchPalette.command.stop',
        defaultMessage: 'Stop the project',
        description: 'Command in the search window that stops every script'
    },
    save: {
        id: 'gui.searchPalette.command.save',
        defaultMessage: 'Save the project',
        description: 'Command in the search window that saves the project'
    },
    load: {
        id: 'gui.searchPalette.command.load',
        defaultMessage: 'Open a project from this computer',
        description: 'Command in the search window that loads a project file'
    },
    package: {
        id: 'gui.searchPalette.command.package',
        defaultMessage: 'Package the project as an app or web page',
        description: 'Command in the search window that opens the packager'
    },
    settings: {
        id: 'gui.searchPalette.command.settings',
        defaultMessage: 'Open settings',
        description: 'Command in the search window that opens the settings'
    },
    shortcuts: {
        id: 'gui.searchPalette.command.shortcuts',
        defaultMessage: 'Show keyboard shortcuts',
        description: 'Command in the search window that opens the keyboard shortcuts'
    },
    addExtension: {
        id: 'gui.searchPalette.command.addExtension',
        defaultMessage: 'Add an extension',
        description: 'Command in the search window that opens the extension library'
    },
    showExtensions: {
        id: 'gui.searchPalette.command.showExtensions',
        defaultMessage: 'Manage extensions in Code mode',
        description: 'Command in the search window that lists the extensions of the project'
    },
    addSprite: {
        id: 'gui.searchPalette.command.addSprite',
        defaultMessage: 'Choose a sprite from the library',
        description: 'Command in the search window that opens the sprite library'
    },
    addCostume: {
        id: 'gui.searchPalette.command.addCostume',
        defaultMessage: 'Choose a costume from the library',
        description: 'Command in the search window that opens the costume library'
    },
    addBackdrop: {
        id: 'gui.searchPalette.command.addBackdrop',
        defaultMessage: 'Choose a backdrop from the library',
        description: 'Command in the search window that opens the backdrop library'
    },
    addSound: {
        id: 'gui.searchPalette.command.addSound',
        defaultMessage: 'Choose a sound from the library',
        description: 'Command in the search window that opens the sound library'
    },
    scripts: {
        id: 'gui.searchPalette.command.scripts',
        defaultMessage: 'Go to scripts',
        description: 'Command in the search window that opens the scripts tab'
    },
    costumes: {
        id: 'gui.searchPalette.command.costumes',
        defaultMessage: 'Go to costumes',
        description: 'Command in the search window that opens the costumes tab'
    },
    sounds: {
        id: 'gui.searchPalette.command.sounds',
        defaultMessage: 'Go to sounds',
        description: 'Command in the search window that opens the sounds tab'
    },
    blocksMode: {
        id: 'gui.searchPalette.command.blocksMode',
        defaultMessage: 'Switch to Blocks mode',
        description: 'Command in the search window that shows the project as blocks'
    },
    codeMode: {
        id: 'gui.searchPalette.command.codeMode',
        defaultMessage: 'Switch to Code mode',
        description: 'Command in the search window that shows the project as text code'
    },
    turbo: {
        id: 'gui.searchPalette.command.turbo',
        defaultMessage: 'Turn Turbo Mode on or off',
        description: 'Command in the search window that toggles turbo mode'
    },
    fullScreen: {
        id: 'gui.searchPalette.command.fullScreen',
        defaultMessage: 'Show the stage full screen',
        description: 'Command in the search window that makes the stage fill the window'
    },
    backpack: {
        id: 'gui.searchPalette.command.backpack',
        defaultMessage: 'Open or close the backpack',
        description: 'Command in the search window that toggles the backpack'
    },
    history: {
        id: 'gui.searchPalette.command.history',
        defaultMessage: 'Open project history',
        description: 'Command in the search window that opens the saved versions of the project'
    },
    backups: {
        id: 'gui.searchPalette.command.backups',
        defaultMessage: 'Open device backups',
        description: 'Command in the search window that opens the automatic backups on this device'
    },
    details: {
        id: 'gui.searchPalette.command.details',
        defaultMessage: 'Open project details',
        description: 'Command in the search window that opens the project details'
    },
    collaboration: {
        id: 'gui.searchPalette.command.collaboration',
        defaultMessage: 'Work on this project with other people',
        description: 'Command in the search window that opens live collaboration'
    },
    variables: {
        id: 'gui.searchPalette.command.variables',
        defaultMessage: 'Open the variable manager',
        description: 'Command in the search window that opens the variable manager'
    },
    debugger: {
        id: 'gui.searchPalette.command.debugger',
        defaultMessage: 'Open the debugger',
        description: 'Command in the search window that opens the debugger'
    },
    help: {
        id: 'gui.searchPalette.command.help',
        defaultMessage: 'Open help',
        description: 'Command in the search window that opens the help'
    }
});

const COMMANDS = [
    {
        id: 'green-flag',
        label: labels.run,
        icon: Flag,
        shortcut: 'greenFlag',
        keywords: 'start play go green flag',
        run: ({vm}) => vm.greenFlag()
    },
    {
        id: 'stop',
        label: labels.stop,
        icon: Square,
        shortcut: 'stopAll',
        keywords: 'halt end stop all',
        run: ({vm}) => vm.stopAll()
    },
    {
        id: 'save',
        label: labels.save,
        icon: Save,
        shortcut: 'save',
        keywords: 'download store keep'
    },
    {
        id: 'load',
        label: labels.load,
        icon: FolderOpen,
        shortcut: 'loadFromComputer',
        keywords: 'load file import sb3'
    },
    {
        id: 'package',
        label: labels.package,
        icon: Package,
        shortcut: 'packageProject',
        keywords: 'export html exe packager convert'
    },
    {
        id: 'open-settings',
        label: labels.settings,
        icon: Settings,
        shortcut: 'settings',
        action: openSettingsModal,
        keywords: 'preferences options theme dark appearance fps language'
    },
    {
        id: 'shortcuts',
        label: labels.shortcuts,
        icon: Keyboard,
        action: openShortcutManagerModal,
        hostCommand: 'shortcutManager',
        keywords: 'keys hotkeys keybinds'
    },
    {
        id: 'open-extensions',
        label: labels.addExtension,
        icon: PackagePlus,
        action: openExtensionLibrary,
        shortcut: 'extensionLibrary',
        keywords: 'library pen music video more blocks'
    },
    {
        id: 'reveal-extensions',
        label: labels.showExtensions,
        icon: PackagePlus,
        action: openExtensionManagerModal,
        shortcut: 'extensionManager',
        keywords: 'remove reorder'
    },
    {
        id: 'add-sprite',
        label: labels.addSprite,
        icon: Library,
        shortcut: 'spriteLibrary',
        keywords: 'add new character'
    },
    {
        id: 'add-costume',
        label: labels.addCostume,
        icon: Library,
        shortcut: 'costumeLibrary',
        keywords: 'add new image'
    },
    {
        id: 'add-backdrop',
        label: labels.addBackdrop,
        icon: ImageIcon,
        action: openBackdropLibrary,
        keywords: 'add new background scene'
    },
    {
        id: 'add-sound',
        label: labels.addSound,
        icon: Library,
        shortcut: 'soundLibrary',
        keywords: 'add new music audio'
    },
    {
        id: 'tab-code',
        label: labels.scripts,
        icon: BlocksIcon,
        shortcut: 'blocksTab',
        keywords: 'tab workspace code',
        action: () => showBlocksTab(BLOCKS_TAB_INDEX)
    },
    {
        id: 'tab-costumes',
        label: labels.costumes,
        icon: Paintbrush,
        shortcut: 'costumesTab',
        keywords: 'tab paint draw images',
        action: () => showBlocksTab(COSTUMES_TAB_INDEX)
    },
    {
        id: 'tab-sounds',
        label: labels.sounds,
        icon: Volume2,
        shortcut: 'soundsTab',
        keywords: 'tab audio record',
        action: () => showBlocksTab(SOUNDS_TAB_INDEX)
    },
    {
        id: 'mode-blocks',
        label: labels.blocksMode,
        icon: BlocksIcon,
        shortcut: 'toggleEditorMode',
        keywords: 'visual scratch',
        isShown: ({codeMode}) => codeMode,
        run: switchToBlocks
    },
    {
        id: 'mode-code',
        label: labels.codeMode,
        icon: Code,
        shortcut: 'toggleEditorMode',
        keywords: 'text fractch explorer files',
        isShown: ({codeMode}) => !codeMode,
        run: ({dispatch, isBlocksVisible, vm}) => switchToCode({dispatch, vm, blocksVisible: isBlocksVisible})
    },
    {
        id: 'turbo',
        label: labels.turbo,
        icon: Zap,
        keywords: 'fast speed',
        run: ({vm}) => vm.setTurboMode(!vm.runtime.turboMode)
    },
    {
        id: 'full-screen',
        label: labels.fullScreen,
        icon: Maximize,
        shortcut: 'stageFullScreen',
        keywords: 'fullscreen big'
    },
    {
        id: 'backpack',
        label: labels.backpack,
        icon: Backpack,
        shortcut: 'toggleBackpack',
        keywords: 'copy between projects'
    },
    {
        id: 'project-history',
        label: labels.history,
        icon: History,
        action: openGitModal,
        hostCommand: 'projectHistory',
        keywords: 'git version control commits restore undo'
    },
    {
        id: 'restore-points',
        label: labels.backups,
        icon: Archive,
        action: openRestorePointModal,
        hostCommand: 'restorePoints',
        shortcut: 'restorePoints',
        keywords: 'recover restore points autosave lost'
    },
    {
        id: 'project-details',
        label: labels.details,
        icon: FileText,
        action: openProjectMetadataModal,
        keywords: 'metadata author information title'
    },
    {
        id: 'live-collaboration',
        label: labels.collaboration,
        icon: Users,
        action: openCollaborationModal,
        hostCommand: 'liveCollaboration',
        keywords: 'live collaboration share invite room multiplayer friends'
    },
    {
        id: 'variable-manager',
        label: labels.variables,
        icon: Variable,
        action: openVariableManagerModal,
        keywords: 'lists data values'
    },
    {
        id: 'debugger',
        label: labels.debugger,
        icon: Bug,
        action: openDebuggerModal,
        keywords: 'debug errors breakpoints logs problems'
    },
    {
        id: 'open-help',
        label: labels.help,
        icon: CircleHelp,
        action: openHelp,
        keywords: 'docs documentation guide support tutorial'
    }
];

const SUGGESTED_IDS = ['green-flag', 'save', 'add-sprite', 'open-extensions', 'open-settings', 'open-help'];

const runCommand = (command, context) => {
    const guest = lockedGuest();
    if (guest && command.hostCommand) return guest.command(command.hostCommand);
    if (command.run) return command.run(context);
    if (command.action) return context.dispatch(command.action());
    const shortcut = getShortcuts().find(candidate => candidate.id === command.shortcut);
    if (shortcut) executeShortcut(shortcut);
};

const commandRows = context => {
    const keys = new Map(getShortcuts().map(shortcut => [shortcut.id, shortcut.key]));
    return COMMANDS.filter(command => !command.isShown || command.isShown(context)).map(command => ({
        id: `command:${command.id}`,
        kind: 'command',
        commandId: command.id,
        title: context.intl.formatMessage(command.label),
        icon: command.icon,
        keywords: searchable(command.keywords),
        shortcut: formatShortcutKey(keys.get(command.shortcut)),
        run: () => runCommand(command, context)
    }));
};

const helpRows = ({dispatch}) => HELP_ENTRIES.map(entry => ({
    id: `help:${entry.id}`,
    kind: 'help',
    commandId: `docs:${entry.id}`,
    title: entry.title,
    detail: entry.short,
    keywords: searchable([...(entry.keywords || []), entry.category].join(' ')),
    run: () => dispatch(openHelp(entry.id))
}));

export {
    SUGGESTED_IDS,
    commandRows,
    helpRows
};
