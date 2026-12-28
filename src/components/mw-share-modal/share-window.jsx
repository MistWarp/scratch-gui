import {guardSavedCallback} from '../../lib/mw/save-guard.js';
import React from 'react';
import PropTypes from 'prop-types';
import {defineMessages, injectIntl} from 'react-intl';
import {
    CloudUpload, Download, ExternalLink, GitBranch, GitCommitHorizontal, Share2
} from 'lucide-react';
import {historyProblem, withHistoryWorkspace} from '../../modules/project-history';
import {embedRepoIntoSb3Blob} from '../../lib/git/browser-git.js';
import {withProjectOperation} from '../../lib/project-operation.js';
import downloadBlob from '../../lib/utils/download-blob.js';
import {makePortable} from '../../lib/saved-sounds.js';
import {projectFilename} from '../../lib/utils/safe-filename.js';
import {getProjectHistoryState} from '../../lib/git/project-history.js';
import {
    publishToMistWarp, captureThumbnailDataUri, prepareThumbnailBlob, getRememberedPlatformProjectState,
    getScratchOrigin, rememberPlatformProject, shareSavedProject
} from '../../lib/community/publish.js';
import {getProject, request} from '../../lib/community/api.js';
import {friendlyError} from '../../community/api-errors.js';
import {editorUrl} from '../../community/api/urls.js';
import Markdown from '../../community/components/Markdown.jsx';
import {
    approveHistoryReplacement,
    getState as getIdentityState,
    login as roturLogin,
    shareProject,
    subscribe as subscribeIdentity
} from '../../lib/rotur/identity.js';
import {track} from '../../community/analytics.js';
import {isStudentSession} from '../../lib/rotur/student-flag.js';
import {projectPageUrl} from '../../lib/community/developer-view-url.js';
import {isCodeMode} from '../../lib/editor-visibility.js';
import {SUGGESTED_TAGS, toggleTag} from '../../modules/project-tags';
import {AI_USES, toggleAiUse} from '../../modules/ai-disclosure';
import {projectSession} from '../../modules/project-session';
import Button from '../button/button.jsx';
import {projectZip, refreshProject} from '../../lib/locked-editor.js';
import log from '../../lib/utils/log.js';
import styles from './share-window.css';

const SAVE_FALLBACK_ERROR =
    'Could not save your project. Try again, or use File > Save to your computer to keep a copy.';

const editorInCodeMode = () => {
    const state = window.ReduxStore ? window.ReduxStore.getState() : null;
    return Boolean(state && isCodeMode(state));
};

const MAX_SHOWN_DIFFERENCES = 6;

