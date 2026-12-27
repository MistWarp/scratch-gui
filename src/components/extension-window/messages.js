/* eslint-disable max-len */
import {defineMessages} from 'react-intl';

export default defineMessages({
    updateShort: {
        id: 'mw.extensionWindow.updateShort',
        defaultMessage: 'Update',
        description: 'Marks an extension in the list that has a newer version'
    },
    goodToKnow: {
        id: 'mw.extensionWindow.goodToKnow',
        defaultMessage: 'Good to know',
        description: 'Heading over what an extension needs, such as Bluetooth'
    },
    searchCount: {
        id: 'mw.extensionWindow.searchCount',
        defaultMessage: 'Search {count} extensions',
        description: 'Placeholder for the extension search field once the lists have loaded'
    },
    showFewer: {
        id: 'mw.extensionWindow.showFewer',
        defaultMessage: 'Show fewer',
        description: 'Button that shortens a long list of extensions again'
    },
    by: {
        id: 'mw.extensionWindow.byAuthors',
        defaultMessage: 'by {names}',
        description: 'Who made an extension. The names can be links'
    },
    voteFor: {
        id: 'mw.extensionWindow.voteFor',
        defaultMessage: 'Vote for {name}',
        description: 'Button that votes for an extension, or takes the vote back'
    },
    votes: {
        id: 'mw.extensionWindow.voteCount',
        defaultMessage: '{count, plural, one {# vote} other {# votes}}',
        description: 'How many people voted for an extension'
    },
    back: {
        id: 'mw.extensionWindow.back',
        defaultMessage: 'All extensions',
        description: 'Button that goes back from one extension to all of them'
    },
    usedHere: {
        id: 'mw.extensionWindow.usedHere',
        defaultMessage: 'In use',
        description: 'Marks the version of an extension that this project uses'
    },
    look: {
        id: 'mw.extensionWindow.look',
        defaultMessage: 'Look around',
        description: 'Hint next to the arrow keys at the bottom of the extension window'
    },
    title: {
        id: 'mw.extensionWindow.title',
        defaultMessage: 'Extensions',
        description: 'Title of the window for adding extensions to a project'
    },
    inProject: {
        id: 'mw.extensionWindow.inProject',
        defaultMessage: 'In this project',
        description: 'Heading over the extensions the project already uses'
    },
    search: {
        id: 'gui.extensionLibrary.search',
        defaultMessage: 'Search extensions',
        description: 'Placeholder for the extension search field'
    },
    loadOwn: {
        id: 'mw.extensionWindow.loadOwn',
        defaultMessage: 'Load from link or file',
        description: 'Button in the extension window that opens the dialog for loading an extension from a URL, file or text'
    },
    publish: {
        id: 'mw.extensionWindow.publish',
        defaultMessage: 'Publish an extension',
        description: 'Link in the extension window that opens the page for publishing an extension'
    },
    scratch: {
        id: 'mw.extensionWindow.scratch',
        defaultMessage: 'Scratch',
        description: 'Filter and heading for extensions that come from Scratch'
    },
    mistwarp: {
        id: 'mw.extensionWindow.mistwarp',
        defaultMessage: 'MistWarp',
        description: 'Filter and heading for extensions built into MistWarp'
    },
    community: {
        id: 'mw.extensionWindow.community',
        defaultMessage: 'Community',
        description: 'Filter and heading for extensions people published on MistWarp'
    },
    turbowarp: {
        id: 'mw.extensionWindow.turbowarp',
        defaultMessage: 'TurboWarp',
        description: 'Filter and heading for extensions from the TurboWarp gallery'
    },
    seeAll: {
        id: 'mw.extensionWindow.seeAll',
        defaultMessage: 'See all {count}',
        description: 'Button beside the name of a list of extensions that shows all of them'
    },
    loading: {
        id: 'mw.extensionWindow.loading',
        defaultMessage: 'Loading more extensions…',
        description: 'Shown while the community and TurboWarp extensions load'
    },
    loadFailed: {
        id: 'mw.extensionWindow.loadFailed',
        defaultMessage: 'Some extensions didn\'t load. Check your connection and try again.',
        description: 'Shown when the lists of community and TurboWarp extensions could not be fetched'
    },
    retry: {
        id: 'mw.extensionWindow.retry',
        defaultMessage: 'Try again',
        description: 'Button that fetches the lists of extensions again'
    },
    noMatches: {
        id: 'mw.extensionWindow.noMatches',
        defaultMessage: 'No extensions match "{query}".',
        description: 'Shown when a search finds no extensions'
    },
    addNamed: {
        id: 'mw.extensionWindow.addNamed',
        defaultMessage: 'Add {name}',
        description: 'Accessible name of the plus button on an extension card'
    },
    results: {
        id: 'mw.extensionWindow.results',
        defaultMessage: 'Results',
        description: 'Heading over the extensions that match a search'
    },
    showGrid: {
        id: 'mw.extensionWindow.showGrid',
        defaultMessage: 'Show as a grid',
        description: 'Button that switches the list of extensions to large pictures'
    },
    showList: {
        id: 'mw.extensionWindow.showList',
        defaultMessage: 'Show as a list',
        description: 'Button that switches the grid of extensions to a list'
    },
    open: {
        id: 'mw.extensionWindow.open',
        defaultMessage: 'Open',
        description: 'Hint next to the Enter key while extensions are shown as a grid'
    },
    add: {
        id: 'mw.extensionWindow.add',
        defaultMessage: 'Add to project',
        description: 'Button that adds an extension to the project'
    },
    adding: {
        id: 'mw.extensionWindow.adding',
        defaultMessage: 'Adding…',
        description: 'Button text while an extension is being added'
    },
    added: {
        id: 'mw.extensionWindow.added',
        defaultMessage: '{name} is in this project',
        description: 'Label of the check mark on the card of an extension the project already uses'
    },
    taken: {
        id: 'mw.extensionWindow.taken',
        defaultMessage: 'This project already has another extension with the ID {id}. Remove it first to add this one.',
        description: 'Explains why an extension cannot be added to the project'
    },
    showBlocks: {
        id: 'mw.extensionWindow.showBlocks',
        defaultMessage: 'Show blocks',
        description: 'Button that closes the window and shows the blocks of an extension'
    },
    viewCode: {
        id: 'mw.extensionWindow.viewCode',
        defaultMessage: 'View the code of {name}',
        description: 'Label of the button that opens the source code of an extension'
    },
    remove: {
        id: 'mw.extensionWindow.remove',
        defaultMessage: 'Remove {name}',
        description: 'Label of the button that removes an extension from the project'
    },
    update: {
        id: 'mw.extensionWindow.update',
        defaultMessage: 'Update to {version}',
        description: 'Button that moves the project to a newer version of an extension'
    },
    updating: {
        id: 'mw.extensionWindow.updating',
        defaultMessage: 'Updating…',
        description: 'Button text while an extension is being updated'
    },
    updateImpact: {
        id: 'mw.extensionWindow.updateImpact',
        defaultMessage: 'Version {version} changes or drops {count, plural, one {# block} other {# blocks}} this project uses: {names}.',
        description: 'Warning before an update that would break blocks in the project'
    },
    updateAnyway: {
        id: 'mw.extensionWindow.updateAnyway',
        defaultMessage: 'Update anyway',
        description: 'Button that updates an extension although some blocks will break'
    },
    keepVersion: {
        id: 'mw.extensionWindow.keepVersion',
        defaultMessage: 'Keep this version',
        description: 'Button that cancels an update that would break blocks'
    },
    addFailed: {
        id: 'mw.extensionWindow.addFailed',
        defaultMessage: '{name} couldn\'t be added: {reason}',
        description: 'Shown when an extension could not be added to the project'
    },
    updateFailed: {
        id: 'mw.extensionWindow.updateFailed',
        defaultMessage: '{name} couldn\'t be updated: {reason}',
        description: 'Shown when an extension could not be updated'
    },
    voteFailed: {
        id: 'mw.extensionWindow.voteFailed',
        defaultMessage: 'Your vote wasn\'t saved: {reason}',
        description: 'Shown when a vote for an extension could not be saved'
    },
    dismiss: {
        id: 'mw.extensionWindow.dismiss',
        defaultMessage: 'Dismiss',
        description: 'Button that hides an error message'
    },
    builtIn: {
        id: 'mw.extensionWindow.builtIn',
        defaultMessage: 'Built in',
        description: 'Says that an extension of the project comes with the editor'
    },
    savedInProject: {
        id: 'mw.extensionWindow.savedInProject',
        defaultMessage: 'Saved inside the project',
        description: 'Says that the code of an extension is part of the project file'
    },
    communityVersion: {
        id: 'mw.extensionWindow.communityVersion',
        defaultMessage: 'Community, version {version}',
        description: 'Says which published version of a community extension the project uses'
    },
    notLoaded: {
        id: 'mw.extensionWindow.notLoaded',
        defaultMessage: 'Not loaded: {reason}',
        description: 'Shown for an extension of the project that failed to load'
    },
    notAllowed: {
        id: 'mw.extensionWindow.notAllowed',
        defaultMessage: 'Not loaded because you didn\'t allow it',
        description: 'Shown for an extension of the project that the user refused to load'
    },
    projects: {
        id: 'mw.extensionWindow.projects',
        defaultMessage: '{count, plural, one {Used by # project} other {Used by # projects}}',
        description: 'How many shared projects use an extension'
    },
    documentation: {
        id: 'tw.documentation',
        defaultMessage: 'Documentation',
        description: 'Link to the documentation of an extension'
    },
    sample: {
        id: 'tw.sample',
        defaultMessage: 'Sample project',
        description: 'Link to a project that shows how an extension works'
    },
    extensionPage: {
        id: 'mw.extensionWindow.extensionPage',
        defaultMessage: 'Open its page',
        description: 'Link from the details of an extension to its page on the MistWarp site'
    },
    collaboration: {
        id: 'mw.extensionWindow.collaboration',
        defaultMessage: 'Made with {name}',
        description: 'Names the company an extension was made with'
    },
    needsBluetooth: {
        id: 'mw.extensionWindow.needsBluetooth',
        defaultMessage: 'Needs Bluetooth',
        description: 'Says that an extension works only with Bluetooth'
    },
    needsInternet: {
        id: 'mw.extensionWindow.needsInternet',
        defaultMessage: 'Needs an internet connection',
        description: 'Says that an extension works only while online'
    },
    canUse: {
        id: 'mw.extensionWindow.canUse',
        defaultMessage: 'What it can use',
        description: 'Heading above the list of things an extension has access to'
    },
    versions: {
        id: 'mw.extensionWindow.versions',
        defaultMessage: 'Versions',
        description: 'Heading above the list of published versions of an extension'
    },
    network: {
        id: 'mw.extensionWindow.network',
        defaultMessage: 'Connects to other websites',
        description: 'Something an extension has access to'
    },
    runsCode: {
        id: 'mw.extensionWindow.runsCode',
        defaultMessage: 'Runs code it creates while the project plays',
        description: 'Something an extension has access to'
    },
    browserStorage: {
        id: 'mw.extensionWindow.browserStorage',
        defaultMessage: 'Saves data in your browser',
        description: 'Something an extension has access to'
    },
    page: {
        id: 'mw.extensionWindow.page',
        defaultMessage: 'Changes the page around the project',
        description: 'Something an extension has access to'
    },
    clipboard: {
        id: 'mw.extensionWindow.clipboard',
        defaultMessage: 'Uses the clipboard',
        description: 'Something an extension has access to'
    },
    location: {
        id: 'mw.extensionWindow.location',
        defaultMessage: 'Asks where you are',
        description: 'Something an extension has access to'
    },
    camera: {
        id: 'mw.extensionWindow.camera',
        defaultMessage: 'Asks for the camera or microphone',
        description: 'Something an extension has access to'
    },
    screen: {
        id: 'mw.extensionWindow.screen',
        defaultMessage: 'Asks to record the screen',
        description: 'Something an extension has access to'
    },
    devices: {
        id: 'mw.extensionWindow.devices',
        defaultMessage: 'Connects to devices',
        description: 'Something an extension has access to'
    },
    editorInternals: {
        id: 'mw.extensionWindow.editorInternals',
        defaultMessage: 'Works directly with the editor and project',
        description: 'Something an extension has access to'
    },
    messaging: {
        id: 'mw.extensionWindow.messaging',
        defaultMessage: 'Sends messages to other windows',
        description: 'Something an extension has access to'
    },
    hiddenAccess: {
        id: 'mw.extensionWindow.hiddenAccess',
        defaultMessage: 'Looks up browser features by name while it runs',
        description: 'Something an extension has access to'
    }
});
