import {defineMessages} from 'react-intl';

export default defineMessages({
    collaboration: {
        id: 'mw.fractchLive.collaboration',
        defaultMessage: 'paused during collaboration',
        description: 'Problems entry shown when fractch live reload skips a change during a collaboration session'
    },
    conflicts: {
        id: 'mw.fractchLive.conflicts',
        defaultMessage: '{count, plural, one {# script} other {# scripts}} changed in both the file and the editor. ' +
            'Pick a version for each, then apply.',
        description: 'Problems entry shown when a fractch file change conflicts with edits made in the editor'
    },
    dirty: {
        id: 'mw.fractchLive.dirty',
        defaultMessage: 'skipped because this file has edits in Code mode that are not live yet',
        description: 'Problems entry shown when fractch live reload cannot merge into a file with unapplied edits'
    },
    missingTarget: {
        id: 'mw.fractchLive.missingTarget',
        defaultMessage: '{name} is not in this project',
        description: 'Problems entry shown when a fractch file names a sprite the editor does not have'
    },
    lineError: {
        id: 'mw.fractchLive.lineError',
        defaultMessage: '{message} (line {line})',
        description: 'Problems entry for a fractch error at a line'
    },
    reloadTitle: {
        id: 'mw.fractchLive.reloadTitle',
        defaultMessage: 'Reload the project from fractch?',
        description: 'Title of the dialog asking whether fractch live reload may reload the whole project'
    },
    reloadMessage: {
        id: 'mw.fractchLive.reloadMessage',
        defaultMessage: '{reason} Reloading replaces the project with the files on disk. ' +
            'A restore point is made first.',
        description: 'Message of the dialog asking whether fractch live reload may reload the whole project'
    },
    reloadButton: {
        id: 'mw.fractchLive.reloadButton',
        defaultMessage: 'Reload',
        description: 'Button that reloads the project from fractch'
    },
    reasonProject: {
        id: 'mw.fractchLive.reasonProject',
        defaultMessage: 'Extensions, monitors or project settings changed.',
        description: 'Reason fractch live reload needs a full reload'
    },
    reasonTargets: {
        id: 'mw.fractchLive.reasonTargets',
        defaultMessage: 'Sprites were added, removed or renamed.',
        description: 'Reason fractch live reload needs a full reload'
    },
    reasonTarget: {
        id: 'mw.fractchLive.reasonTarget',
        defaultMessage: 'The costumes, sounds or properties of {name} changed.',
        description: 'Reason fractch live reload needs a full reload'
    },
    notLoopback: {
        id: 'mw.fractchLive.notLoopback',
        defaultMessage: '{url} is not on this computer, so live reload ignored it',
        description: 'Problems entry shown when fractch live reload refuses an address outside this computer'
    },
    restorePoint: {
        id: 'mw.fractchLive.restorePoint',
        defaultMessage: 'Before fractch live reload',
        description: 'Name of the restore point made before fractch live reload changes the project'
    }
});