const messages = defineMessages({
    cancel: {defaultMessage: 'Cancel', description: 'Cancel button in the share window', id: 'mw.shareWindow.cancel'},
    close: {defaultMessage: 'Close', description: 'Close button in the share window', id: 'mw.shareWindow.close'},
    openProjectPage: {
        defaultMessage: 'Open project page',
        description: 'Button that opens the shared project page',
        id: 'mw.shareWindow.openProjectPage'
    },
    saveChanges: {
        defaultMessage: 'Save changes',
        description: 'Save an edited project without committing',
        id: 'mw.shareWindow.saveChanges'
    },
    commitAndSave: {
        defaultMessage: 'Commit and save',
        description: 'Save a named version',
        id: 'mw.shareWindow.commitAndSave'
    },
    commitLabel: {
        defaultMessage: 'Commit message (optional)',
        description: 'Change message field',
        id: 'mw.shareWindow.commitLabel'
    },
    saveHint: {
        defaultMessage: 'Save your edits now, or add a message to record a commit in project history.',
        description: 'How saving and committing differ',
        id: 'mw.shareWindow.saveHint'
    },
    replaceHistory: {
        defaultMessage: 'This import will replace the saved project, including all its commits and branches.',
        description: 'Warn before replacing history',
        id: 'mw.shareWindow.replaceHistory'
    },
    changed: {
        defaultMessage: 'A newer copy was saved',
        description: 'Title when the saved project changed in another tab',
        id: 'mw.shareWindow.changed'
    },
    changedHint: {
        defaultMessage: 'Your edits are still here. Download them, then open the latest copy in a new tab.',
        description: 'How to recover after an edit elsewhere',
        id: 'mw.shareWindow.changedHint'
    },
    diverged: {
        defaultMessage: 'Your history and the saved branch differ',
        description: 'History cannot be combined safely',
        id: 'mw.shareWindow.diverged'
    },
    unavailable: {
        defaultMessage: 'Couldn’t load version history',
        description: 'History is incomplete',
        id: 'mw.shareWindow.unavailable'
    },
    storedUnavailable: {
        defaultMessage: 'MistWarp couldn’t load the saved version history',
        description: 'The server could not read the saved branch',
        id: 'mw.shareWindow.storedUnavailable'
    },
    storedHint: {
        defaultMessage: 'Your edits haven’t been saved online. Download them now and try saving again later.',
        description: 'Keep a copy while the saved history is unavailable',
        id: 'mw.shareWindow.storedHint'
    },
    reconnectHint: {
        defaultMessage: 'We’ll download a backup, then save your edits to MistWarp without creating a new version.',
        description: 'How reconnecting affects commits',
        id: 'mw.shareWindow.reconnectHint'
    },
    divergedHint: {
        defaultMessage: 'Keep the backup. We’ll save your edits, but versions only on this device stay in the backup.',
        description: 'Local versions are not added to the saved branch',
        id: 'mw.shareWindow.divergedHint'
    },
    downloadHint: {
        defaultMessage: 'Your edits are still here. Download them before reopening the saved project.',
        description: 'How to recover without a saved branch',
        id: 'mw.shareWindow.downloadHint'
    },
    backupAndSave: {
        defaultMessage: 'Back up and save',
        description: 'Download a project backup and save edits to the original branch',
        id: 'mw.shareWindow.backupAndSave'
    },
    downloadOnly: {
        defaultMessage: 'Download only',
        description: 'Download edits without saving them online',
        id: 'mw.shareWindow.downloadOnly'
    },
    downloadEdits: {
        defaultMessage: 'Download my edits',
        description: 'Download the current editor project',
        id: 'mw.shareWindow.downloadEdits'
    },
    downloadBackup: {
        defaultMessage: 'Download backup again',
        description: 'Download the recovery copy including local history again',
        id: 'mw.shareWindow.downloadBackup'
    },
    openSaved: {
        defaultMessage: 'Open saved copy',
        description: 'Open the latest saved project in another tab',
        id: 'mw.shareWindow.openSaved'
    },
    savedPrivate: {
        defaultMessage: 'Your project is saved to MistWarp. Only you can see it until you share it.',
        description: 'Shown after saving a new project without sharing it',
        id: 'mw.shareWindow.savedPrivate'
    },
    shareSaved: {
        defaultMessage: 'Share it',
        description: 'Button on the saved screen that lets other people play the project',
        id: 'mw.shareWindow.shareSaved'
    },
    sharePending: {
        defaultMessage: 'Your project is saved. Sharing didn’t finish.',
        description: 'The upload succeeded but sharing needs another attempt',
        id: 'mw.shareWindow.sharePending'
    },
    retryShare: {
        defaultMessage: 'Retry sharing',
        description: 'Share the saved project without another upload',
        id: 'mw.shareWindow.retryShare'
    },
    sharing: {
        defaultMessage: 'Sharing…',
        description: 'Sharing is in progress',
        id: 'mw.shareWindow.sharing'
    },
    reviewShare: {
        defaultMessage: 'The saved copy changed. Review it on the project page before sharing.',
        description: 'A sharing retry needs a review of the latest saved copy',
        id: 'mw.shareWindow.reviewShare'
    },
    retryShareFailed: {
        defaultMessage: 'Could not share this copy. Try again or open the project page.',
        description: 'Sharing failed again after the project was saved',
        id: 'mw.shareWindow.retryShareFailed'
    },
    codeOnly: {
        defaultMessage: 'Your edits downloaded without history. Keep this tab open to retry the backup.',
        description: 'The local repository could not be included in a download',
        id: 'mw.shareWindow.codeOnly'
    },
    workspaceChanged: {
        defaultMessage: 'The workspace changed. Close this window and save from the current workspace.',
        description: 'The project in the editor has changed since this save window opened',
        id: 'mw.shareWindow.workspaceChanged'
    },
    downloadFailed: {
        defaultMessage: 'Could not download your edits. Keep this tab open and try again.',
        description: 'Backup download failed',
        id: 'mw.shareWindow.downloadFailed'
    },
    savedEdits: {
        defaultMessage: 'Your edits are saved. You can commit them later in Project history.',
        description: 'Successful save without committing',
        id: 'mw.shareWindow.savedEdits'
    },
    savedCommit: {
        defaultMessage: 'Your commit is saved in Project history.',
        description: 'Successful commit and save',
        id: 'mw.shareWindow.savedCommit'
    },
    useCurrentCanvas: {
        defaultMessage: 'Use current canvas',
        description: 'Button that captures the stage as the project thumbnail',
        id: 'mw.shareWindow.useCurrentCanvas'
    },
    uploadImage: {
        defaultMessage: 'Upload an image',
        description: 'Button that picks a thumbnail image from the computer',
        id: 'mw.shareWindow.uploadImage'
    },
    notExactIntro: {
        defaultMessage: 'Saving this version in history would change these parts of the project:',
        description: 'Shown above a list of the parts of a project that would not be kept exactly in a saved version',
        id: 'mw.shareWindow.notExactIntro'
    },
    notExactMore: {
        defaultMessage: '{count, plural, one {# more part would change too.} other {# more parts would change too.}}',
        description: 'Last item of the list of parts that a saved version would change, when the list is cut short',
        id: 'mw.shareWindow.notExactMore'
    },
    saveAnyway: {
        defaultMessage: 'Save this version anyway',
        description: 'Button that saves a version even though some parts of the project would change',
        id: 'mw.shareWindow.saveAnyway'
    },
    postToClaw: {
        defaultMessage: 'Post to claw',
        description: 'Button on the saved screen that opens a composer to post the shared project to claw',
        id: 'mw.shareWindow.postToClaw'
    },
    clawSignIn: {
        defaultMessage: 'Sign in to Rotur to post to claw.',
        description: 'Shown when posting to claw needs a Rotur sign-in first',
        id: 'mw.shareWindow.clawSignIn'
    },
    clawSignInButton: {
        defaultMessage: 'Sign in',
        description: 'Button next to the notice that posting to claw needs a Rotur sign-in',
        id: 'mw.shareWindow.clawSignInButton'
    },
    clawOpenFailed: {
        defaultMessage: 'Could not open the claw composer. Check your connection and try again.',
        description: 'Shown when the post to claw composer fails to load',
        id: 'mw.shareWindow.clawOpenFailed'
    },
    saving: {defaultMessage: 'Saving…', description: 'Busy label while the project saves', id: 'mw.shareWindow.saving'},
    remix: {defaultMessage: 'Remix', description: 'Confirm button when remixing', id: 'mw.shareWindow.remix'},
    shareToggle: {
        defaultMessage: 'Share it so other people can play it',
        description: 'Checkbox in the save window that shares the project on MistWarp after it is saved',
        id: 'mw.shareWindow.shareToggle'
    },
    tagsLabel: {
        defaultMessage: 'Tags help people find it',
        description: 'Label above the tag buttons in the save window, shown when the project will be shared',
        id: 'mw.shareWindow.tagsLabel'
    },
    aiQuestion: {
        defaultMessage: 'Did you use AI to make this project?',
        description: 'Question in the save window, shown when the project will be shared',
        id: 'mw.shareWindow.aiQuestion'
    },
    aiUses: {
        defaultMessage: 'What did AI help with? (optional)',
        description: 'Label above buttons for the parts of a project AI was used for',
        id: 'mw.shareWindow.aiUses'
    },
    aiUnanswered: {
        defaultMessage: 'Say whether you used AI before sharing. You can choose "Prefer not to say".',
        description: 'Error when sharing without answering the AI question. Use the same words as the answer button',
        id: 'mw.shareWindow.aiUnanswered'
    },
    remixCredit: {
        defaultMessage: 'Remix of {title} by {owner}.',
        description: 'Line in the remix window naming the original project and its creator',
        id: 'mw.shareWindow.remixCredit'
    },
    scratchSource: {
        defaultMessage: 'Imported from Scratch project {id}.',
        description: 'Line in the save window for a project opened from Scratch. {id} is the Scratch project number',
        id: 'mw.shareWindow.scratchSource'
    },
    remixShared: {
        defaultMessage: 'Your remix is shared. {owner} gets credit as the original creator.',
        description: 'Message after a remix was saved and shared. {owner} is the original creator',
        id: 'mw.shareWindow.remixShared'
    },
    signInRemix: {
        // eslint-disable-next-line max-len
        defaultMessage: 'Sign in to save your remix. Your changes stay in the editor while you sign in.',
        description: 'Message in the remix window when the user is not signed in',
        id: 'mw.shareWindow.signInRemix'
    },
    signInSave: {
        // eslint-disable-next-line max-len
        defaultMessage: 'Sign in to save this project to MistWarp. You get a link you can share, and your work is kept in your account.',
        description: 'Message in the save window when the user is not signed in',
        id: 'mw.shareWindow.signInSave'
    },
    signInRotur: {
        defaultMessage: 'MistWarp accounts use Rotur. Signing in opens a Rotur window.',
        description: 'Note under the sign-in message in the save window',
        id: 'mw.shareWindow.signInRotur'
    },
    signIn: {
        defaultMessage: 'Sign in',
        description: 'Button in the save window that starts signing in',
        id: 'mw.shareWindow.signIn'
    },
    checkingAccount: {
        defaultMessage: 'Checking your account…',
        description: 'Busy label on the sign-in button in the save window',
        id: 'mw.shareWindow.checkingAccount'
    },
    signInFailed: {
        defaultMessage: 'Sign-in did not finish. Try again.',
        description: 'Error in the save window when signing in failed or was closed',
        id: 'mw.shareWindow.signInFailed'
    },
    update: {defaultMessage: 'Update', description: 'Confirm button when updating', id: 'mw.shareWindow.update'},
    save: {defaultMessage: 'Save', description: 'Confirm button when saving a project', id: 'mw.shareWindow.save'},
    changeMessagePlaceholder: {
        defaultMessage: 'For example: Added a new level',
        description: 'Placeholder for the change summary input in the share window',
        id: 'mw.shareWindow.changeMessagePlaceholder'
    }
});

