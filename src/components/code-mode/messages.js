import {defineMessages} from 'react-intl';

export default defineMessages({
    editorMode: {
        id: 'mw.codeMode.editorMode',
        defaultMessage: 'Editor mode',
        description: 'Accessible label for the Blocks and Code mode switch'
    },
    blocksMode: {
        id: 'mw.codeMode.blocksMode',
        defaultMessage: 'Blocks',
        description: 'Button that switches the editor to Blocks mode'
    },
    codeMode: {
        id: 'mw.codeMode.codeMode',
        defaultMessage: 'Code',
        description: 'Button that switches the editor to Code mode, a text editor workbench'
    },
    switchToBlocks: {
        id: 'mw.codeMode.switchToBlocks',
        defaultMessage: 'Switch to Blocks',
        description: 'Edit menu item that switches the editor from Code mode back to Blocks mode'
    },
    switchToCode: {
        id: 'mw.codeMode.switchToCode',
        defaultMessage: 'Switch to Code',
        description: 'Edit menu item that switches the editor to Code mode, a text editor workbench'
    },
    sprites: {
        id: 'mw.codeMode.sprites',
        defaultMessage: 'Sprites',
        description: 'Dock tab and heading of the list of sprites and their files in Code mode'
    },
    scene: {
        id: 'mw.codeMode.scene',
        defaultMessage: 'Scene',
        description: 'Tab that shows the stage at a large size, to arrange sprites on it'
    },
    sceneTooltip: {
        id: 'mw.codeMode.sceneTooltip',
        defaultMessage: 'Open the stage in the editor area to arrange sprites on it',
        description: 'Tooltip of the button that opens the Scene tab in Code mode'
    },
    sceneHint: {
        id: 'mw.codeMode.sceneHint',
        defaultMessage: 'Scene. Click a sprite to select it, then drag it or use the arrow keys to move it.',
        description: 'Accessible name of the stage in the Scene tab'
    },
    addCostume: {
        id: 'mw.codeMode.addCostume',
        defaultMessage: 'Add costume',
        description: 'Button that opens the menu for adding a costume'
    },
    addBackdrop: {
        id: 'mw.codeMode.addBackdrop',
        defaultMessage: 'Add backdrop',
        description: 'Button that opens the menu for adding a backdrop'
    },
    addSound: {
        id: 'mw.codeMode.addSound',
        defaultMessage: 'Add sound',
        description: 'Button that opens the menu for adding a sound'
    },
    toggleExplorer: {
        id: 'mw.codeMode.toggleDock',
        defaultMessage: 'Show or hide the side panel',
        description: 'Tooltip for the button that shows or hides the Code mode file tree'
    },
    stage: {
        id: 'mw.codeMode.stage',
        defaultMessage: 'Stage',
        description: 'Explorer row for the Stage'
    },
    costumes: {
        id: 'mw.codeMode.costumes',
        defaultMessage: 'Costumes',
        description: 'Explorer folder holding a sprite costumes'
    },
    backdrops: {
        id: 'mw.codeMode.backdrops',
        defaultMessage: 'Backdrops',
        description: 'Explorer folder holding the Stage backdrops'
    },
    sounds: {
        id: 'mw.codeMode.sounds',
        defaultMessage: 'Sounds',
        description: 'Explorer folder holding sounds'
    },
    extensions: {
        id: 'mw.codeMode.extensions',
        defaultMessage: 'Extensions',
        description: 'Explorer folder holding the project extensions'
    },
    noExtensions: {
        id: 'mw.codeMode.noExtensions',
        defaultMessage: 'No extensions',
        description: 'Shown inside the Extensions folder when the project has none'
    },
    builtIn: {
        id: 'mw.codeMode.builtIn',
        defaultMessage: 'Built in',
        description: 'Label on an extension row that has no editable source'
    },
    problemCount: {
        id: 'mw.codeMode.problemCount',
        defaultMessage: '{count, plural, one {# problem} other {# problems}}',
        description: 'Problem count shown on an explorer row'
    },
    addSprite: {
        id: 'mw.codeMode.addSprite',
        defaultMessage: 'Add sprite',
        description: 'Explorer button that opens the menu for adding a sprite'
    },
    paintSprite: {
        id: 'mw.codeMode.paintSprite',
        defaultMessage: 'Paint new sprite',
        description: 'Explorer menu item that adds a blank sprite to draw'
    },
    uploadSprite: {
        id: 'mw.codeMode.uploadSprite',
        defaultMessage: 'Upload sprite',
        description: 'Explorer menu item that adds sprites from the computer'
    },
    spriteLibrary: {
        id: 'mw.codeMode.spriteLibrary',
        defaultMessage: 'Choose a sprite',
        description: 'Explorer menu item that opens the sprite library'
    },
    surpriseSprite: {
        id: 'mw.codeMode.surpriseSprite',
        defaultMessage: 'Surprise sprite',
        description: 'Explorer menu item that adds a random sprite'
    },
    paintCostume: {
        id: 'mw.codeMode.paintCostume',
        defaultMessage: 'Paint new costume',
        description: 'Explorer menu item that adds a blank costume to draw'
    },
    uploadCostume: {
        id: 'mw.codeMode.uploadCostume',
        defaultMessage: 'Upload costume',
        description: 'Explorer menu item that adds costumes from the computer'
    },
    costumeLibrary: {
        id: 'mw.codeMode.costumeLibrary',
        defaultMessage: 'Choose a costume',
        description: 'Explorer menu item that opens the costume library'
    },
    paintBackdrop: {
        id: 'mw.codeMode.paintBackdrop',
        defaultMessage: 'Paint new backdrop',
        description: 'Explorer menu item that adds a blank backdrop to draw'
    },
    uploadBackdrop: {
        id: 'mw.codeMode.uploadBackdrop',
        defaultMessage: 'Upload backdrop',
        description: 'Explorer menu item that adds backdrops from the computer'
    },
    backdropLibrary: {
        id: 'mw.codeMode.backdropLibrary',
        defaultMessage: 'Choose a backdrop',
        description: 'Explorer menu item that opens the backdrop library'
    },
    recordSound: {
        id: 'mw.codeMode.recordSound',
        defaultMessage: 'Record sound',
        description: 'Explorer menu item that records a new sound'
    },
    uploadSound: {
        id: 'mw.codeMode.uploadSound',
        defaultMessage: 'Upload sound',
        description: 'Explorer menu item that adds sounds from the computer'
    },
    soundLibrary: {
        id: 'mw.codeMode.soundLibrary',
        defaultMessage: 'Choose a sound',
        description: 'Explorer menu item that opens the sound library'
    },
    newExtension: {
        id: 'mw.codeMode.newExtension',
        defaultMessage: 'New extension',
        description: 'Explorer menu item and button that start a new extension'
    },
    addExtension: {
        id: 'mw.codeMode.addExtension',
        defaultMessage: 'Add extension',
        description: 'Explorer menu item that opens the extension library'
    },
    open: {
        id: 'mw.codeMode.open',
        defaultMessage: 'Open',
        description: 'Explorer menu item that opens a file'
    },
    rename: {
        id: 'mw.codeMode.rename',
        defaultMessage: 'Rename',
        description: 'Explorer menu item that renames a sprite or file'
    },
    duplicate: {
        id: 'mw.codeMode.duplicate',
        defaultMessage: 'Duplicate',
        description: 'Explorer menu item that duplicates a sprite or file'
    },
    delete: {
        id: 'mw.codeMode.delete',
        defaultMessage: 'Delete',
        description: 'Explorer menu item that deletes a sprite or file'
    },
    export: {
        id: 'mw.codeMode.export',
        defaultMessage: 'Export',
        description: 'Explorer menu item that saves a sprite or file to the computer'
    },
    close: {
        id: 'mw.codeMode.close',
        defaultMessage: 'Close',
        description: 'Closes an editor tab'
    },
    closeOthers: {
        id: 'mw.codeMode.closeOthers',
        defaultMessage: 'Close others',
        description: 'Closes every editor tab except this one'
    },
    nextTab: {
        id: 'mw.codeMode.nextTab',
        defaultMessage: 'Next tab',
        description: 'Switches to the next editor tab'
    },
    previousTab: {
        id: 'mw.codeMode.previousTab',
        defaultMessage: 'Previous tab',
        description: 'Switches to the previous editor tab'
    },
    editorTabs: {
        id: 'mw.codeMode.editorTabs',
        defaultMessage: 'Open files',
        description: 'Accessible label for the row of editor tabs in Code mode'
    },
    emptyEditor: {
        id: 'mw.codeMode.emptyEditor',
        defaultMessage: 'Open a file from the explorer',
        description: 'Shown in the Code mode editor area when no file is open'
    },
    quickOpen: {
        id: 'mw.codeMode.quickOpen',
        defaultMessage: 'Quick open',
        description: 'Button and dialog title for searching every file in the project'
    },
    quickOpenPlaceholder: {
        id: 'mw.codeMode.quickOpenPlaceholder',
        defaultMessage: 'Search files',
        description: 'Placeholder in the quick open search box'
    },
    noMatches: {
        id: 'mw.codeMode.noMatches',
        defaultMessage: 'No matching files',
        description: 'Shown in quick open when nothing matches the search'
    },
    readOnlyHint: {
        id: 'mw.codeMode.readOnlyHint',
        defaultMessage: 'Locked scripts are kept exactly as they are. Edit them in Blocks mode.',
        description: 'Tooltip on the message that counts locked scripts in a text tab'
    },
    loading: {
        id: 'mw.codeMode.loading',
        defaultMessage: 'Loading',
        description: 'Header message while a script text tab is being generated'
    },
    emitFailed: {
        id: 'mw.codeMode.emitFailed',
        defaultMessage: 'Could not show these scripts as text: {message}',
        description: 'Header message when a sprite cannot be converted to text'
    },
    runSprite: {
        id: 'mw.codeMode.runSprite',
        defaultMessage: 'Run this sprite',
        description: 'Menu item that runs the green flag scripts of the open sprite'
    },
    stopSprite: {
        id: 'mw.codeMode.stopSprite',
        defaultMessage: 'Stop this sprite',
        description: 'Menu item that stops the scripts of the open sprite'
    },
    showBlock: {
        id: 'mw.codeMode.showBlock',
        defaultMessage: 'Show block',
        description: 'Menu item that switches to Blocks mode and selects the block under the cursor'
    },
    showInCode: {
        id: 'mw.codeMode.showInCode',
        defaultMessage: 'Show in code',
        description: 'Block context menu item that opens the block in Code mode'
    },
    copy: {
        id: 'mw.codeMode.copy',
        defaultMessage: 'Copy',
        description: 'Menu item that copies selected text'
    },
    openToEdit: {
        id: 'mw.codeMode.openToEdit',
        defaultMessage: 'Open to edit',
        description: 'Button on a costume or sound tab of a sprite that is not selected'
    },
    otherSprite: {
        id: 'mw.codeMode.otherSprite',
        defaultMessage: 'This file belongs to {name}, which is not the selected sprite.',
        description: 'Shown on a costume or sound tab whose sprite is not selected'
    },
    problems: {
        id: 'mw.codeMode.problems',
        defaultMessage: 'Problems',
        description: 'Panel tab listing problems in every file'
    },
    output: {
        id: 'mw.codeMode.output',
        defaultMessage: 'Output',
        description: 'Panel tab listing extension messages'
    },
    noProblems: {
        id: 'mw.codeMode.noProblems',
        defaultMessage: 'No problems',
        description: 'Shown in the Problems panel when there are none'
    },
    noOutput: {
        id: 'mw.codeMode.noOutput',
        defaultMessage: 'No output yet',
        description: 'Shown in the Output panel when it is empty'
    },
    showPanel: {
        id: 'mw.codeMode.showPanel',
        defaultMessage: 'Show panel',
        description: 'Tooltip for the button that opens the Code mode bottom panel'
    },
    hidePanel: {
        id: 'mw.codeMode.hidePanel',
        defaultMessage: 'Hide panel',
        description: 'Tooltip for the button that closes the Code mode bottom panel'
    },
    lineColumn: {
        id: 'mw.codeMode.lineColumn',
        defaultMessage: 'Line {line}, column {column}',
        description: 'Location of a problem in a file'
    },
    resizeExplorer: {
        id: 'mw.codeMode.resizeExplorer',
        defaultMessage: 'Resize explorer. Use left and right arrow keys.',
        description: 'Accessible label for the handle between the explorer and the editor'
    },
    afterApply: {
        id: 'mw.codeMode.afterApply',
        defaultMessage: 'Your last version',
        description: 'Diff legend for the text as it was right after a code change'
    },
    applied: {
        id: 'mw.codeMode.applied',
        defaultMessage: 'Project updated',
        description: 'Header message after the user asked for the text of a file to be put into the project'
    },
    applyCancelled: {
        id: 'mw.codeMode.applyCancelled',
        defaultMessage: 'Not deleted',
        description: 'Header message after the user cancelled the question about a big deletion'
    },
    applying: {
        id: 'mw.codeMode.applying',
        defaultMessage: 'Updating the project',
        description: 'Header message while the text of a file is being put into the project'
    },
    blockVersion: {
        id: 'mw.codeMode.blockVersion',
        defaultMessage: 'Block version',
        description: 'Diff legend for the text generated from the current blocks'
    },
    changesSinceApply: {
        id: 'mw.codeMode.changesSinceApply',
        defaultMessage: 'Changes since your last version',
        description: 'Title of the read only diff shown when a code change cannot be undone'
    },
    conflicts: {
        id: 'mw.codeMode.conflicts',
        defaultMessage: '{count, plural, one {# script changed in blocks since you started editing} ' +
            'other {# scripts changed in blocks since you started editing}}',
        description: 'Header message when text and blocks were both edited'
    },
    currentBlocks: {
        id: 'mw.codeMode.currentBlocks',
        defaultMessage: 'Current blocks',
        description: 'Diff legend for the text of the scripts as they are now'
    },
    deleteIt: {
        id: 'mw.codeMode.deleteIt',
        defaultMessage: 'Delete it',
        description: 'Button that drops a script the user edited after it was deleted in blocks'
    },
    discard: {
        id: 'mw.codeMode.discard',
        defaultMessage: 'Discard',
        description: 'Button that throws away unfinished text from an earlier session'
    },
    discardChanges: {
        id: 'mw.codeMode.discardChanges',
        defaultMessage: 'Go back to the running version',
        description: 'Context menu item that resets a text tab to the current blocks'
    },
    keepMine: {
        id: 'mw.codeMode.keepMine',
        defaultMessage: 'Keep my version',
        description: 'Button that keeps the text the user typed for a script that also changed in blocks'
    },
    keepMyScript: {
        id: 'mw.codeMode.keepMyScript',
        defaultMessage: 'Keep my script',
        description: 'Button that keeps a script the user edited after it was deleted in blocks'
    },
    lockedReason: {
        id: 'mw.codeMode.lockedReason',
        defaultMessage: 'Uses a block fractch can\'t convert back the same way',
        description: 'Tooltip on the lock icon of a script that cannot be edited as text'
    },
    lockedScripts: {
        id: 'mw.codeMode.lockedScripts',
        defaultMessage: '{count, plural, one {# script can\'t be edited as text} ' +
            'other {# scripts can\'t be edited as text}}',
        description: 'Header message counting locked scripts'
    },
    moreMessages: {
        id: 'mw.codeMode.moreMessages',
        defaultMessage: '+{count} more',
        description: 'Button that lists the other header messages of a text tab'
    },
    redidCodeChange: {
        id: 'mw.codeMode.redidCodeChange',
        defaultMessage: 'Redid code change',
        description: 'Header message after a code apply was redone'
    },
    redo: {
        id: 'mw.codeMode.redo',
        defaultMessage: 'Redo',
        description: 'Button that redoes the code change that was just undone'
    },
    resolve: {
        id: 'mw.codeMode.resolve',
        defaultMessage: 'Resolve',
        description: 'Button that opens the view for choosing between text and block versions'
    },
    resolveTitle: {
        id: 'mw.codeMode.resolveTitle',
        defaultMessage: 'Changed in text and in blocks',
        description: 'Title of the view that lists scripts edited both as text and as blocks'
    },
    restoredDraft: {
        id: 'mw.codeMode.restoredDraft',
        defaultMessage: 'Brought back code you had not finished',
        description: 'Header message when unfinished text from an earlier session was restored'
    },
    runScript: {
        id: 'mw.codeMode.runScript',
        defaultMessage: 'Run this script',
        description: 'Tooltip of the run icon in the gutter of a script'
    },
    showProblems: {
        id: 'mw.codeMode.showProblems',
        defaultMessage: 'Show',
        description: 'Button that opens the Problems panel'
    },
    staleDraft: {
        id: 'mw.codeMode.staleDraft',
        defaultMessage: 'Unfinished code from an earlier session',
        description: 'Header message and title for unfinished text whose blocks changed since'
    },
    undidCodeChange: {
        id: 'mw.codeMode.undidCodeChange',
        defaultMessage: 'Undid code change',
        description: 'Message after a code apply was undone'
    },
    useBlocks: {
        id: 'mw.codeMode.useBlocks',
        defaultMessage: 'Use block version',
        description: 'Button that takes the block version of a script that changed on both sides'
    },
    yourText: {
        id: 'mw.codeMode.yourText',
        defaultMessage: 'Your text',
        description: 'Diff legend for the text the user typed'
    },
    collaborating: {
        id: 'mw.codeMode.collaborating',
        defaultMessage: 'Editing code is unavailable during collaboration',
        description: 'Shown when an extension action is blocked during a collaboration session'
    },
    currentCode: {
        id: 'mw.codeMode.currentCode',
        defaultMessage: 'Current code',
        description: 'Diff legend for the extension code that is loaded now'
    },
    goToDefinition: {
        id: 'mw.codeMode.goToDefinition',
        defaultMessage: 'Go to definition',
        description: 'Text editor action that jumps to where a custom block, broadcast or extension block is defined'
    },
    noDefinition: {
        id: 'mw.codeMode.noDefinition',
        defaultMessage: 'No definition found for {name}',
        description: 'Shown when Go to definition finds nothing for the name under the cursor'
    },
    receiverIn: {
        id: 'mw.codeMode.receiverIn',
        defaultMessage: 'when broadcast {name} in {target}',
        description: 'Entry in the list of broadcast receivers shown by Go to definition'
    },
    newExtensionTab: {
        id: 'mw.codeMode.newExtensionTab',
        defaultMessage: 'New extension',
        description: 'Title of the editor tab that creates an extension'
    },
    removeExtensionsTab: {
        id: 'mw.codeMode.removeExtensionsTab',
        defaultMessage: 'Remove extensions',
        description: 'Title of the editor tab that removes extensions from the project'
    },
    runUnsandboxed: {
        id: 'mw.codeMode.runUnsandboxed',
        defaultMessage: 'Run unsandboxed',
        description: 'Explorer action that asks to run an extension file without the sandbox'
    },
    watch: {
        id: 'mw.codeMode.watch',
        defaultMessage: 'Watch',
        description: 'Panel tab showing pinned variable values and, while paused, the local values of the paused script'
    },
    watchEmpty: {
        id: 'mw.codeMode.watchEmpty',
        defaultMessage: 'Hover a variable or list in a script and pin it to watch its value here',
        description: 'Shown in the Watch tab when nothing is pinned'
    },
    watchPin: {
        id: 'mw.codeMode.watchPin',
        defaultMessage: 'Pin to Watch',
        description: 'Button in a variable value tooltip that adds the variable to the Watch tab'
    },
    watchUnpin: {
        id: 'mw.codeMode.watchUnpin',
        defaultMessage: 'Remove from Watch',
        description: 'Button that removes a pinned value from the Watch tab'
    },
    watchList: {
        id: 'mw.codeMode.watchList',
        defaultMessage: 'list',
        description: 'Marks a list in a variable value tooltip'
    },
    watchMissing: {
        id: 'mw.codeMode.watchMissing',
        defaultMessage: 'Not found',
        description: 'Shown in the Watch tab for a pinned variable that no longer exists'
    },
    watchPinned: {
        id: 'mw.codeMode.watchPinned',
        defaultMessage: 'Pinned',
        description: 'Heading for the pinned values in the Watch tab'
    },
    watchLocals: {
        id: 'mw.codeMode.watchLocals',
        defaultMessage: 'Locals',
        description: 'Heading for the custom block inputs and script-local variables of the paused script'
    },
    watchNoLocals: {
        id: 'mw.codeMode.watchNoLocals',
        defaultMessage: 'This script has no inputs or local variables',
        description: 'Shown under Locals when the paused script has none'
    },
    pausedAt: {
        id: 'mw.codeMode.pausedAt',
        defaultMessage: 'Paused at {location}',
        description: 'Shown in the Watch tab while the project is paused at a block'
    },
    pausedCompiled: {
        id: 'mw.codeMode.pausedCompiled',
        defaultMessage: 'Compiled scripts stop between frames, so this shows the script rather than the exact ' +
            'block. Restart the script to stop on the exact block.',
        description: 'Explains why a paused compiled script highlights its first line'
    },
    pausedCompilerOnly: {
        id: 'mw.codeMode.pausedCompilerOnly',
        defaultMessage: 'This script uses blocks that only run compiled, such as the JSON list blocks, so it ' +
            'keeps compiling and stops between frames instead of on the exact block. Step is unavailable.',
        description: 'Explains why a paused script with compiler-only blocks stops at yield points'
    },
    debugContinue: {
        id: 'mw.codeMode.debugContinue',
        defaultMessage: 'Continue',
        description: 'Button that resumes the paused project'
    },
    debugStep: {
        id: 'mw.codeMode.debugStep',
        defaultMessage: 'Step',
        description: 'Button that runs the paused project one block further'
    },
    breakpointToggle: {
        id: 'mw.codeMode.breakpointToggle',
        defaultMessage: 'Toggle breakpoint',
        description: 'Tooltip for the breakpoint gutter in a script tab'
    },
    breakpointApplyFirst: {
        id: 'mw.codeMode.breakpointApplyFirst',
        defaultMessage: 'Fix the problems in this file before adding breakpoints',
        description: 'Message shown when a breakpoint is refused because the text has not reached the project'
    },
    referenceSearch: {
        id: 'mw.codeMode.referenceSearch',
        defaultMessage: 'Search blocks',
        description: 'Placeholder of the search field in the block reference'
    },
    referenceEmpty: {
        id: 'mw.codeMode.referenceEmpty',
        defaultMessage: 'No blocks match',
        description: 'Shown when the block reference search has no results'
    },
    clearOutput: {
        id: 'mw.codeMode.clearOutput',
        defaultMessage: 'Clear output',
        description: 'Button that clears the Output panel'
    },
    debuggingHelp: {
        id: 'mw.codeMode.debuggingHelp',
        defaultMessage: 'Debugging extensions',
        description: 'Link in the Output panel to the help card about debugger statements and devtools'
    },
    liveReload: {
        id: 'mw.codeMode.liveReload',
        defaultMessage: 'fractch live reload',
        description: 'Title of the Problems group for fractch live reload errors that belong to no file'
    },
    liveReloadProblem: {
        id: 'mw.codeMode.liveReloadProblem',
        defaultMessage: 'Live reload: {message}',
        description: 'Problems entry for an error from fractch live reload'
    },
    scriptRuntimeError: {
        id: 'mw.codeMode.scriptRuntimeError',
        defaultMessage: 'Runtime error: {message}',
        description: 'Problems entry for an error thrown while a script ran'
    },
    calledFrom: {
        id: 'mw.codeMode.calledFrom',
        defaultMessage: '{message} (called from {file}:{line})',
        description: 'Problems entry for an extension error, naming the script line that called the block'
    },
    extensionThrew: {
        id: 'mw.codeMode.extensionThrew',
        defaultMessage: '{label} threw: {message} ({file}:{line})',
        description: 'Problems entry in a script file for an extension block that threw, naming the extension line'
    },
    running: {
        id: 'mw.codeMode.running',
        defaultMessage: 'Running',
        description: 'Tooltip of the gutter marker on a script that is running'
    },
    findReferences: {
        id: 'mw.codeMode.findReferences',
        defaultMessage: 'Find references',
        description: 'Text editor action that lists every use of the name under the cursor'
    },
    renameSymbol: {
        id: 'mw.codeMode.renameSymbol',
        defaultMessage: 'Rename',
        description: 'Text editor action that renames the variable, list, broadcast or custom block under the cursor'
    },
    noReferences: {
        id: 'mw.codeMode.noReferences',
        defaultMessage: 'No references found for {name}',
        description: 'Shown when Find references finds nothing for the name under the cursor'
    },
    referenceCount: {
        id: 'mw.codeMode.referenceCount',
        defaultMessage: '{count, plural, one {# reference} other {# references}} to {name}',
        description: 'Shown after Find references, with the number of uses found'
    },
    referenceIn: {
        id: 'mw.codeMode.referenceIn',
        defaultMessage: '{name} in {location}',
        description: 'Entry in the list shown by Find references; location is a file and line'
    },
    moreReferences: {
        id: 'mw.codeMode.moreReferences',
        defaultMessage: '{count} more',
        description: 'Last entry of a long Find references list'
    },
    renameTitle: {
        id: 'mw.codeMode.renameTitle',
        defaultMessage: 'Rename {name}',
        description: 'Title of the dialog that asks for a new name'
    },
    renameMessage: {
        id: 'mw.codeMode.renameMessage',
        defaultMessage: 'New name',
        description: 'Label of the input in the rename dialog'
    },
    renameDirty: {
        id: 'mw.codeMode.renameDirty',
        defaultMessage: 'Fix the problems in your code before renaming',
        description: 'Message shown when a rename is refused because some text has not reached the project'
    },
    renameTaken: {
        id: 'mw.codeMode.renameTaken',
        defaultMessage: 'The name {name} is already used',
        description: 'Shown when a rename is refused because the new name is taken'
    },
    renameInvalid: {
        id: 'mw.codeMode.renameInvalid',
        defaultMessage: 'Custom block names use letters, digits and underscores, and cannot start with a digit',
        description: 'Shown when a custom block rename uses a name that is not a valid identifier'
    },
    renamed: {
        id: 'mw.codeMode.renamed',
        defaultMessage: 'Renamed {from} to {to}',
        description: 'Shown after a successful rename'
    },
    otherGroup: {
        id: 'mw.codeMode.otherGroup',
        defaultMessage: 'This editor is open in the other editor group.',
        description: 'Shown on a costume or sound tab when the other split group already shows an editor of that kind'
    },
    splitRight: {
        id: 'mw.codeMode.splitRight',
        defaultMessage: 'Split right',
        description: 'Editor tab menu item that opens the tab in a new editor group beside this one'
    },
    splitDown: {
        id: 'mw.codeMode.splitDown',
        defaultMessage: 'Split down',
        description: 'Editor tab menu item that opens the tab in a new editor group below this one'
    },
    moveToNextGroup: {
        id: 'mw.codeMode.moveToNextGroup',
        defaultMessage: 'Move to next group',
        description: 'Editor tab menu item that moves the tab to the next editor group'
    },
    openToSide: {
        id: 'mw.codeMode.openToSide',
        defaultMessage: 'Open to the side',
        description: 'Explorer menu item that opens a file in a new editor group beside the current one'
    },
    arrange: {
        id: 'mw.codeMode.arrange',
        defaultMessage: 'Arrange tabs',
        description: 'Button that opens the menu for tiling the open tabs in Code mode'
    },
    arrangeColumns: {
        id: 'mw.codeMode.arrangeColumns',
        defaultMessage: 'Side by side',
        description: 'Arrange menu item that shows the open tabs in columns'
    },
    arrangeRows: {
        id: 'mw.codeMode.arrangeRows',
        defaultMessage: 'Stacked',
        description: 'Arrange menu item that shows the open tabs in rows'
    },
    arrangeGrid: {
        id: 'mw.codeMode.arrangeGrid',
        defaultMessage: 'Grid',
        description: 'Arrange menu item that shows the open tabs in a grid'
    },
    arrangeSingle: {
        id: 'mw.codeMode.arrangeSingle',
        defaultMessage: 'Files in one group',
        description: 'Arrange menu item that puts every open file back into a single editor group'
    },
    resizeGroups: {
        id: 'mw.codeMode.resizeGroups',
        defaultMessage: 'Resize editor groups',
        description: 'Accessible label of the divider between two editor groups'
    },
    assets: {
        id: 'mw.codeMode.assets',
        defaultMessage: 'Assets',
        description: 'Explorer folder that holds the project assets, files the assets blocks can read and write'
    },
    noAssets: {
        id: 'mw.codeMode.noAssets',
        defaultMessage: 'No assets yet',
        description: 'Muted row shown in the empty Assets folder of the Code mode explorer'
    },
    newTextFile: {
        id: 'mw.codeMode.newTextFile',
        defaultMessage: 'New text file',
        description: 'Context menu item that creates an empty text asset'
    },
    newFolder: {
        id: 'mw.codeMode.newFolder',
        defaultMessage: 'New folder',
        description: 'Context menu item that creates a folder in the project assets'
    },
    uploadAsset: {
        id: 'mw.codeMode.uploadAsset',
        defaultMessage: 'Upload',
        description: 'Context menu item that adds files from the computer to the project assets'
    },
    download: {
        id: 'mw.codeMode.download',
        defaultMessage: 'Download',
        description: 'Button and menu item that saves a project asset to the computer'
    },
    binaryAsset: {
        id: 'mw.codeMode.binaryAsset',
        defaultMessage: 'This file has no preview',
        description: 'Shown in the tab of a project asset that is neither text, an image nor audio'
    },
    assetInfo: {
        id: 'mw.codeMode.assetInfo',
        defaultMessage: '{format} file, {size}',
        description: 'Format and size of a project asset, such as "png file, 4.2 KB"'
    },
    newTextFileMessage: {
        id: 'mw.codeMode.newTextFileMessage',
        defaultMessage: 'Name the file. Use slashes for folders, such as data/level1.txt',
        description: 'Prompt message when creating a text asset'
    },
    newFolderMessage: {
        id: 'mw.codeMode.newFolderMessage',
        defaultMessage: 'Name the folder',
        description: 'Prompt message when creating an asset folder'
    },
    deleteAssetTitle: {
        id: 'mw.codeMode.deleteAssetTitle',
        defaultMessage: 'Delete {name}?',
        description: 'Title of the confirmation before deleting a project asset or asset folder'
    },
    deleteAssetMessage: {
        id: 'mw.codeMode.deleteAssetMessage',
        defaultMessage: 'The file is removed from the project. Blocks that read it get nothing.',
        description: 'Confirmation message before deleting a project asset'
    },
    deleteFolderMessage: {
        id: 'mw.codeMode.deleteFolderMessage',
        defaultMessage: '{count, plural, one {# file is} other {# files are}} removed from the project.',
        description: 'Confirmation message before deleting an asset folder'
    },
    currentFile: {
        id: 'mw.codeMode.currentFile',
        defaultMessage: 'Current file',
        description: 'Diff legend for the text of a project asset as it is now'
    },
    assetChanged: {
        id: 'mw.codeMode.assetChanged',
        defaultMessage: 'The project changed this file since you started editing. Apply replaces it with your text.',
        description: 'Message in an asset text tab when blocks changed the asset while the tab had unapplied text'
    },
    newCodeFile: {
        id: 'mw.codeMode.newCodeFile',
        defaultMessage: 'New file',
        description: 'Explorer menu item that adds another fractch file to a sprite'
    },
    newCodeFileMessage: {
        id: 'mw.codeMode.newCodeFileMessage',
        defaultMessage: 'Name the new file. Use a slash to put it in a folder, for example enemies/boss.',
        description: 'Label of the input in the dialog that adds a fractch file to a sprite'
    },
    codeFileEmpty: {
        id: 'mw.codeMode.codeFileEmpty',
        defaultMessage: 'Enter a name for the file.',
        description: 'Error shown when a new or renamed fractch file has no name'
    },
    codeFileInvalid: {
        id: 'mw.codeMode.codeFileInvalid',
        defaultMessage: 'File names cannot start with a dot or contain control characters or any of < > : " | ? *.',
        description: 'Error shown when a new or renamed fractch file name is not allowed'
    },
    codeFileReserved: {
        id: 'mw.codeMode.codeFileReserved',
        // eslint-disable-next-line max-len
        defaultMessage: 'The names main and index, and names Windows reserves such as con, nul, com1 and lpt1, cannot be used.',
        description: 'Error shown when a new or renamed fractch file uses a reserved name'
    },
    codeFileTaken: {
        id: 'mw.codeMode.codeFileTaken',
        defaultMessage: 'This sprite already has a file called {name}.',
        description: 'Error shown when a new or renamed fractch file name is already used in the sprite'
    },
    codeFileRenameFailed: {
        id: 'mw.codeMode.codeFileRenameFailed',
        defaultMessage: 'Could not rename {name}',
        description: 'Title of the dialog shown when a fractch file cannot be renamed'
    },
    deleteCodeFileTitle: {
        id: 'mw.codeMode.deleteCodeFileTitle',
        defaultMessage: 'Delete {name}?',
        description: 'Title of the dialog that confirms deleting a fractch file'
    },
    deleteCodeFileMessage: {
        id: 'mw.codeMode.deleteCodeFileMessage',
        defaultMessage: 'The scripts in this file are deleted with it.',
        description: 'Message of the dialog that confirms deleting a fractch file that has scripts'
    },
    codeFileReadOnly: {
        id: 'mw.codeMode.codeFileReadOnly',
        defaultMessage: 'Files can be changed once the sprite text has loaded and has no conflicts or stale draft.',
        description: 'Message shown when a fractch file cannot be added, renamed or deleted right now'
    },
    codeFileFolderCase: {
        id: 'mw.codeMode.codeFileFolderCase',
        defaultMessage: 'Use the same capitalisation as the existing folder {folder}.',
        description: 'Error shown when a fractch file name uses a folder in a different case from an existing one'
    },
    codeFileLocked: {
        id: 'mw.codeMode.codeFileLocked',
        // eslint-disable-next-line max-len
        defaultMessage: 'This file has scripts that cannot be shown as text, so it cannot be deleted here. Delete those scripts in Blocks mode first.',
        description: 'Message shown when a fractch file cannot be deleted because it holds locked scripts'
    },
    codeFileDeleted: {
        id: 'mw.codeMode.codeFileDeleted',
        defaultMessage: 'Deleted {name}',
        description: 'Message shown after a fractch file is deleted from the sprite text'
    },
    chooseSprite: {
        id: 'mw.codeMode.chooseSprite',
        defaultMessage: 'Choose a sprite to edit',
        description: 'Tooltip of the button that shows the sprite being edited in Code mode and opens a list of sprites'
    },
    heldChanges: {
        id: 'mw.codeMode.heldChanges',
        defaultMessage: 'Not live yet: {changes}',
        description: 'Header message for an edit that waits for confirmation. {changes} lists what it deletes.'
    },
    confirmHeld: {
        id: 'mw.codeMode.confirmHeld',
        defaultMessage: 'Go ahead',
        description: 'Button that lets an edit with a big deletion reach the project'
    },
    useDraft: {
        id: 'mw.codeMode.useDraft',
        defaultMessage: 'Use it',
        description: 'Button that puts restored unfinished text into the project'
    },
    undoDeleteFile: {
        id: 'mw.codeMode.undoDeleteFile',
        defaultMessage: 'Undo',
        description: 'Button that brings back a fractch file that was just deleted'
    },
    otherFilesDirty: {
        id: 'mw.codeMode.otherFilesDirty',
        defaultMessage: 'Another file of this sprite has a problem, so changes here are not live yet',
        description: 'Message in a fractch file tab when another file of the sprite has an error'
    },
    spriteUnapplied: {
        id: 'mw.codeMode.spriteUnapplied',
        defaultMessage: 'This sprite has code that is not live yet',
        description: 'Tooltip of the dot on a sprite in the Code mode explorer when its text is not live yet'
    }
});
