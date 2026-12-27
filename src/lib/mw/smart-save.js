import {savedCloudOf} from '../../modules/cloud-server';
import {projectSession} from '../../modules/project-session';
import {withHistoryWorkspace} from '../../modules/project-history';
import {guardSavedCallback} from './save-guard.js';
import {isProjectOperationActive, isProjectOperationActiveError, withProjectOperation} from '../project-operation.js';
import {isStayedInProjectError, lockedGuest} from '../locked-editor.js';
import openMistWarpShareWindow from './open-mw-share-window.js';
import {getRememberedPlatformProjectState, publishToMistWarp} from '../community/publish.js';
import {request} from '../community/api.js';
import communityEnabled from '../community/enabled.js';
import downloadBlob from '../utils/download-blob';
import {createMwp} from '../git/mwp.js';
import {projectFilename} from '../utils/safe-filename.js';
import {setSaveFeedback} from './save-feedback.js';
import {trackDaily} from '../../community/analytics.js';
import {reportActionableError} from '../error-reporter.js';

let agreementConfirmed = false;

const agreementAccepted = async () => {
    if (agreementConfirmed) return true;
    try {
        const {agreement} = await request('/agreement');
        const accepted = !(agreement.version > 0 && !agreement.accepted);
        // eslint-disable-next-line require-atomic-updates
        if (accepted) agreementConfirmed = true;
        return accepted;
    } catch (e) {
        return false;
    }
};

// Ctrl+S / save button. Saving never creates a version: it uploads the
// current worktree snapshot and leaves the edits as uncommitted changes.
// Own project already on MistWarp -> upload silently. Someone else's
// project -> the window (remix makes a copy). Not on MistWarp yet, or
// someone else's project that can't be remixed -> download the native
// .mwp. The window only reappears for an update when a
// new upload agreement needs accepting, or the silent upload fails.
// Commits happen explicitly from the save window or Project history.
// Pressing save again while a save (or any other project operation) is still
// running is ignored and resolves false; the first save reports its outcome.
const savesInFlight = new WeakSet();
const runSmartSave = async ({vm, title, onSaved}) => {
    const onSavedIfCurrent = guardSavedCallback(vm, onSaved);
    const platform = communityEnabled ? getRememberedPlatformProjectState() : null;
    // Someone else's project that can't be remixed either: the only way to
    // keep the work is a copy on this computer, same as a project not on MistWarp.
    const readOnly = platform && platform.isOwner === false && !platform.canSaveDirectly &&
        platform.canRemix === false;

    if (!platform || readOnly) {
        setSaveFeedback(vm, 'downloading');
        let blob;
        try {
            ({blob} = await withProjectOperation(vm, ({fromBackup} = {}) =>
                withHistoryWorkspace(() => createMwp({
                    vm,
                    fromBackup,
                    message: 'Save MistWarp project',
                    commitChanges: false,
                    compact: true,
                    savedCloud: savedCloudOf(vm)
                })), {manualSave: true}));
        } catch (e) {
            if (isProjectOperationActiveError(e) || isStayedInProjectError(e) ||
                (e.name === 'AbortError' && e.code === 'history_unavailable')) {
                // Another operation started first; nothing was attempted.
                setSaveFeedback(vm, null);
                return false;
            }
            setSaveFeedback(vm, 'downloadFailed');
            reportActionableError(e, {context: 'save-download'});
            throw e;
        }
        downloadBlob(projectFilename(title, 'project', 'mwp'), blob);
        setSaveFeedback(vm, 'downloaded');
        trackDaily('project_saved', {variant: 'download'});
        onSavedIfCurrent();
        return true;
    }

    if (platform.isOwner === false && !platform.canSaveDirectly) {
        openMistWarpShareWindow({vm, initialTitle: title, action: 'remix', onPublished: onSavedIfCurrent});
        return false;
    }

    if (projectSession(vm).historyHydration?.replaceHistory || !(await agreementAccepted())) {
        openMistWarpShareWindow({vm, initialTitle: title, action: 'update', onPublished: onSavedIfCurrent});
        return false;
    }

    try {
        onSavedIfCurrent(await publishToMistWarp({
            vm, title: null, updateOnly: true, commitChanges: false, manualSave: true
        }));
        return true;
    } catch (e) {
        // An autosave or other operation won the race: not a failure to report.
        if (isProjectOperationActiveError(e) || isStayedInProjectError(e)) return false;
        if (e && e.code === 'agreement_required') agreementConfirmed = false;
        openMistWarpShareWindow({
            vm,
            initialTitle: title,
            initialError: e,
            action: 'update',
            onPublished: onSavedIfCurrent
        });
        return false;
    }
};

const EXPLICIT_SAVE_EVENT = 'mw:explicit-save';

const smartSave = async ({vm, title, onSaved = () => {}}) => {
    if (lockedGuest()) {
        lockedGuest().command('save');
        return false;
    }
    if (vm && (savesInFlight.has(vm) || isProjectOperationActive(vm))) return false;
    if (vm) savesInFlight.add(vm);
    try {
        const saved = await runSmartSave({vm, title, onSaved});
        if (saved && typeof window !== 'undefined' && typeof CustomEvent === 'function') {
            window.dispatchEvent(new CustomEvent(EXPLICIT_SAVE_EVENT, {detail: {vm}}));
        }
        return saved;
    } finally {
        if (vm) savesInFlight.delete(vm);
    }
};

export {
    EXPLICIT_SAVE_EVENT,
    guardSavedCallback
};

export default smartSave;