const tagMessages = defineMessages({
    games: {defaultMessage: 'Games', description: 'Tag for games', id: 'mw.shareWindow.tag.games'},
    multiplayer: {
        defaultMessage: 'Multiplayer',
        description: 'Tag for projects people play together',
        id: 'mw.shareWindow.tag.multiplayer'
    },
    mobile: {
        defaultMessage: 'Plays on phones',
        description: 'Tag for projects that work on a phone',
        id: 'mw.shareWindow.tag.mobile'
    },
    animation: {defaultMessage: 'Animation', description: 'Tag for animations', id: 'mw.shareWindow.tag.animation'},
    art: {defaultMessage: 'Art', description: 'Tag for art', id: 'mw.shareWindow.tag.art'},
    music: {defaultMessage: 'Music', description: 'Tag for music', id: 'mw.shareWindow.tag.music'},
    tools: {defaultMessage: 'Tools', description: 'Tag for useful tools', id: 'mw.shareWindow.tag.tools'},
    tutorial: {defaultMessage: 'Tutorials', description: 'Tag for tutorials', id: 'mw.shareWindow.tag.tutorial'}
});

const aiLevelMessages = defineMessages({
    none: {defaultMessage: 'No AI', description: 'Answer: no AI was used', id: 'mw.shareWindow.ai.none'},
    assisted: {
        defaultMessage: 'Some AI',
        description: 'Answer: AI helped with parts',
        id: 'mw.shareWindow.ai.assisted'
    },
    generated: {
        defaultMessage: 'Mostly AI',
        description: 'Answer: AI made most of it',
        id: 'mw.shareWindow.ai.generated'
    },
    skip: {
        defaultMessage: 'Prefer not to say',
        description: 'Answer: skip the AI question',
        id: 'mw.shareWindow.ai.skip'
    }
});

const aiUseMessages = defineMessages({
    code: {defaultMessage: 'Code', description: 'Part of a project AI helped with', id: 'mw.shareWindow.aiUse.code'},
    art: {defaultMessage: 'Art', description: 'Part of a project AI helped with', id: 'mw.shareWindow.aiUse.art'},
    audio: {
        defaultMessage: 'Sound and music',
        description: 'Part of a project AI helped with',
        id: 'mw.shareWindow.aiUse.audio'
    },
    writing: {
        defaultMessage: 'Writing',
        description: 'Part of a project AI helped with',
        id: 'mw.shareWindow.aiUse.writing'
    }
});

const REMIX_SUFFIX = ' remix';

const remixTitle = title => {
    const base = (title || '').trim() || 'Untitled';
    if (/ remix$/i.test(base)) return base;
    return `${base.slice(0, 100 - REMIX_SUFFIX.length)}${REMIX_SUFFIX}`;
};

const isSignedIn = identity => Boolean(identity && identity.status === 'ready' && identity.user);

