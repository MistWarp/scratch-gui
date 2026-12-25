import {defineMessages} from 'react-intl';

export const wordMessages = defineMessages({
    greenFlag: {
        id: 'gui.editorSearch.greenFlag',
        defaultMessage: 'flag',
        description: 'Word for the green flag icon when a block is written as text, as in "when flag clicked"'
    },
    clockwise: {
        id: 'gui.editorSearch.clockwise',
        defaultMessage: 'clockwise',
        description: 'Word for the clockwise arrow icon when searching for the turn block'
    },
    anticlockwise: {
        id: 'gui.editorSearch.anticlockwise',
        defaultMessage: 'anticlockwise',
        description: 'Word for the anticlockwise arrow icon when searching for the turn block'
    },
    stage: {
        id: 'gui.editorSearch.stage',
        defaultMessage: 'Stage',
        description: 'Name of the stage in search results'
    }
});

export const findMessages = defineMessages({
    find: {
        id: 'gui.findBar.find',
        defaultMessage: 'Find in project',
        description: 'Placeholder of the find box in the editor tab row'
    },
    findCostumes: {
        id: 'gui.findBar.findCostumes',
        defaultMessage: 'Find costumes',
        description: 'Placeholder of the find box while the costumes tab is open'
    },
    findBackdrops: {
        id: 'gui.findBar.findBackdrops',
        defaultMessage: 'Find backdrops',
        description: 'Placeholder of the find box while the backdrops tab of the stage is open'
    },
    findSounds: {
        id: 'gui.findBar.findSounds',
        defaultMessage: 'Find sounds',
        description: 'Placeholder of the find box while the sounds tab is open'
    },
    clear: {
        id: 'gui.findBar.clear',
        defaultMessage: 'Clear search',
        description: 'Button that empties the find box'
    },
    results: {
        id: 'gui.findBar.results',
        defaultMessage: 'Search results',
        description: 'Accessible name of the list of search results'
    },
    matchCase: {
        id: 'gui.findBar.matchCase',
        defaultMessage: 'Match case',
        description: 'Toggle that makes the find box tell capital and small letters apart'
    },
    regex: {
        id: 'gui.findBar.regex',
        defaultMessage: 'Regular expression',
        description: 'Toggle that makes the find box read the text as a regular expression'
    },
    invalidRegex: {
        id: 'gui.findBar.invalidRegex',
        defaultMessage: 'This regular expression is not complete.',
        description: 'Shown in the find results when the typed regular expression cannot be read'
    },
    noResults: {
        id: 'gui.findBar.noResults',
        defaultMessage: 'Nothing in this project matches "{query}".',
        description: 'Shown when a search of the project finds nothing'
    },
    searchingSprites: {
        id: 'gui.findBar.searchingSprites',
        defaultMessage: 'Searching other sprites',
        description: 'Shown while the find box is still reading the scripts of other sprites'
    },
    emptySprite: {
        id: 'gui.findBar.emptySprite',
        defaultMessage: '{name} has no scripts yet. Type to search the other sprites.',
        description: 'Shown when the find box opens on a sprite without scripts'
    },
    inTarget: {
        id: 'gui.findBar.inTarget',
        defaultMessage: 'In {name}',
        description: 'Heading above results in the sprite being edited'
    },
    inOtherSprites: {
        id: 'gui.findBar.inOtherSprites',
        defaultMessage: 'In other sprites',
        description: 'Heading above results that are in other sprites'
    },
    scripts: {
        id: 'gui.findBar.scripts',
        defaultMessage: 'Scripts',
        description: 'Heading above the scripts of the sprite being edited'
    },
    procedures: {
        id: 'gui.findBar.procedures',
        defaultMessage: 'Custom blocks',
        description: 'Heading above the custom blocks of the sprite being edited'
    },
    broadcasts: {
        id: 'gui.findBar.broadcasts',
        defaultMessage: 'Messages',
        description: 'Heading above the broadcast messages used by the sprite being edited'
    },
    variables: {
        id: 'gui.findBar.variables',
        defaultMessage: 'Variables',
        description: 'Heading above the variables the sprite being edited can use'
    },
    lists: {
        id: 'gui.findBar.lists',
        defaultMessage: 'Lists',
        description: 'Heading above the lists the sprite being edited can use'
    },
    places: {
        id: 'gui.findBar.places',
        defaultMessage: '{count, plural, =0 {not used} one {# place} other {# places}}',
        description: 'How many places in the scripts a search result was found in'
    },
    placeOf: {
        id: 'gui.findBar.placeOf',
        defaultMessage: '{current, number} of {total, number}',
        description: 'Which place of a search result is shown, such as "2 of 5"'
    },
    previousPlace: {
        id: 'gui.findBar.previousPlace',
        defaultMessage: 'Previous place',
        description: 'Button that goes to the previous place a search result was found in'
    },
    nextPlace: {
        id: 'gui.findBar.nextPlace',
        defaultMessage: 'Next place',
        description: 'Button that goes to the next place a search result was found in'
    },
    onlyThisSprite: {
        id: 'gui.findBar.onlyThisSprite',
        defaultMessage: 'this sprite only',
        description: 'Note beside a variable or list that only the sprite being edited can use'
    }
});