class ShareWindow extends React.Component {
    constructor (props) {
        super(props);
        this.handlePublish = this.handlePublish.bind(this);
        this.handleSkipSave = this.handleSkipSave.bind(this);
        this.handleSaveKey = this.handleSaveKey.bind(this);
        this.handleReconnect = this.handleReconnect.bind(this);
        this.handleShareSaved = this.handleShareSaved.bind(this);
        this.handleDownloadEdits = this.handleDownloadEdits.bind(this);
        this.handleBackup = this.handleBackup.bind(this);
        this.handleRetake = this.handleRetake.bind(this);
        this.handleUpload = this.handleUpload.bind(this);
        this.handleTitleChange = this.handleTitleChange.bind(this);
        this.handleShareChange = this.handleShareChange.bind(this);
        this.handleChangeMessage = this.handleChangeMessage.bind(this);
        this.handleAcceptAgreement = this.handleAcceptAgreement.bind(this);
        this.handleProgress = this.handleProgress.bind(this);
        this.handlePostToClaw = this.handlePostToClaw.bind(this);
        this.handleClawSignIn = this.handleClawSignIn.bind(this);
        this.handleSaveAnyway = this.handleSaveAnyway.bind(this);
        this.prepareThumbnail = this.prepareThumbnail.bind(this);
        this.releaseAgreement = this.releaseAgreement.bind(this);
        this.releasePublish = this.releasePublish.bind(this);
        this.fileInput = React.createRef();
        this.agreementPromise = null;
        this.agreementInFlight = false;
        this.publishInFlight = false;
        this.pendingPublish = null;
        this.initialDestination = getRememberedPlatformProjectState()?.id;
        this.initialStage = props.vm.runtime?.getTargetForStage?.();
        this.thumbnailPreparation = null;
        this.thumbnailPreparationSource = null;
        this.remixSource = props.action === 'remix' ? getRememberedPlatformProjectState() : null;
        this.scratchOrigin = props.action === 'save' ? getScratchOrigin() : null;
        this.state = {
            title: props.action === 'remix' ? remixTitle(props.initialTitle) : (props.initialTitle || 'Untitled'),
            share: (props.action === 'remix' || Boolean(this.scratchOrigin)) && !props.student,
            tags: [],
            aiLevel: null,
            aiUses: [],
            changeMessage: props.initialMessage || '',
            historyProblem: props.action === 'update' ? historyProblem(props.initialError) : null,
            backup: null,
            downloading: false,
            thumbnail: null,
            thumbnailBlob: null,
            status: null,
            phase: null,
            loaded: 0,
            total: 0,
            error: props.initialError && (props.action !== 'update' || !historyProblem(props.initialError)) ?
                friendlyError(props.initialError, SAVE_FALLBACK_ERROR) : null,
            errorCode: props.initialError ? props.initialError.code : null,
            differences: props.initialError && Array.isArray(props.initialError.differences) ?
                props.initialError.differences : [],
            notice: null,
            done: null,
            sharingSaved: false,
            askingAi: false,
            agreement: null,
            agreeBusy: false,
            agreeError: ''
        };
    }
    componentDidMount () {
        if (this.props.onRegisterBusyCheck) {
            this.props.onRegisterBusyCheck(() =>
                this.publishInFlight || this.state.agreeBusy || this.state.downloading);
        }
        this.agreementPromise = request('/agreement').then(
            data => ({data}),
            error => ({error})
        );
        if (this.props.action === 'update') {
            return;
        }
        this.takeThumbnail().then(thumbnail => {
            if (thumbnail && !this.state.thumbnail) {
                this.prepareThumbnail(thumbnail);
            }
        });
    }
    componentDidUpdate (prevProps, prevState) {
        if (this.state.done && (this.state.done !== prevState.done || this.state.notice !== prevState.notice ||
            this.state.clawNeedsSignIn !== prevState.clawNeedsSignIn ||
            this.state.askingAi !== prevState.askingAi || this.state.aiLevel !== prevState.aiLevel ||
            this.state.error !== prevState.error)) {
            this.props.onResult?.();
        }
    }
    handleTitleChange (event) {
        this.setState({title: event.target.value});
    }
    handleShareChange (event) {
        this.setState({share: event.target.checked});
    }
    handleToggleTag (tag) {
        this.setState(state => ({tags: toggleTag(state.tags, tag)}));
    }
    handleToggleAiUse (use) {
        this.setState(state => ({aiUses: toggleAiUse(state.aiUses, use)}));
    }
    handleChangeMessage (event) {
        this.setState({changeMessage: event.target.value});
    }
    prepareThumbnail (thumbnail) {
        this.thumbnailPreparationSource = thumbnail;
        this.setState({thumbnail, thumbnailBlob: null});
        this.thumbnailPreparation = prepareThumbnailBlob(thumbnail).then(thumbnailBlob => {
            if (this.thumbnailPreparationSource === thumbnail) {
                this.setState({thumbnailBlob});
            }
            return thumbnailBlob;
        });
        return this.thumbnailPreparation;
    }
    async takeThumbnail () {
        const {vm} = this.props;
        try {
            await refreshProject(vm);
        } catch (error) {
            log.warn('Could not take a new picture of the project', error);
        }
        return captureThumbnailDataUri(vm);
    }
    handleRetake () {
        this.takeThumbnail().then(thumbnail => {
            if (thumbnail) {
                this.prepareThumbnail(thumbnail);
            }
        });
    }
    handleUpload (event) {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) {
            return;
        }
        const reader = new FileReader();
        reader.onload = () => this.prepareThumbnail(reader.result);
        reader.readAsDataURL(file);
    }
    handleProgress ({phase, message, loaded = 0, total = 0}) {
        this.setState({phase, status: message, loaded, total});
    }
    async handlePostToClaw () {
        const done = this.state.done;
        let opened = false;
        try {
            const {default: openClawPost} = await import('../../lib/mw/open-claw-post.js');
            opened = await openClawPost({id: String(done.id), title: this.state.title});
        } catch (e) {
            this.setState({clawNeedsSignIn: false, notice: this.props.intl.formatMessage(messages.clawOpenFailed)});
            return;
        }
        if (opened) {
            this.props.onClose();
        } else {
            this.setState({clawNeedsSignIn: true});
        }
    }
    async handleClawSignIn () {
        try {
            await roturLogin();
        } catch (e) {
            return;
        }
        this.setState({clawNeedsSignIn: false});
        await this.handlePostToClaw();
    }
    releaseAgreement () {
        this.agreementInFlight = false;
    }
    releasePublish () {
        this.publishInFlight = false;
    }
    handlePublish () {
        const isUpdate = this.props.action === 'update';
        if (isUpdate && !this.state.changeMessage.trim()) {
            this.setState({error: 'Add a short note about what changed.'});
            return Promise.resolve();
        }
        if (!isUpdate && !this.props.student && this.state.share && this.state.aiLevel === null) {
            this.setState({error: this.props.intl.formatMessage(messages.aiUnanswered), errorCode: null});
            return Promise.resolve();
        }
        return this.runPublish({commitChanges: true, changeMessage: this.state.changeMessage});
    }
    handleSkipSave () {
        // Save to MistWarp without creating a version. The uploaded worktree
        // snapshot preserves the edits, which stay as uncommitted changes.
        return this.runPublish({commitChanges: false, changeMessage: ''});
    }
    handleSaveKey (event) {
        if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.isComposing) return;
        event.preventDefault();
        return this.state.changeMessage.trim() ? this.handlePublish() : this.handleSkipSave();
    }
    aiDisclosure () {
        return this.state.aiLevel ? {level: this.state.aiLevel, uses: this.state.aiUses} : null;
    }
    async handleShareSaved () {
        const saved = this.state.done;
        if (!saved || saved.shared || this.publishInFlight || this.props.student) return;
        if (this.initialStage !== this.props.vm.runtime?.getTargetForStage?.()) {
            this.setState({notice: this.props.intl.formatMessage(messages.workspaceChanged)});
            return;
        }
        if (!saved.shareRetry && this.state.aiLevel === null) {
            this.setState({
                askingAi: true,
                error: this.state.askingAi ? this.props.intl.formatMessage(messages.aiUnanswered) : null,
                errorCode: null
            });
            return;
        }
        this.publishInFlight = true;
        this.setState({sharingSaved: true, notice: null, error: null});
        try {
            const done = await shareSavedProject({
                vm: this.props.vm,
                saved,
                shareProject,
                aiDisclosure: saved.shareRetry ? null : this.aiDisclosure()
            });
            this.setState({done, askingAi: false, notice: null});
        } catch (error) {
            const message = error.code === 'head_changed' ? messages.reviewShare : messages.retryShareFailed;
            this.setState({notice: this.props.intl.formatMessage(message)});
        } finally {
            this.releasePublish();
            this.setState({sharingSaved: false});
        }
    }
    handleReconnect () {
        return this.runPublish({commitChanges: false, changeMessage: '', useSavedHistory: true});
    }
    handleBackup (blob) {
        const filename = projectFilename(`${this.state.title} backup`, 'project', 'sb3');
        downloadBlob(filename, blob);
        this.setState({backup: blob});
    }
    sameWorkspace () {
        return this.initialDestination === getRememberedPlatformProjectState()?.id &&
            this.initialStage === this.props.vm.runtime?.getTargetForStage?.();
    }
    async downloadWorkspace () {
        if (!this.sameWorkspace()) {
            this.setState({error: this.props.intl.formatMessage(messages.workspaceChanged)});
            return;
        }
        const {vm, intl} = this.props;
        await withProjectOperation(vm, () => withHistoryWorkspace(async () => {
            const local = projectSession(vm).historyHydration;
            let blob = await makePortable(await projectZip(vm));
            if (local?.ready && local.projectId === this.initialDestination) {
                try {
                    blob = await embedRepoIntoSb3Blob(blob, {strict: true});
                } catch {
                    this.setState({notice: intl.formatMessage(messages.codeOnly)});
                }
            }
            downloadBlob(projectFilename(this.state.title, 'project', 'sb3'), blob);
        }));
    }
    async handleDownloadEdits () {
        if (this.state.downloading) return;
        this.setState({downloading: true, notice: null});
        try {
            if (this.state.done && this.state.backup) {
                this.handleBackup(this.state.backup);
            } else {
                await this.downloadWorkspace();
            }
            this.setState({downloading: false});
        } catch {
            this.setState({downloading: false, notice: this.props.intl.formatMessage(messages.downloadFailed)});
        }
    }
    handleSaveAnyway () {
        const pending = this.pendingPublish;
        if (!pending) return Promise.resolve();
        return this.runPublish({...pending, allowLoss: true});
    }
    async runPublish ({commitChanges, changeMessage, allowLoss = false, useSavedHistory = false}) {
        if (this.publishInFlight || this.state.status || this.state.agreeBusy) {
            return;
        }
        if (!this.sameWorkspace()) {
            this.setState({error: this.props.intl.formatMessage(messages.workspaceChanged)});
            return;
        }
        const isUpdate = this.props.action === 'update';
        this.publishInFlight = true;
        this.pendingPublish = {commitChanges, changeMessage, allowLoss, useSavedHistory};
        const onSaved = guardSavedCallback(this.props.vm, this.props.onPublished);

        this.setState({
            status: 'Checking your account',
            phase: 'check',
            loaded: 0,
            total: 0,
            error: null,
            errorCode: null,
            differences: [],
            notice: null,
            agreement: null
        });
        try {
            const agreementResult = await (this.agreementPromise || request('/agreement').then(
                data => ({data}),
                error => ({error})
            ));
            if (agreementResult.error) throw agreementResult.error;
            const agreementData = agreementResult.data;
            const ag = agreementData && agreementData.agreement;
            if (ag && ag.version > 0 && !ag.accepted) {
                this.setState({status: null, phase: null, agreement: ag, agreeError: ''});
                this.releasePublish();
                return;
            }
        } catch (e) {
            this.releasePublish();
            this.setState({
                status: null,
                phase: null,
                error: 'Could not load the community guidelines. Check your connection and try again.'
            });
            return;
        }

        this.setState({status: 'Preparing your project', phase: 'package'});
        let thumbnailBlob = null;
        if (!isUpdate && this.state.thumbnail) {
            try {
                thumbnailBlob = this.state.thumbnailBlob;
                if (!thumbnailBlob && this.thumbnailPreparationSource === this.state.thumbnail) {
                    thumbnailBlob = await this.thumbnailPreparation;
                }
                if (!thumbnailBlob) {
                    thumbnailBlob = await this.prepareThumbnail(this.state.thumbnail);
                }
            } catch (e) {
                thumbnailBlob = null;
                this.setState({notice: 'Couldn\'t attach thumbnail; publishing without it.'});
            }
        }
        try {
            if (!this.sameWorkspace()) {
                throw new Error(this.props.intl.formatMessage(messages.workspaceChanged));
            }
            const result = await publishToMistWarp({
                vm: this.props.vm,
                title: isUpdate ? null : this.state.title,
                changeMessage,
                commitChanges,
                allowLoss,
                useSavedHistory,
                onHistoryBackup: this.handleBackup,
                thumbnailBlob,
                share: !isUpdate && !this.props.student && this.state.share,
                tags: this.state.tags,
                aiDisclosure: this.aiDisclosure(),
                shareProject,
                approveHistoryReplacement,
                titleForNewOnly: this.props.action === 'remix',
                updateOnly: isUpdate,
                onProgress: this.handleProgress
            });
            const remoteWarnings = result.remoteWarnings || [];
            this.setState({
                status: null,
                phase: null,
                loaded: 0,
                total: 0,
                done: result,
                notice: remoteWarnings.length ?
                    `Saved to MistWarp, but ${remoteWarnings.map(remote => remote.name).join(', ')} could not sync.` :
                    this.state.notice
            });
            this.releasePublish();
            onSaved(result);
        } catch (e) {
            this.releasePublish();
            const currentDestination = getRememberedPlatformProjectState()?.id;
            if (e.createdProjectId &&
                e.createdProjectId === currentDestination &&
                this.initialStage === this.props.vm.runtime?.getTargetForStage?.()) {
                this.initialDestination = currentDestination;
            }
            if (e.code === 'agreement_required' && e.data && e.data.agreement) {
                this.agreementPromise = Promise.resolve({data: {agreement: e.data.agreement}});
                this.setState({
                    status: null,
                    phase: null,
                    loaded: 0,
                    total: 0,
                    agreement: e.data.agreement,
                    agreeError: '',
                    error: null,
                    errorCode: null
                });
                return;
            }
            this.setState({
                status: null,
                phase: null,
                loaded: 0,
                total: 0,
                historyProblem: isUpdate && (historyProblem(e) || (useSavedHistory ? this.state.historyProblem : null)),
                error: isUpdate && historyProblem(e) ? null : friendlyError(e, SAVE_FALLBACK_ERROR),
                errorCode: e && e.code ? e.code : null,
                differences: e && Array.isArray(e.differences) ? e.differences : []
            });
        }
    }

    async handleAcceptAgreement () {
        if (this.agreementInFlight) return;
        this.agreementInFlight = true;
        this.setState({agreeBusy: true, agreeError: ''});
        try {
            await request('/agreement/accept', {method: 'POST'});
            this.agreementPromise = Promise.resolve({data: {agreement: {version: 0, accepted: true}}});
            this.releaseAgreement();
            const pending = this.pendingPublish;
            this.setState({agreeBusy: false, agreement: null}, () => (
                pending ? this.runPublish(pending) : this.handlePublish()
            ));
        } catch (e) {
            this.releaseAgreement();
            this.setState({agreeBusy: false, agreeError: friendlyError(e, 'Could not accept agreement.')});
        }
    }
    renderError () {
        if (!this.state.error) return null;
        return (
            <div className={styles.errorPanel}>
                <div className={styles.error}>{this.state.error}</div>
                {this.state.errorCode === 'project_too_large' && (
                    <button
                        type="button"
                        className={styles.reviewStorage}
                        onClick={this.props.onReviewStorage}
                    >
                        {'Check project storage'}
                    </button>
                )}
                {this.state.errorCode === 'project_not_exact' && this.renderDifferences()}
                {this.state.errorCode === 'storage_full' && (
                    <a
                        className={styles.reviewStorage}
                        href="https://rotur.dev/membership"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {'Get more storage with a Rotur membership'}
                    </a>
                )}
            </div>
        );
    }
    renderAiQuestion () {
        const {intl} = this.props;
        const {aiLevel, aiUses} = this.state;
        const busy = !!this.state.status || this.state.sharingSaved;
        return (
            <React.Fragment>
                <div
                    className={styles.label}
                    id="mw-share-ai"
                >{intl.formatMessage(messages.aiQuestion)}</div>
                <div
                    className={styles.tags}
                    role="group"
                    aria-labelledby="mw-share-ai"
                >
                    {['none', 'assisted', 'generated', ''].map(level => (
                        <button
                            key={level}
                            type="button"
                            className={styles.tag}
                            aria-pressed={aiLevel === level}
                            disabled={busy}
                            onClick={() => this.setState({aiLevel: level, error: null})}
                        >{intl.formatMessage(aiLevelMessages[level || 'skip'])}</button>
                    ))}
                </div>
                {aiLevel === 'assisted' || aiLevel === 'generated' ? (
                    <React.Fragment>
                        <div
                            className={styles.label}
                            id="mw-share-ai-uses"
                        >{intl.formatMessage(messages.aiUses)}</div>
                        <div
                            className={styles.tags}
                            role="group"
                            aria-labelledby="mw-share-ai-uses"
                        >
                            {AI_USES.map(use => (
                                <button
                                    key={use}
                                    type="button"
                                    className={styles.tag}
                                    aria-pressed={aiUses.includes(use)}
                                    disabled={busy}
                                    onClick={() => this.handleToggleAiUse(use)}
                                >{intl.formatMessage(aiUseMessages[use])}</button>
                            ))}
                        </div>
                    </React.Fragment>
                ) : null}
            </React.Fragment>
        );
    }
    renderDifferences () {
        const differences = this.state.differences;
        const shown = differences.slice(0, MAX_SHOWN_DIFFERENCES);
        const hidden = differences.length - shown.length;
        return (
            <React.Fragment>
                <div className={styles.notice}>
                    {this.props.intl.formatMessage(messages.notExactIntro)}
                </div>
                <ul className={styles.differences}>
                    {shown.map((difference, index) => (
                        <li
                            key={index}
                            title={difference.detail || null}
                        >
                            {difference.target ? `${difference.target}: ${difference.message}` : difference.message}
                        </li>
                    ))}
                    {hidden > 0 && <li>{this.props.intl.formatMessage(messages.notExactMore, {count: hidden})}</li>}
                </ul>
                {this.pendingPublish && (
                    <button
                        type="button"
                        className={styles.reviewStorage}
                        onClick={this.handleSaveAnyway}
                    >
                        {this.props.intl.formatMessage(messages.saveAnyway)}
                    </button>
                )}
            </React.Fragment>
        );
    }
    renderStatus () {
        if (!this.state.status) return null;
        const uploading = this.state.phase === 'upload';
        const hasUploadTotal = uploading && this.state.total > 0;
        const uploadComplete = hasUploadTotal && this.state.loaded >= this.state.total;
        let detail = 'Nothing has been uploaded yet.';
        if (this.state.phase === 'register') {
            detail = 'Setting up the project page.';
        } else if (this.state.phase === 'package') {
            detail = 'Compressing the project and its pushed history on this device.';
        } else if (uploading && uploadComplete) {
            detail = 'Upload complete. MistWarp is validating and storing the files.';
        } else if (uploading && hasUploadTotal) {
            const loadedMb = (this.state.loaded / 1048576).toFixed(1);
            const totalMb = (this.state.total / 1048576).toFixed(1);
            detail = `${loadedMb} MB of ${totalMb} MB sent.`;
        } else if (uploading) {
            detail = 'Sending the project to MistWarp.';
        } else if (this.state.phase === 'sync') {
            detail = 'The project is saved. Updating its connected repositories.';
        } else if (this.state.phase === 'finish') {
            detail = 'The project is saved. Refreshing pushed project history.';
        } else if (this.state.phase === 'publish') {
            detail = 'Making the saved project visible to other people.';
        }
        const percent = hasUploadTotal ? Math.min(100, (this.state.loaded / this.state.total) * 100) : null;
        return (
            <div
                className={styles.uploadStatus}
                aria-live="polite"
            >
                <div className={styles.statusHeader}>
                    <span className={styles.spinner} />
                    <strong>{this.state.status}</strong>
                </div>
                <div className={styles.statusDetail}>{detail}</div>
                <div className={styles.progressTrack}>
                    <div
                        className={percent === null ? styles.progressIndeterminate : styles.progressValue}
                        style={percent === null ? null : {width: `${percent}%`}}
                    />
                </div>
            </div>
        );
    }
    doneMessage () {
        if (this.props.student) return 'Your project is saved to your class.';
        if (this.state.done.shareRetry) return this.props.intl.formatMessage(messages.sharePending);
        if (this.props.action === 'update' && this.pendingPublish) {
            return this.props.intl.formatMessage(this.pendingPublish.commitChanges ?
                messages.savedCommit : messages.savedEdits);
        }
        if (this.state.done.shared && this.remixSource && this.remixSource.owner) {
            return this.props.intl.formatMessage(messages.remixShared, {owner: this.remixSource.owner});
        }
        if (this.state.done.shared) return 'Your project is saved and shared.';
        return this.props.intl.formatMessage(messages.savedPrivate);
    }
    render () {
        const {intl} = this.props;
        const actionLabel = intl.formatMessage(this.props.action === 'remix' ? messages.remix :
            this.props.action === 'update' ? messages.update : messages.save);

        if (this.state.agreement) {
            return (
                <div className={styles.root}>
                    <div className={styles.body}>
                        <h3 className={styles.agreeTitle}>
                            Upload agreement v{this.state.agreement.version}
                        </h3>
                        <div className={styles.agreeBody}>
                            <Markdown className={styles.agreeText}>{this.state.agreement.text}</Markdown>
                        </div>
                        {this.state.agreeError ? (
                            <div className={styles.error}>{this.state.agreeError}</div>
                        ) : null}
                    </div>
                    <div className={styles.footer}>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => this.setState({agreement: null, agreeError: ''})}
                            disabled={this.state.agreeBusy}
                        >{intl.formatMessage(messages.cancel)}</Button>
                        <Button
                            type="button"
                            variant="primary"
                            onClick={this.handleAcceptAgreement}
                            disabled={this.state.agreeBusy}
                        >
                            {this.state.agreeBusy ?
                                'Accepting…' :
                                `Accept v${this.state.agreement.version} & ${actionLabel.toLowerCase()}`}
                        </Button>
                    </div>
                </div>
            );
        }

        if (this.state.done) {
            const {done, sharingSaved} = this.state;
            const canShare = !this.props.student && done.id && !done.shared &&
                (done.shareRetry || this.props.action !== 'update');
            const shareLabel = done.shareRetry ? messages.retryShare : messages.shareSaved;
            return (
                <div className={`${styles.root} ${styles.result}`}>
                    <div className={styles.body}>
                        <p
                            className={styles.doneMessage}
                            role="status"
                        >{this.doneMessage()}</p>
                        {canShare && this.state.askingAi ? this.renderAiQuestion() : null}
                        {this.renderError()}
                        {this.state.notice ? <div className={styles.notice}>{this.state.notice}</div> : null}
                        {this.state.backup && (
                            <Button
                                type="button"
                                variant="secondary"
                                iconElem={Download}
                                onClick={this.handleDownloadEdits}
                            >{intl.formatMessage(messages.downloadBackup)}</Button>
                        )}
                        {this.state.clawNeedsSignIn ? (
                            <div className={styles.notice}>
                                {intl.formatMessage(messages.clawSignIn)}
                                <Button
                                    type="button"
                                    variant="secondary"
                                    className={styles.inlineButton}
                                    onClick={this.handleClawSignIn}
                                >{intl.formatMessage(messages.clawSignInButton)}</Button>
                            </div>
                        ) : null}
                    </div>
                    <div className={styles.footer}>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={this.props.onClose}
                            disabled={this.state.sharingSaved}
                        >{intl.formatMessage(messages.close)}</Button>
                        {this.state.done.shared && this.state.done.id && !this.props.student ? (
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={this.handlePostToClaw}
                            >{intl.formatMessage(messages.postToClaw)}</Button>
                        ) : null}
                        {this.props.student ? null : (
                            <Button
                                type="button"
                                variant={canShare ? 'secondary' : 'primary'}
                                disabled={this.state.sharingSaved}
                                onClick={() => {
                                    const pageUrl = projectPageUrl(this.state.done.url, editorInCodeMode());
                                    window.open(pageUrl, '_blank', 'noopener');
                                    this.props.onClose();
                                }}
                            >{intl.formatMessage(messages.openProjectPage)}</Button>
                        )}
                        {canShare && (
                            <Button
                                type="button"
                                variant="primary"
                                iconElem={Share2}
                                disabled={this.state.sharingSaved}
                                onClick={this.handleShareSaved}
                            >
                                {intl.formatMessage(sharingSaved ? messages.sharing : shareLabel)}
                            </Button>
                        )}
                    </div>
                </div>
            );
        }
        const isUpdate = this.props.action === 'update';
        if (isUpdate) {
            const problem = this.state.historyProblem;
            const saved = getRememberedPlatformProjectState();
            const canReconnect = (problem === 'diverged' || problem === 'unavailable') &&
                saved?.saveBase && saved.gitHead &&
                (saved.isOwner || saved.canSaveDirectly);
            const recoveryHint = {
                changed: messages.changedHint,
                storedUnavailable: messages.storedHint,
                diverged: canReconnect ? messages.divergedHint : messages.downloadHint,
                unavailable: canReconnect ? messages.reconnectHint : messages.downloadHint
            }[problem];
            const replacing = projectSession(this.props.vm).historyHydration?.replaceHistory;
            const branch = problem ? saved?.gitBranch :
                getProjectHistoryState()?.data?.status?.currentBranch || saved?.gitBranch;
            const busy = Boolean(this.state.status || this.state.downloading);
            const commit = Boolean(this.state.changeMessage.trim());
            return (
                <div className={styles.root}>
                    <div className={styles.body}>
                        <div className={styles.destination}>
                            <strong>{saved?.title || this.state.title}</strong>
                            {branch && <span title={branch}><GitBranch size={14} />{branch}</span>}
                        </div>
                        {problem ? (
                            <div
                                className={styles.recovery}
                                role="alert"
                            >
                                <strong>{intl.formatMessage(messages[problem])}</strong>
                                <span>{intl.formatMessage(recoveryHint)}</span>
                            </div>
                        ) : (
                            <React.Fragment>
                                <p className={replacing ? styles.recovery : styles.saveHint}>
                                    {intl.formatMessage(replacing ? messages.replaceHistory : messages.saveHint)}
                                </p>
                                <label
                                    className={styles.label}
                                    htmlFor="mw-share-change"
                                >{intl.formatMessage(messages.commitLabel)}</label>
                                <input
                                    id="mw-share-change"
                                    className={styles.input}
                                    value={this.state.changeMessage}
                                    disabled={busy}
                                    maxLength={120}
                                    placeholder={intl.formatMessage(messages.changeMessagePlaceholder)}
                                    onChange={this.handleChangeMessage}
                                    onKeyDown={this.handleSaveKey}
                                />
                            </React.Fragment>
                        )}
                        {this.state.notice ? <div className={styles.notice}>{this.state.notice}</div> : null}
                        {this.renderStatus()}
                        {this.renderError()}
                    </div>
                    <div className={styles.footer}>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={this.props.onClose}
                            disabled={busy}
                        >{intl.formatMessage(messages.cancel)}</Button>
                        {problem && (
                            <Button
                                type="button"
                                variant={canReconnect ? 'secondary' : 'primary'}
                                iconElem={Download}
                                disabled={busy}
                                onClick={this.handleDownloadEdits}
                            >
                                {intl.formatMessage(canReconnect ? messages.downloadOnly : messages.downloadEdits)}
                            </Button>
                        )}
                        {problem && problem !== 'storedUnavailable' && !canReconnect && saved?.id && (
                            <Button
                                variant="secondary"
                                iconElem={ExternalLink}
                                href={editorUrl({platformProject: saved.id})}
                                target="_blank"
                                rel="noopener noreferrer"
                            >{intl.formatMessage(messages.openSaved)}</Button>
                        )}
                        {canReconnect && (
                            <Button
                                type="button"
                                variant="primary"
                                iconElem={CloudUpload}
                                onClick={this.handleReconnect}
                                disabled={busy}
                            >{intl.formatMessage(messages.backupAndSave)}</Button>
                        )}
                        {!problem && (
                            <Button
                                type="button"
                                variant="primary"
                                iconElem={commit ? GitCommitHorizontal : CloudUpload}
                                onClick={commit ? this.handlePublish : this.handleSkipSave}
                                disabled={busy}
                            >
                                {intl.formatMessage(this.state.status ? messages.saving :
                                    commit ? messages.commitAndSave : messages.saveChanges)}
                            </Button>
                        )}
                    </div>
                </div>
            );
        }
        return (
            <div className={styles.root}>
                <div className={styles.body}>
                    {this.remixSource && this.remixSource.title && this.remixSource.owner ? (
                        <p className={styles.notice}>
                            {intl.formatMessage(messages.remixCredit, {
                                title: this.remixSource.title,
                                owner: this.remixSource.owner
                            })}
                        </p>
                    ) : null}
                    {this.scratchOrigin ? (
                        <p className={styles.notice}>
                            {intl.formatMessage(messages.scratchSource, {id: this.scratchOrigin})}
                        </p>
                    ) : null}
                    <label className={styles.label} htmlFor="mw-share-title">Title</label>
                    <input
                        id="mw-share-title"
                        className={styles.input}
                        value={this.state.title}
                        disabled={!!this.state.status}
                        maxLength={100}
                        onChange={this.handleTitleChange}
                    />

                    <div className={styles.label}>Thumbnail</div>
                    <div className={styles.thumbRow}>
                        {this.state.thumbnail ? (
                            <img
                                className={styles.thumb}
                                src={this.state.thumbnail}
                                alt="Project thumbnail"
                            />
                        ) : (
                            <div className={styles.thumbEmpty}>No preview</div>
                        )}
                        <div className={styles.thumbButtons}>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={this.handleRetake}
                                disabled={!!this.state.status}
                            >{intl.formatMessage(messages.useCurrentCanvas)}</Button>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => this.fileInput.current && this.fileInput.current.click()}
                                disabled={!!this.state.status}
                            >{intl.formatMessage(messages.uploadImage)}</Button>
                            <input
                                ref={this.fileInput}
                                className={styles.hiddenInput}
                                type="file"
                                disabled={!!this.state.status}
                                accept="image/*"
                                onChange={this.handleUpload}
                            />
                        </div>
                    </div>

                    {this.props.student ? null : (
                        <label className={styles.shareRow}>
                            <input
                                type="checkbox"
                                checked={this.state.share}
                                disabled={!!this.state.status}
                                onChange={this.handleShareChange}
                            />
                            <span>{intl.formatMessage(messages.shareToggle)}</span>
                        </label>
                    )}
                    {this.props.action === 'save' && this.state.share && !this.props.student ? (
                        <React.Fragment>
                            <div
                                className={styles.label}
                                id="mw-share-tags"
                            >{intl.formatMessage(messages.tagsLabel)}</div>
                            <div
                                className={styles.tags}
                                role="group"
                                aria-labelledby="mw-share-tags"
                            >
                                {SUGGESTED_TAGS.map(tag => (
                                    <button
                                        key={tag}
                                        type="button"
                                        className={styles.tag}
                                        aria-pressed={this.state.tags.includes(tag)}
                                        disabled={!!this.state.status}
                                        onClick={() => this.handleToggleTag(tag)}
                                    >{intl.formatMessage(tagMessages[tag])}</button>
                                ))}
                            </div>
                        </React.Fragment>
                    ) : null}
                    {this.state.share && !this.props.student ? this.renderAiQuestion() : null}
                    {this.state.notice ? (
                        <div className={styles.notice}>{this.state.notice}</div>
                    ) : null}
                    {this.renderStatus()}
                    {this.renderError()}
                </div>
                <div className={styles.footer}>
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={this.props.onClose}
                        disabled={!!this.state.status}
                    >{intl.formatMessage(messages.cancel)}</Button>
                    <Button
                        type="button"
                        variant="primary"
                        onClick={this.handlePublish}
                        disabled={!!this.state.status || !this.state.title.trim()}
                    >{this.state.status ? intl.formatMessage(messages.saving) : actionLabel}</Button>
                </div>
            </div>
        );
    }
}

ShareWindow.propTypes = {
    intl: PropTypes.shape({formatMessage: PropTypes.func.isRequired}).isRequired,
    vm: PropTypes.shape({
        saveProjectSb3: PropTypes.func,
        renderer: PropTypes.object
    }).isRequired,
    initialError: PropTypes.shape({
        code: PropTypes.string,
        message: PropTypes.string
    }),
    initialMessage: PropTypes.string,
    initialTitle: PropTypes.string,
    action: PropTypes.oneOf(['save', 'remix', 'update']),
    student: PropTypes.bool,
    onClose: PropTypes.func.isRequired,
    onReviewStorage: PropTypes.func.isRequired,
    onPublished: PropTypes.func.isRequired,
    onResult: PropTypes.func,
    onRegisterBusyCheck: PropTypes.func
};

ShareWindow.defaultProps = {
    action: 'save'
};

const actionAfterSignIn = async action => {
    const remembered = getRememberedPlatformProjectState();
    if (!remembered || !remembered.id) return 'save';
    try {
        const {project} = await getProject(remembered.id);
        const current = getRememberedPlatformProjectState();
        if (!current || String(current.id) !== String(remembered.id)) return action;
        rememberPlatformProject(project);
        return project.isOwner === false && !project.canSaveDirectly ? 'remix' : 'update';
    } catch (e) {
        return action;
    }
};