export const paletteMessages = defineMessages({
    title: {
        id: 'gui.searchPalette.title',
        defaultMessage: 'Search the editor',
        description: 'Accessible name of the search window opened with Ctrl+K'
    },
    placeholder: {
        id: 'gui.searchPalette.placeholder',
        defaultMessage: 'Search blocks, sprites and commands',
        description: 'Placeholder of the search window opened with Ctrl+K'
    },
    noResults: {
        id: 'gui.searchPalette.noResults',
        defaultMessage: 'Nothing matches "{query}". Try a block name, a sprite or a command such as "save".',
        description: 'Shown when the search window finds nothing'
    },
    noResultsInFilter: {
        id: 'gui.searchPalette.noResultsInFilter',
        defaultMessage: 'Nothing here matches "{query}".',
        description: 'Shown when one kind of result is chosen in the search window and nothing matches'
    },
    typeToSearch: {
        id: 'gui.searchPalette.typeToSearch',
        defaultMessage: 'Type to search.',
        description: 'Shown in the search window before anything is typed'
    },
    showAll: {
        id: 'gui.searchPalette.showAll',
        defaultMessage: 'Show all {count, number}',
        description: 'Button that shows every result of one kind in the search window'
    },
    navigateHint: {
        id: 'gui.searchPalette.navigateHint',
        defaultMessage: 'move',
        description: 'Keyboard hint after the up and down arrow keys in the search window'
    },
    openHint: {
        id: 'gui.searchPalette.openHint',
        defaultMessage: 'open',
        description: 'Keyboard hint after the Enter key in the search window'
    },
    addHint: {
        id: 'gui.searchPalette.addHint',
        defaultMessage: 'add block',
        description: 'Keyboard hint after the Enter key while a block is highlighted in the search window'
    },
    completeHint: {
        id: 'gui.searchPalette.completeHint',
        defaultMessage: 'complete',
        description: 'Keyboard hint after the Tab key, which finishes the typed block name'
    },
    closeHint: {
        id: 'gui.searchPalette.closeHint',
        defaultMessage: 'close',
        description: 'Keyboard hint after the Escape key in the search window'
    },
    pickBlock: {
        id: 'gui.blockPicker.placeholder',
        defaultMessage: 'Type a block, such as say hello',
        description: 'Placeholder of the box that adds a block by typing its name'
    },
    pickBlockTitle: {
        id: 'gui.blockPicker.title',
        defaultMessage: 'Add a block',
        description: 'Accessible name of the box that adds a block by typing its name'
    },
    noBlocks: {
        id: 'gui.blockPicker.noBlocks',
        defaultMessage: 'No block matches "{query}".',
        description: 'Shown when no block matches the typed text'
    }
});

export const filterMessages = defineMessages({
    all: {
        id: 'gui.searchPalette.filterAll',
        defaultMessage: 'All',
        description: 'Filter in the search window that shows every kind of result'
    },
    blocks: {
        id: 'gui.searchPalette.filterBlocks',
        defaultMessage: 'Add a block',
        description: 'Filter and heading in the search window for blocks that can be added to the script'
    },
    project: {
        id: 'gui.searchPalette.filterProject',
        defaultMessage: 'In project',
        description: 'Filter and heading in the search window for scripts, blocks and variables in the project'
    },
    sprites: {
        id: 'gui.searchPalette.filterSprites',
        defaultMessage: 'Sprites',
        description: 'Filter and heading in the search window for sprites'
    },
    costumes: {
        id: 'gui.searchPalette.filterCostumes',
        defaultMessage: 'Costumes',
        description: 'Filter and heading in the search window for costumes and backdrops'
    },
    sounds: {
        id: 'gui.searchPalette.filterSounds',
        defaultMessage: 'Sounds',
        description: 'Filter and heading in the search window for sounds'
    },
    commands: {
        id: 'gui.searchPalette.filterCommands',
        defaultMessage: 'Commands',
        description: 'Filter and heading in the search window for editor commands such as Save'
    },
    help: {
        id: 'gui.searchPalette.filterHelp',
        defaultMessage: 'Help',
        description: 'Filter and heading in the search window for help pages'
    },
    recent: {
        id: 'gui.searchPalette.recent',
        defaultMessage: 'Recent',
        description: 'Heading in the search window above recently chosen results'
    },
    suggested: {
        id: 'gui.searchPalette.suggested',
        defaultMessage: 'Suggested',
        description: 'Heading in the search window above commands worth trying'
    }
});