class ShareWindowSignIn extends React.Component {
    constructor (props) {
        super(props);
        this.handleSignIn = this.handleSignIn.bind(this);
        this.handleIdentity = this.handleIdentity.bind(this);
        const identity = getIdentityState();
        this.state = {
            identity,
            signedIn: props.student || isSignedIn(identity),
            action: props.action,
            refreshing: false,
            error: null
        };
    }
    componentDidMount () {
        this.unsubscribe = subscribeIdentity(this.handleIdentity);
        const status = this.state.identity && this.state.identity.status;
        if (!this.state.signedIn && (status === 'idle' || status === 'error')) {
            track('signin_prompt_shown', {variant: this.props.action === 'remix' ? 'remix' : 'save'});
        }
    }
    componentWillUnmount () {
        this.unmounted = true;
        if (this.unsubscribe) this.unsubscribe();
    }
    handleIdentity (identity) {
        if (this.unmounted) return;
        this.setState({identity});
        if (!this.state.signedIn && !this.state.refreshing && isSignedIn(identity)) {
            this.continueSignedIn();
        }
    }
    async continueSignedIn () {
        this.setState({refreshing: true, error: null});
        const action = await actionAfterSignIn(this.props.action);
        if (this.unmounted) return;
        this.setState({signedIn: true, refreshing: false, action});
    }
    async handleSignIn () {
        this.setState({error: null});
        try {
            await roturLogin();
        } catch (e) {
            if (!this.unmounted && !isSignedIn(getIdentityState())) {
                this.setState({error: friendlyError(e, this.props.intl.formatMessage(messages.signInFailed))});
            }
        }
    }
    render () {
        const {intl} = this.props;
        if (this.state.signedIn) {
            return (
                <ShareWindow
                    {...this.props}
                    action={this.state.action}
                    student={this.props.student || isStudentSession()}
                />
            );
        }
        const status = this.state.identity && this.state.identity.status;
        const busy = this.state.refreshing || status === 'restoring' || status === 'logging-in';
        const source = this.props.action === 'remix' ? getRememberedPlatformProjectState() : null;
        return (
            <div className={styles.root}>
                <div className={styles.body}>
                    <p className={styles.doneMessage}>
                        {intl.formatMessage(this.props.action === 'remix' ? messages.signInRemix : messages.signInSave)}
                    </p>
                    {source && source.title && source.owner ? (
                        <p className={styles.notice}>
                            {intl.formatMessage(messages.remixCredit, {title: source.title, owner: source.owner})}
                        </p>
                    ) : null}
                    <p className={styles.notice}>{intl.formatMessage(messages.signInRotur)}</p>
                    {this.state.error ? <div className={styles.error}>{this.state.error}</div> : null}
                </div>
                <div className={styles.footer}>
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={this.props.onClose}
                    >{intl.formatMessage(messages.cancel)}</Button>
                    <Button
                        type="button"
                        variant="primary"
                        onClick={this.handleSignIn}
                        disabled={busy}
                    >{intl.formatMessage(busy ? messages.checkingAccount : messages.signIn)}</Button>
                </div>
            </div>
        );
    }
}

ShareWindowSignIn.propTypes = {
    intl: PropTypes.shape({formatMessage: PropTypes.func.isRequired}).isRequired,
    action: PropTypes.oneOf(['save', 'remix', 'update']),
    student: PropTypes.bool,
    onClose: PropTypes.func.isRequired
};

ShareWindowSignIn.defaultProps = {
    action: 'save'
};

export {ShareWindow, ShareWindowSignIn, remixTitle};
export default injectIntl(ShareWindowSignIn);
