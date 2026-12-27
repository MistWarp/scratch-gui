import {withProjectReplacement} from '../lib/project-replacement.js';
import {isProjectOperationActive, projectRevision, withProjectOperation} from '../lib/project-operation.js';
import {getRememberedPlatformProjectState, publishToMistWarp, startProjectHistory} from '../lib/community/publish.js';
import communityEnabled from '../lib/community/enabled.js';
import openMistWarpShareWindow from '../lib/mw/open-mw-share-window.js';
import smartSave, {guardSavedCallback} from '../lib/mw/smart-save.js';
import {setProjectChanged, setProjectUnchanged} from '../reducers/project-changed.js';
import {availableBranchName, withHistoryWorkspace} from '../modules/project-history';
import {detachWorkspace, withForeignProject} from '../lib/workspace-state.js';
import PropTypes from 'prop-types';
import React from 'react';
import bindAll from 'lodash.bindall';
import {connect} from 'react-redux';
import VM from 'scratch-vm';

import GitModalComponent from '../components/mw-git-modal/git-modal.jsx';
import {closeGitModal, openSimpleDialog} from '../reducers/modals.js';

import downloadBlob from '../lib/utils/download-blob.js';
import {makePortable} from '../lib/saved-sounds.js';
import log from '../lib/utils/log.js';
import RestorePointAPI from '../lib/api/restore-points.js';

import {
    getDefaultAuthor,
    getRepoChanges,
    getFs,
    REPO_DIR,
    initRepo,
    createBranch,
    checkoutBranchAndRestore,
    restoreCommitChanges,
    readSnapshotAtCommit,
    deleteRepo,
    deleteBranch,
    commitProject,
    mergeBranchesPreview,
    mergeBranchesApply,
    restoreProjectFromCurrentRef,
    addRemote,
    removeRemote,
    push,
    cloneRepo,
    cloneRepoFromArchive,
    cloneRepoFromHistory,
    repoHasFractch,
    writeReadme,
    computeCommitGraph
} from '../lib/git/browser-git.js';
import {inspectHistoryCommit, inspectHistoryWorktree} from '../lib/git/mwp.js';
import {buildSb3FromFractchTree} from '../lib/git/fractch-tree.js';
import {
    connectGit as connectRoturGit,
    disconnectGit as disconnectRoturGit,
    getGitUsername as getRoturGitUsername,
    onGitConnectionChange as onRoturGitConnectionChange,
    getRemoteUrl as getRoturRemoteUrl,
    downloadArchive as downloadRoturArchive,
    isRoturGitUrl,
    parseRepoUrl as parseRoturRepoUrl
} from '../lib/rotur/git-api.js';
import {
    getFileContentAtCommit,
    computeLineDiff
} from '../lib/git/git-diff.js';
import {TOKEN_KEY, authForRemoteUrl} from '../lib/git/sync-remotes.js';
import {getState as getIdentity} from '../lib/rotur/identity.js';
import {isStudentSession} from '../lib/rotur/student-flag.js';
import {
    ensureProjectHistoryHydrated,
    getProjectHistoryState,
    isProjectHistoryHydrated,
    preloadProjectHistory,
    subscribeProjectHistory
} from '../lib/git/project-history.js';
import {keepingCloudIdentity} from '../modules/cloud-server';
import {local} from '../modules/storage';
import {projectSession} from '../modules/project-session';

const DEFAULT_BRANCH_KEY = 'mw:git-default-branch';
const AUTO_COMMIT_KEY = 'mw:git-autocommit';

const readLocal = (key, fallback) => local.readString(key) ?? fallback;
const writeLocal = (key, value) => local.writeString(key, value);

const isDiffable = filepath => /\.(fractch|svg|json|txt|md)$/i.test(filepath || '');

// Cheap content signature so a live-refreshing diff only re-renders when it changed.
const diffSignature = diff => (diff && Array.isArray(diff.hunks) ? JSON.stringify(diff.hunks) : '');

export const loadClonedProject = async (vm, projectTitle, {backedUp = false} = {}) => {
    if (!(await repoHasFractch())) {
        await deleteRepo();
        throw new Error('That repository is not a fractch project (no .fractch files found).');
    }

    const fs = getFs();
    const pfs = fs.promises;
    const bytes = await buildSb3FromFractchTree({fs: pfs, dir: REPO_DIR});
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

    if (!backedUp) await RestorePointAPI.createSafetyRestorePoint(vm, projectTitle);
    vm.quit();
    await withForeignProject(vm, () =>
        vm.loadProject(buffer, {skipGitImport: true, mwPreserveProjectSource: true}));
    try {
        vm.renderer?.draw();
    } catch (error) {
        log.warn('Could not redraw the cloned project:', error);
    }
};

const HISTORY_PAGE = 50;

const palette = [
    '#4db6ac', '#9575cd', '#64b5f6',
    '#f06292', '#ba68c8', '#4fc3f7',
    '#81c784', '#ffb74d', '#e57373'
];

const stateFromHistory = (data, currentState = {}) => {
    const status = data && data.status ? data.status : {};
    const graph = data && data.graph ? data.graph : {branches: [], nodes: [], branchLogs: []};
    const moved = status.currentBranch !== currentState.currentBranch ||
        status.commits?.[0]?.oid !== currentState.commits?.[0]?.oid;
    const hasCommits = Array.isArray(status.commits) && status.commits.length > 0;
    const branchColors = {};
    (graph.branches || []).forEach((branch, index) => {
        branchColors[branch] = palette[index % palette.length];
    });
    const remotes = Array.isArray(data && data.remotes) ? data.remotes : [];
    return {
        ...(moved ? {
            historySelection: null,
            historyDetail: null,
            mergeSourceBranch: '',
            mergeConflicts: [],
            mergePreview: null,
            mergeResolutions: {}
        } : {}),
        initialized: Boolean(status.initialized) && hasCommits,
        currentBranch: status.currentBranch || null,
        branches: status.branches || [],
        commits: status.commits || [],
        graphBranches: graph.branches || [],
        graphNodes: graph.nodes || [],
        graphBranchLogs: graph.branchLogs || [],
        branchColors,
        historyDepth: HISTORY_PAGE,
        changes: status.changes || [],
        remotes,
        readmeContent: currentState.readmeDirty ? currentState.readmeContent : ((data && data.readme) || ''),
        pushed: moved ? null : currentState.pushed
    };
};

export class TWGitModal extends React.Component {
    constructor (props) {
        super(props);

        const author = getDefaultAuthor();
        const historyState = getProjectHistoryState();
        const preloaded = historyState.phase === 'ready' ? stateFromHistory(historyState.data) : {};

        this.state = {
            busy: historyState.phase === 'loading',
            busyMessage: historyState.phase === 'loading' ? 'Loading project history…' : null,
            busyProgress: null,
            error: null,
            initialized: preloaded.initialized || false,
            currentBranch: preloaded.currentBranch || null,
            branches: preloaded.branches || [],
            commits: preloaded.commits || [],
            graphBranches: preloaded.graphBranches || [],
            graphNodes: preloaded.graphNodes || [],
            graphBranchLogs: preloaded.graphBranchLogs || [],
            branchColors: preloaded.branchColors || {},
            commitMessage: '',
            authorName: props.roturUsername || author.name,
            authorEmail: author.email,
            newBranchName: '',
            mergePreview: null,
            mergeSourceBranch: '',
            mergeConflicts: [],
            mergeResolutions: {},
            changes: preloaded.changes || [],
            // Remotes
            remotes: preloaded.remotes || [],
            newRemoteName: 'origin',
            newRemoteUrl: '',
            pushed: null,
            remoteToken: readLocal(TOKEN_KEY, ''),
            // Clone
            cloneUrl: '',
            historyFailed: false,
            // Readme
            readmeContent: preloaded.readmeContent || '',
            readmeDirty: false,
            // Diff
            diffLoading: false,
            diffFilepath: null,
            diffData: null,
            diffContext: null,
            historyDepth: HISTORY_PAGE,
            historySelection: null,
            historyDetail: null,
            // Settings
            defaultBranch: readLocal(DEFAULT_BRANCH_KEY, 'main'),
            autoCommit: readLocal(AUTO_COMMIT_KEY, 'false') === 'true',
            // Rotur Git
            roturGitUsername: getRoturGitUsername(),
            roturGitConnecting: false,
            roturGitCode: null
        };

        this._lastProgressUpdate = 0;

        this._pollTimer = null;
        this._pollPromise = null;
        this._openDiffSig = null;
        this._roturGitSignIn = null;

        bindAll(this, [
            'refresh',
            'ensureLocalHistory',
            'handleSelectHistoryCommit',
            'handleSelectHistoryWorktree',
            'handleChangeHistoryBase',
            'handleLoadMoreHistory',
            'handleHistoryState',
            'pollChanges',
            'computeWorkingDiff',
            'handleProjectChanged',
            'handleRefresh',
            'handleInit',
            'handleClone',
            'handleChangeCloneUrl',
            'handleCommit',
            'handleSave',
            'handleUndoCommit',
            'handleCheckoutBranch',
            'handleCreateBranch',
            'handleRestoreCommit',
            'handleDownloadCommit',
            'handleDeleteRepo',
            'handleDeleteBranch',
            'handleClose',
            'handleChangeCommitMessage',
            'handleChangeAuthorName',
            'handleChangeAuthorEmail',
            'handleChangeNewBranchName',
            'handleGitProgress',
            'handleChangeMergeSourceBranch',
            'handlePreviewMerge',
            'handleSetMergeResolution',
            'handleApplyMerge',
            'handleDiffChangedFile',
            'handleClearDiff',
            'handleChangeNewRemoteName',
            'handleChangeNewRemoteUrl',
            'handleChangeRemoteToken',
            'handleAddRemote',
            'handleRemoveRemote',
            'handlePush',
            'handleChangeDefaultBranch',
            'handleToggleAutoCommit',
            'handleChangeReadme',
            'handleSaveReadme',
            'handleRoturGitChange',
            'handleRoturConnect',
            'handleRoturCancelConnect',
            'handleRoturDisconnect'
        ]);
        this.confirmingAction = false;
        const replacements = {
            handleClone: [
                'Open cloned project in a new workspace',
                'Clone into new workspace',
                'The clone replaces the editor contents and local history. Your saved MistWarp project stays unchanged.'
            ],
            handleUndoCommit: [
                'Undo the latest commit',
                'Back up and undo commit',
                'This loads the previous version and records a new undo commit. Uncommitted edits leave the editor.'
            ],
            handleCheckoutBranch: [
                'Switch branches',
                'Back up and switch',
                'Your uncommitted edits will stay in the backup. The editor will load the selected branch.'
            ],
            handleRestoreCommit: [
                'Restore this version',
                'Back up and restore',
                'This loads the selected version as edits on your current branch. All commits stay in history.'
            ],
            handleDeleteRepo: [
                'Delete local project history',
                'Delete local history',
                'This removes all local commits, branches and connections. Your editor code and the ' +
                    'saved MistWarp project remain. Download an MWP first to keep local history.'
            ],
            handleDeleteBranch: [
                'Delete this branch',
                'Delete branch',
                'Only merged branches can be removed. Save the project to keep this change.'
            ],
            handleApplyMerge: [
                'Apply this merge',
                'Back up and apply merge',
                'The editor will load the merged project. Save it to keep the merge.'
            ]
        };
        for (const [method, [title, action, message]] of Object.entries(replacements)) {
            const perform = this[method];
            this[method] = async (...args) => {
                if (this.state.busy || this.confirmingAction) return false;
                // React releases synthetic event fields before the dialog resolves.
                args = args.map(arg => (arg && (arg.currentTarget || arg.target) ? {
                    currentTarget: {dataset: {...arg.currentTarget?.dataset}, value: arg.currentTarget?.value},
                    target: {value: arg.target?.value}
                } : arg));
                if (method === 'handleClone' && !this.state.cloneUrl.trim()) return false;
                if (method === 'handleCheckoutBranch' &&
                    args[0]?.currentTarget?.value === this.state.currentBranch) return false;
                this.confirmingAction = true;
                try {
                    const vm = this.props.vm;
                    let cleanSwitch = false;
                    if (method === 'handleCheckoutBranch' && this.state.changes?.length === 0) {
                        await this.waitForPollIdle();
                        await this.ensureLocalHistory();
                        const before = projectRevision(vm);
                        cleanSwitch = !(await getRepoChanges(vm)).length && before === projectRevision(vm);
                        if (!this._isMounted) return false;
                    }
                    const accepted = cleanSwitch || await new Promise(resolve => this.props.openSimpleDialog({
                        type: 'confirm',
                        title,
                        message,
                        choices: [{value: 'continue', label: action}],
                        onOk: () => resolve(true),
                        onCancel: () => resolve(false)
                    }));
                    if (!accepted || !this._isMounted) return false;
                    await withProjectReplacement(this.props.vm, this.props.projectTitle || 'Before history change',
                        () => perform(...args));
                    if (method !== 'handleClone') {
                        projectSession(this.props.vm).pendingDiskOverwrite = true;
                        this.props.onProjectChanged?.();
                    }
                    return true;
                } catch (error) {
                    this.setStateIfMounted({error: error.message});
                    return false;
                } finally {
                    this.confirmingAction = false;
                }
            };
        }
    }

    componentDidMount () {
        this._isMounted = true;
        this._unsubscribeHistory = subscribeProjectHistory(this.handleHistoryState);
        this._unsubscribeRoturGit = onRoturGitConnectionChange(this.handleRoturGitChange);
        const historyState = getProjectHistoryState();
        if (historyState.phase !== 'loading') this.refresh();
        // Re-check working changes only when the VM reports an actual project
        // edit, debounced so a burst of edits triggers a single re-serialization.
        if (this.props.vm && typeof this.props.vm.on === 'function') {
            this.props.vm.on('PROJECT_CHANGED', this.handleProjectChanged);
        }
    }

    componentDidUpdate (prevProps, prevState) {
        if (prevState.busy && !this.state.busy && this._worktreePending) {
            this._worktreePending = false;
            this.selectHistory({...this.state.historySelection});
            return;
        }
        this.ensureHistorySelection();
    }

    componentWillUnmount () {
        this._isMounted = false;
        if (this._unsubscribeHistory) this._unsubscribeHistory();
        if (this._unsubscribeRoturGit) this._unsubscribeRoturGit();
        if (this._roturGitSignIn) this._roturGitSignIn.cancel();
        if (this.props.vm && typeof this.props.vm.off === 'function') {
            this.props.vm.off('PROJECT_CHANGED', this.handleProjectChanged);
        }
        if (this._pollTimer) {
            clearTimeout(this._pollTimer);
            this._pollTimer = null;
        }
    }

    setStateIfMounted (state, callback) {
        if (this._isMounted) this.setState(state, callback);
    }

    handleHistoryState (historyState) {
        if (historyState.phase === 'loading') {
            this.setStateIfMounted({busy: true, busyMessage: 'Loading project history…', error: null});
        } else if (historyState.phase === 'ready') {
            if (historyState.data.remote && historyState.data.hasWorkspace && !this._refreshing) {
                this.refresh();
                return;
            }
            this._historyToken = null;
            this.setStateIfMounted(current => ({
                ...stateFromHistory(historyState.data, current),
                historyFailed: false,
                busy: false,
                busyMessage: null,
                busyProgress: null,
                error: null
            }));
        } else if (historyState.phase === 'error') {
            this.setStateIfMounted({
                historyFailed: true,
                busy: false,
                busyMessage: null,
                error: historyState.error && historyState.error.message ?
                    historyState.error.message : 'Could not load project history'
            });
        }
    }

    handleProjectChanged () {
        if (this._pollTimer) clearTimeout(this._pollTimer);
        this._pollTimer = setTimeout(this.pollChanges, 700);
    }

    pollChanges () {
        // Skip while another operation is running, before init, or if a poll is
        // still in flight (computing status re-serializes the project).
        if (!this._isMounted || !this.state.initialized || !isProjectHistoryHydrated(this.props.vm)) return;
        if (this._pollPromise || this.state.busy || isProjectOperationActive(this.props.vm)) {
            this.handleProjectChanged();
            return;
        }
        this._pollPromise = this.runPoll().finally(() => {
            this._pollPromise = null;
        });
    }

    async waitForPollIdle () {
        while (this._pollPromise) {
            try {
                await this._pollPromise;
            } catch (e) {
                break;
            }
        }
    }

    ensureLocalHistory () {
        return ensureProjectHistoryHydrated(this.props.vm);
    }

    ensureHistorySelection () {
        if (!this.state.initialized || this.state.busy) return;
        const selection = this.state.historySelection;
        const nodes = this.state.graphNodes || [];
        const hasChanges = Array.isArray(this.state.changes) && this.state.changes.length > 0;
        const head = this.state.graphBranchLogs.find(logEntry =>
            logEntry.branch === this.state.currentBranch)?.oids?.[0];
        const preferred = hasChanges ? {kind: 'worktree'} :
            (nodes.length ? {kind: 'commit', oid: head || nodes[0].oid, base: null} : null);
        const stillThere = selection && (selection.kind === 'worktree' ? hasChanges :
            nodes.some(node => node.oid === selection.oid));
        const samePlace = (a, b) => Boolean(a && b) && a.kind === b.kind && a.oid === b.oid;
        if (stillThere && !(selection.auto && preferred && !samePlace(selection, preferred))) {
            if (!this._historyToken) this.selectHistory(selection);
            return;
        }
        if (preferred) this.selectHistory({...preferred, auto: true});
        else if (selection) this.setState({historySelection: null, historyDetail: null});
    }

    async selectHistory (selection) {
        const token = {};
        this._historyToken = token;
        const isCurrent = () => this._historyToken === token;
        this.setStateIfMounted({historySelection: selection, historyDetail: {status: 'loading'}});
        try {
            await this.ensureLocalHistory();
            let data;
            if (selection.kind === 'worktree') {
                await this.waitForPollIdle();
                if (this.state.busy) {
                    this._worktreePending = true;
                    return;
                }
                const run = inspectHistoryWorktree({vm: this.props.vm, isCurrent});
                const guarded = run.catch(() => null);
                this._pollPromise = guarded;
                guarded.then(() => {
                    if (this._pollPromise === guarded) this._pollPromise = null;
                });
                data = await run;
            } else {
                data = await inspectHistoryCommit({oid: selection.oid, baseOid: selection.base || null, isCurrent});
            }
            if (!isCurrent() || !data) return;
            this.setStateIfMounted({historyDetail: {status: 'ready', data}});
        } catch (err) {
            if (this._historyToken !== token) return;
            log.warn('Could not inspect history:', err);
            this.setStateIfMounted({
                historyDetail: {status: 'error', error: err && err.message ? err.message : String(err)}
            });
        }
    }

    handleSelectHistoryCommit (event) {
        const oid = typeof event === 'string' ? event : event?.currentTarget?.dataset.oid;
        if (oid) this.selectHistory({kind: 'commit', oid, base: null});
    }

    handleSelectHistoryWorktree () {
        this.selectHistory({kind: 'worktree'});
    }

    handleChangeHistoryBase (base) {
        const selection = this.state.historySelection;
        if (!selection || selection.kind !== 'commit') return;
        this.selectHistory({...selection, base: base || null});
    }

    async handleLoadMoreHistory () {
        const depth = this.state.historyDepth + HISTORY_PAGE;
        try {
            await this.ensureLocalHistory();
            const graph = await computeCommitGraph({depth});
            this.setStateIfMounted({
                historyDepth: depth,
                graphBranches: graph.branches || [],
                graphNodes: graph.nodes || [],
                graphBranchLogs: graph.branchLogs || []
            });
        } catch (err) {
            this.setStateIfMounted({error: err && err.message ? err.message : String(err)});
        }
    }

    async runPoll () {
        try {
            const changes = await getRepoChanges(this.props.vm);
            const prev = this.state.changes || [];
            const changed = prev.length !== changes.length ||
                changes.some((c, i) => !prev[i] ||
                    prev[i].filepath !== c.filepath ||
                    prev[i].description !== c.description);
            if (changed) {
                this.setStateIfMounted({changes});
            }
            const selection = this.state.historySelection;
            const detail = this.state.historyDetail;
            if (changes.length && selection && selection.kind === 'worktree' &&
                detail && detail.status === 'ready') {
                const token = this._historyToken;
                const data = await inspectHistoryWorktree({
                    vm: this.props.vm,
                    status: changes,
                    isCurrent: () => this._historyToken === token
                });
                if (data && this._historyToken === token) {
                    this.setStateIfMounted({historyDetail: {status: 'ready', data}});
                }
            }
            // Keep an open working-tree diff in sync with live edits, swapping the
            // content in place (no loading flash) and only when it actually changed.
            if (this.state.diffContext === 'working' && this.state.diffFilepath && !this.state.diffLoading) {
                try {
                    const diff = await this.computeWorkingDiff(this.state.diffFilepath);
                    const sig = diffSignature(diff);
                    if (sig !== this._openDiffSig) {
                        this._openDiffSig = sig;
                        this.setStateIfMounted({diffData: diff});
                    }
                } catch (e) {
                    // ignore: the manual diff path still works
                }
            }
        } catch (e) {
            // silent: polling should never surface transient errors
        }
    }

    handleGitProgress (progress) {
        if (!progress || !this.state.busy) return;

        const now = Date.now();
        if (now - this._lastProgressUpdate < 100) return;
        this._lastProgressUpdate = now;

        const completed = typeof progress.completed === 'number' ? progress.completed : null;
        const total = typeof progress.total === 'number' ? progress.total : null;
        const ratio = completed !== null && total && total > 0 ? Math.max(0, Math.min(1, completed / total)) : null;

        let message = progress.message || 'Working…';
        if (ratio !== null) {
            message = `${message} ${Math.round(ratio * 100)}%`;
        } else if (completed !== null && completed > 0) {
            message = `${message} (${completed})`;
        }

        this.setStateIfMounted({
            busyMessage: message,
            busyProgress: ratio
        });
    }

    async refresh () {
        if (this._refreshing) return;
        this._refreshing = true;
        this.setStateIfMounted({busy: true, busyMessage: 'Refreshing…', busyProgress: null, error: null});
        try {
            await this.waitForPollIdle();
            await this.ensureLocalHistory();
            await preloadProjectHistory(this.props.vm, {force: true});
        } catch (err) {
            this.setStateIfMounted({historyFailed: true, error: err && err.message ? err.message : String(err)});
        } finally {
            this._refreshing = false;
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    handleRefresh () {
        this.refresh();
    }

    async handleInit () {
        this.setStateIfMounted({busy: true, busyMessage: 'Initializing repository…', busyProgress: 0, error: null});
        try {
            await this.waitForPollIdle();
            const vm = this.props.vm;
            const initialize = () => withHistoryWorkspace(() => initRepo({
                vm,
                defaultBranch: this.state.defaultBranch || 'main',
                onProgress: this.handleGitProgress
            }));
            await withProjectOperation(vm, () => startProjectHistory(vm, initialize));
            await this.refresh();
        } catch (err) {
            this.setStateIfMounted({error: err && err.message ? err.message : String(err)});
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    handleChangeCloneUrl (e) {
        this.setStateIfMounted({cloneUrl: e.target.value});
    }

    async handleClone () {
        const url = (this.state.cloneUrl || '').trim();
        if (!url) {
            this.setStateIfMounted({error: 'Enter a git URL to clone'});
            return;
        }
        const token = this.state.remoteToken;
        const username = (this.state.authorName || '').trim();
        this.setStateIfMounted({busy: true, busyMessage: 'Cloning…', busyProgress: null, error: null});
        let cloneNotice = null;
        try {
            await this.waitForPollIdle();
            if (isRoturGitUrl(url)) {
                cloneNotice = await this.cloneRoturRepoUrl(url);
            } else {
                const cloneOpts = {url, onProgress: this.handleGitProgress};
                if (token) {
                    cloneOpts.onAuth = () => (username ?
                        {username, password: token} :
                        {username: token, password: token});
                }
                await cloneRepo(cloneOpts);
            }
            await this.loadProjectFromClonedRepo();
            detachWorkspace(this.props.vm);
            this.setStateIfMounted({cloneUrl: ''});
            await this.refresh();
            // The notice is set after refresh, which clears the error field.
            if (cloneNotice) {
                this.setStateIfMounted({error: cloneNotice});
            }
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    // Rotur Git blocks its Git endpoints from the browser, so its repos are
    // rebuilt from the REST API's object database instead of a real clone.
    // Returns a notice when the clone had to fall back, so it can be shown once
    // the refresh has finished clearing the error field.
    async cloneRoturRepoUrl (url) {
        const parsed = parseRoturRepoUrl(url);
        if (!parsed) {
            throw new Error('Enter a repo as owner/name or a git.rotur.dev URL');
        }
        const remoteUrl = getRoturRemoteUrl(parsed.owner, parsed.name);
        try {
            await cloneRepoFromHistory({
                url: remoteUrl,
                owner: parsed.owner,
                name: parsed.name,
                onProgress: this.handleGitProgress
            });
            return null;
        } catch (historyError) {
            // Fall back to a branch snapshot so the repository still opens.
            const {bytes, branch} = await downloadRoturArchive(parsed.owner, parsed.name);
            await cloneRepoFromArchive({
                url: remoteUrl,
                bytes,
                branch,
                author: {name: this.state.authorName || 'User', email: this.state.authorEmail || 'user@example.com'},
                onProgress: this.handleGitProgress
            });
            return `${historyError.message} Opened the latest version only.`;
        }
    }

    loadProjectFromClonedRepo () {
        return loadClonedProject(this.props.vm, this.props.projectTitle, {backedUp: true});
    }

    canCommitToCloud () {
        const project = communityEnabled && getRememberedPlatformProjectState();
        return Boolean(project?.id && (project.isOwner || project.canSaveDirectly) &&
            !projectSession(this.props.vm).historyHydration?.replaceHistory);
    }

    async handleSave () {
        if (this.state.busy || isProjectOperationActive(this.props.vm)) return;
        this.setStateIfMounted({busy: true, busyMessage: 'Saving…', error: null});
        try {
            await this.waitForPollIdle();
            await smartSave({
                vm: this.props.vm,
                title: this.props.projectTitle,
                onSaved: this.props.onProjectUnchanged || (() => {})
            });
        } catch (error) {
            this.setStateIfMounted({error: error.message});
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null});
        }
    }

    async handleCommit () {
        const message = this.state.commitMessage.trim();
        const vm = this.props.vm;
        if (!message || this.state.busy || isProjectOperationActive(vm)) return;
        const cloud = this.canCommitToCloud();
        const saved = guardSavedCallback(vm, result => {
            this.props.onProjectUnchanged?.();
            this.setStateIfMounted({
                commitMessage: '',
                error: result?.remoteWarnings?.length ? 'Saved to MistWarp. A Git connection could not sync.' : null
            });
        });
        this.setStateIfMounted({busy: true, busyMessage: 'Committing…', busyProgress: null, error: null});
        try {
            await this.waitForPollIdle();
            if (cloud) {
                const result = await publishToMistWarp({
                    vm, title: null, changeMessage: message, commitChanges: true, updateOnly: true, allowLoss: false
                });
                saved(result);
            } else {
                await withProjectOperation(vm, async () => {
                    await this.ensureLocalHistory();
                    await withHistoryWorkspace(() => commitProject({
                        vm,
                        message,
                        author: {
                            name: this.state.authorName || 'User',
                            email: this.state.authorEmail || 'user@example.com'
                        },
                        onProgress: this.handleGitProgress
                    }));
                });
                this.props.onProjectChanged?.();
                this.setStateIfMounted({commitMessage: '', diffData: null, diffFilepath: null});
                await this.refresh();
            }
        } catch (err) {
            if (cloud && err.code !== 'no_changes') {
                openMistWarpShareWindow({
                    vm,
                    action: 'update',
                    initialTitle: this.props.projectTitle,
                    initialMessage: message,
                    initialError: err,
                    onPublished: saved
                });
            } else {
                this.setStateIfMounted({error: err && err.message ? err.message : String(err)});
            }
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    async handleUndoCommit () {
        if (!this.state.initialized) return;
        if (!this.state.currentBranch) {
            this.setStateIfMounted({error: 'Cannot undo commit while detached. Check out a branch first.'});
            return;
        }

        if (!Array.isArray(this.state.commits) || this.state.commits.length < 2) {
            this.setStateIfMounted({error: 'No previous commit to undo to.'});
            return;
        }

        const head = this.state.commits[0];
        const previous = this.state.commits[1];

        this.setStateIfMounted({busy: true, busyMessage: 'Undoing commit…', busyProgress: null, error: null});
        try {
            await this.waitForPollIdle();
            await this.ensureLocalHistory();
            const snapshot = await readSnapshotAtCommit(previous.oid);
            this.props.vm.quit();
            await keepingCloudIdentity(this.props.vm, () =>
                this.props.vm.loadProject(snapshot, {skipGitImport: true, mwPreserveProjectSource: true}));

            const headLine = head && head.commit && head.commit.message ? head.commit.message.split('\n')[0] : '';
            const undoMessage = `Undo: ${headLine || head.oid.slice(0, 7)}`;

            await commitProject({
                vm: this.props.vm,
                message: undoMessage,
                author: {
                    name: this.state.authorName || 'User',
                    email: this.state.authorEmail || 'user@example.com'
                },
                onProgress: this.handleGitProgress
            });

            await this.refresh();
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    async handleCreateBranch () {
        const ref = this.state.newBranchName.trim();
        if (!availableBranchName(ref, this.state.branches)) {
            this.setStateIfMounted({error: 'Choose a unique branch name without spaces.'});
            return;
        }

        this.setStateIfMounted({busy: true, busyMessage: 'Creating branch…', busyProgress: null, error: null});
        try {
            await this.waitForPollIdle();
            await withProjectOperation(this.props.vm, async () => {
                await this.ensureLocalHistory();
                await withHistoryWorkspace(() => createBranch({ref, checkout: true}));
            });
            projectSession(this.props.vm).pendingDiskOverwrite = true;
            this.props.onProjectChanged?.();
            this.setStateIfMounted({newBranchName: ''});
            await this.refresh();
        } catch (err) {
            this.setStateIfMounted({error: err && err.message ? err.message : String(err)});
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    async handleCheckoutBranch (e) {
        const ref = e?.currentTarget?.value || e?.target?.value;
        if (!ref) return;

        this.setStateIfMounted({busy: true, busyMessage: 'Checking out branch…', busyProgress: null, error: null});
        try {
            await this.waitForPollIdle();
            await this.ensureLocalHistory();
            await checkoutBranchAndRestore({vm: this.props.vm, ref});
            await this.refresh();
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    async handleRestoreCommit (e) {
        const oid = e && e.currentTarget ? e.currentTarget.dataset.oid : null;
        if (!oid) return;

        this.setStateIfMounted({busy: true, busyMessage: 'Restoring commit…', busyProgress: null, error: null});
        try {
            await this.waitForPollIdle();
            await this.ensureLocalHistory();
            await restoreCommitChanges({vm: this.props.vm, oid});
            this.setStateIfMounted({historySelection: null, historyDetail: null});
            await this.refresh();
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    async handleDownloadCommit (e) {
        const oid = e && e.currentTarget ? e.currentTarget.dataset.oid : null;
        if (!oid) return;

        this.setStateIfMounted({busy: true, busyMessage: 'Preparing download…', busyProgress: null, error: null});
        try {
            await this.ensureLocalHistory();
            const sb3ArrayBuffer = await readSnapshotAtCommit(oid);
            if (!sb3ArrayBuffer || sb3ArrayBuffer.byteLength === 0) {
                throw new Error('No project data found at this commit');
            }

            const short = oid.slice(0, 7);
            const project = new Blob([sb3ArrayBuffer], {type: 'application/x.scratch.sb3'});
            downloadBlob(`commit-${short}.sb3`, await makePortable(project));
        } catch (err) {
            this.setStateIfMounted({error: err && err.message ? err.message : String(err)});
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    async handleDeleteRepo () {
        this.setStateIfMounted({busy: true, busyMessage: 'Deleting repository…', busyProgress: null, error: null});
        try {
            await this.waitForPollIdle();
            await deleteRepo();
            projectSession(this.props.vm).historyHydration = null;
            this.setStateIfMounted({diffData: null, diffFilepath: null, historySelection: null, historyDetail: null});
            await this.refresh();
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    async handleDeleteBranch (eOrRef) {
        let ref = null;
        if (typeof eOrRef === 'string') {
            ref = eOrRef;
        } else if (eOrRef && eOrRef.currentTarget) {
            ref = eOrRef.currentTarget.dataset.ref || null;
        }
        if (!ref) return;

        this.setStateIfMounted({busy: true, busyMessage: 'Deleting branch…', busyProgress: null, error: null});
        try {
            await this.ensureLocalHistory();
            await deleteBranch(ref);
            await this.refresh();
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    async computeWorkingDiff (filepath) {
        const fs = getFs();
        const pfs = fs.promises;
        let workingText = '';
        try {
            const data = await pfs.readFile(`${REPO_DIR}/${filepath}`, 'utf8');
            workingText = typeof data === 'string' ? data : new TextDecoder().decode(data);
        } catch (e) {
            workingText = '';
        }
        let headText = '';
        // isomorphic-git's readBlob does not resolve the symbolic ref "HEAD",
        // so use the resolved oid of the latest commit instead.
        const headOid = Array.isArray(this.state.commits) && this.state.commits[0] ?
            this.state.commits[0].oid : null;
        if (headOid) {
            try {
                const res = await getFileContentAtCommit({fs, dir: REPO_DIR, oid: headOid, filepath});
                headText = res.text || '';
            } catch (e) {
                headText = '';
            }
        }
        return computeLineDiff(headText, workingText);
    }

    async handleDiffChangedFile (filepath) {
        if (!filepath || !isDiffable(filepath)) return;
        // Clicking the already-open file toggles its diff closed instead of
        // recomputing (which caused a brief flicker).
        if (this.state.diffContext === 'working' && this.state.diffFilepath === filepath && !this.state.diffLoading) {
            this.setStateIfMounted({diffData: null, diffFilepath: null});
            this._openDiffSig = null;
            return;
        }
        this.setStateIfMounted({diffLoading: true, diffFilepath: filepath, diffData: null, diffContext: 'working'});
        try {
            await this.ensureLocalHistory();
            const diff = await this.computeWorkingDiff(filepath);
            this._openDiffSig = diffSignature(diff);
            this.setStateIfMounted({diffData: diff, diffLoading: false});
        } catch (err) {
            this.setStateIfMounted({diffLoading: false, error: err && err.message ? err.message : String(err)});
        }
    }

    handleClearDiff () {
        this.setStateIfMounted({diffData: null, diffFilepath: null});
    }

    handleChangeNewRemoteName (e) {
        this.setStateIfMounted({newRemoteName: e.target.value});
    }

    handleChangeNewRemoteUrl (e) {
        this.setStateIfMounted({newRemoteUrl: e.target.value});
    }

    handleChangeRemoteToken (e) {
        const token = e.target.value;
        this.setStateIfMounted({remoteToken: token});
        writeLocal(TOKEN_KEY, token);
    }

    async handleAddRemote () {
        const url = this.state.newRemoteUrl.trim();
        if (!url) {
            this.setStateIfMounted({error: 'Enter a repository URL'});
            return;
        }
        const existing = new Set((this.state.remotes || []).map(remote => remote.name));
        let name = existing.size ? 'connected' : 'origin';
        let suffix = 2;
        while (existing.has(name)) {
            name = `connected-${suffix}`;
            suffix++;
        }
        this.setStateIfMounted({busy: true, busyMessage: 'Adding remote…', busyProgress: null, error: null});
        try {
            await withProjectOperation(this.props.vm, async () => {
                await this.ensureLocalHistory();
                await withHistoryWorkspace(() => addRemote({vm: this.props.vm, name, url}));
            });
            this.props.onProjectChanged?.();
            this.setStateIfMounted({newRemoteUrl: ''});
            await this.refresh();
        } catch (err) {
            this.setStateIfMounted({error: err && err.message ? err.message : String(err)});
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    async handleRemoveRemote (eOrName) {
        let name = null;
        if (typeof eOrName === 'string') {
            name = eOrName;
        } else if (eOrName && eOrName.currentTarget) {
            name = eOrName.currentTarget.dataset.name || null;
        }
        if (!name) return;
        this.setStateIfMounted({busy: true, busyMessage: 'Removing remote…', busyProgress: null, error: null});
        try {
            await withProjectOperation(this.props.vm, async () => {
                await this.ensureLocalHistory();
                await withHistoryWorkspace(() => removeRemote({vm: this.props.vm, name}));
            });
            this.props.onProjectChanged?.();
            this.setStateIfMounted({pushed: null});
            await this.refresh();
        } catch (err) {
            this.setStateIfMounted({error: err && err.message ? err.message : String(err)});
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    async handlePush (event) {
        const remote = event.currentTarget.dataset.name;
        const branch = this.state.currentBranch;
        const selected = (this.state.remotes || []).find(item => item.name === remote);
        if (!selected) {
            this.setStateIfMounted({error: 'Select a remote to push to'});
            return;
        }
        if (!branch) {
            this.setStateIfMounted({error: 'Select a branch to push'});
            return;
        }
        this.setStateIfMounted({busy: true,
            busyMessage: `Pushing ${branch} to ${remote}…`,
            pushed: null,
            busyProgress: null,
            error: null});
        try {
            await this.ensureLocalHistory();
            await withProjectOperation(this.props.vm, () => push({
                vm: this.props.vm,
                remote,
                ref: branch,
                setUpstream: true,
                onProgress: this.handleGitProgress,
                onAuth: authForRemoteUrl(selected.url)
            }));
            this.setStateIfMounted({error: null, pushed: remote});
        } catch (err) {
            this.setStateIfMounted({error: err && err.message ? err.message : String(err)});
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    handleChangeReadme (e) {
        this.setStateIfMounted({readmeContent: e.target.value, readmeDirty: true});
    }

    async handleSaveReadme () {
        this.setStateIfMounted({busy: true, busyMessage: 'Saving README…', busyProgress: null, error: null});
        try {
            await this.ensureLocalHistory();
            await writeReadme(this.state.readmeContent);
            this.setStateIfMounted({readmeDirty: false});
            await this.refresh();
        } catch (err) {
            this.setStateIfMounted({error: err && err.message ? err.message : String(err)});
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    handleChangeDefaultBranch (e) {
        const value = e.target.value;
        this.setStateIfMounted({defaultBranch: value});
        writeLocal(DEFAULT_BRANCH_KEY, value);
    }

    handleToggleAutoCommit () {
        const next = !this.state.autoCommit;
        this.setStateIfMounted({autoCommit: next});
        writeLocal(AUTO_COMMIT_KEY, next ? 'true' : 'false');
    }

    handleClose () {
        if (this.state.busy) return;
        this.props.onClose();
    }

    handleChangeCommitMessage (e) {
        this.setStateIfMounted({commitMessage: e.target.value});
    }

    handleChangeAuthorName (e) {
        this.setStateIfMounted({authorName: e.target.value});
    }

    handleChangeAuthorEmail (e) {
        this.setStateIfMounted({authorEmail: e.target.value});
    }

    handleChangeNewBranchName (e) {
        this.setStateIfMounted({newBranchName: e.target.value});
    }

    handleChangeMergeSourceBranch (mergeSourceBranch) {
        this.setStateIfMounted({
            mergeSourceBranch, mergePreview: null, mergeConflicts: [], mergeResolutions: {}
        });
    }

    async handlePreviewMerge () {
        const ours = this.state.currentBranch;
        const theirs = this.state.mergeSourceBranch;
        if (!ours || !theirs) return;
        if (ours === theirs) {
            this.setStateIfMounted({error: 'Select a different branch to merge.'});
            return;
        }
        this.setStateIfMounted({
            busy: true,
            busyMessage: 'Analyzing merge…',
            mergePreview: null,
            busyProgress: null,
            error: null,
            mergeConflicts: [],
            mergeResolutions: {}
        });
        try {
            await this.ensureLocalHistory();
            const preview = await mergeBranchesPreview({ours, theirs});
            const changes = preview.alreadyMerged ? null : await inspectHistoryCommit({
                oid: preview.theirsOid,
                baseOid: preview.baseOid
            });
            this.setStateIfMounted({
                mergeConflicts: preview.conflicts,
                mergePreview: {...preview, changes}
            });
        } catch (err) {
            this.setStateIfMounted({error: err && err.message ? err.message : String(err)});
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    handleSetMergeResolution (path, choice) {
        if (!path) return;
        const c = choice === 'theirs' ? 'theirs' : 'ours';
        this.setStateIfMounted(prev => ({mergeResolutions: {...prev.mergeResolutions, [path]: c}}));
    }

    async handleApplyMerge () {
        const ours = this.state.currentBranch;
        const theirs = this.state.mergeSourceBranch;
        if (!ours || !theirs) return;
        this.setStateIfMounted({busy: true, busyMessage: 'Merging…', busyProgress: null, error: null});
        try {
            await this.waitForPollIdle();
            await this.ensureLocalHistory();
            if ((await getRepoChanges(this.props.vm)).length) {
                throw new Error('Commit your changes before merging branches.');
            }
            await mergeBranchesApply({
                ours,
                theirs,
                preview: this.state.mergePreview,
                resolutions: this.state.mergeResolutions,
                author: {
                    name: this.state.authorName || 'User',
                    email: this.state.authorEmail || 'user@example.com'
                }
            });
            await restoreProjectFromCurrentRef(this.props.vm);
            this.setStateIfMounted({
                mergeConflicts: [], mergeResolutions: {}, mergeSourceBranch: '', mergePreview: null
            });
            await this.refresh();
        } finally {
            this.setStateIfMounted({busy: false, busyMessage: null, busyProgress: null});
        }
    }

    handleRoturGitChange () {
        this.setStateIfMounted({roturGitUsername: getRoturGitUsername()});
    }

    async handleRoturConnect () {
        if (this.state.roturGitConnecting) return;
        this.setStateIfMounted({roturGitConnecting: true, error: null});
        let signIn = null;
        try {
            const {user} = getIdentity();
            signIn = await connectRoturGit(user && user.username);
            if (!this._isMounted) {
                signIn.cancel();
                return;
            }
            this._roturGitSignIn = signIn;
            this.setStateIfMounted({
                roturGitCode: {userCode: signIn.userCode, verificationUri: signIn.verificationUri}
            });
            await signIn.finished;
        } catch (err) {
            if (!err || err.code !== 'cancelled') {
                this.setStateIfMounted({error: err && err.message ? err.message : String(err)});
            }
        } finally {
            if (this._roturGitSignIn === signIn) {
                this._roturGitSignIn = null;
                this.setStateIfMounted({roturGitConnecting: false, roturGitCode: null});
            }
        }
    }

    handleRoturCancelConnect () {
        if (!this._roturGitSignIn) return;
        this._roturGitSignIn.cancel();
        this._roturGitSignIn = null;
        this.setStateIfMounted({roturGitConnecting: false, roturGitCode: null});
    }

    async handleRoturDisconnect () {
        await disconnectRoturGit();
    }

    render () {
        const canUndoCommit = Boolean(this.state.currentBranch) &&
            Array.isArray(this.state.commits) &&
            this.state.commits.length >= 2;

        return (
            <GitModalComponent
                busy={this.state.busy}
                busyMessage={this.state.busyMessage}
                busyProgress={this.state.busyProgress}
                error={this.state.error}
                initialized={this.state.initialized}
                currentBranch={this.state.currentBranch}
                branches={this.state.branches}
                graphBranches={this.state.graphBranches}
                graphNodes={this.state.graphNodes}
                graphBranchLogs={this.state.graphBranchLogs}
                branchColors={this.state.branchColors}
                cloudCommit={this.canCommitToCloud()}
                unsaved={this.props.projectChanged}
                commitMessage={this.state.commitMessage}
                authorName={this.state.authorName}
                authorEmail={this.state.authorEmail}
                newBranchName={this.state.newBranchName}
                mergeSourceBranch={this.state.mergeSourceBranch}
                mergePreview={this.state.mergePreview}
                mergeConflicts={this.state.mergeConflicts}
                mergeResolutions={this.state.mergeResolutions}
                canUndoCommit={canUndoCommit}
                changes={this.state.changes}
                remotes={this.state.remotes}
                newRemoteName={this.state.newRemoteName}
                newRemoteUrl={this.state.newRemoteUrl}
                pushedRemote={this.state.pushed}
                remoteToken={this.state.remoteToken}
                diffLoading={this.state.diffLoading}
                diffFilepath={this.state.diffFilepath}
                diffData={this.state.diffData}
                diffContext={this.state.diffContext}
                defaultBranch={this.state.defaultBranch}
                autoCommit={this.state.autoCommit}
                readmeContent={this.state.readmeContent}
                readmeDirty={this.state.readmeDirty}
                onChangeReadme={this.handleChangeReadme}
                onSaveReadme={this.handleSaveReadme}
                onChangeCommitMessage={this.handleChangeCommitMessage}
                onChangeAuthorName={this.handleChangeAuthorName}
                onChangeAuthorEmail={this.handleChangeAuthorEmail}
                onChangeNewBranchName={this.handleChangeNewBranchName}
                onCheckoutBranch={this.handleCheckoutBranch}
                onCreateBranch={this.handleCreateBranch}
                onCommit={this.handleCommit}
                onSave={this.handleSave}
                onUndoCommit={this.handleUndoCommit}
                onInit={this.handleInit}
                cloneUrl={this.state.cloneUrl}
                historyFailed={this.state.historyFailed}
                onChangeCloneUrl={this.handleChangeCloneUrl}
                onClone={this.handleClone}
                onRefresh={this.handleRefresh}
                onRestoreCommit={this.handleRestoreCommit}
                onDownloadCommit={this.handleDownloadCommit}
                onDeleteRepo={this.handleDeleteRepo}
                onDeleteBranch={this.handleDeleteBranch}
                onChangeMergeSourceBranch={this.handleChangeMergeSourceBranch}
                onPreviewMerge={this.handlePreviewMerge}
                onSetMergeResolution={this.handleSetMergeResolution}
                onApplyMerge={this.handleApplyMerge}
                onDiffChangedFile={this.handleDiffChangedFile}
                historyDetail={this.state.historyDetail}
                historyHasMore={this.state.graphBranchLogs.some(entry => entry.oids.length >= this.state.historyDepth)}
                historySelection={this.state.historySelection}
                onChangeHistoryBase={this.handleChangeHistoryBase}
                onLoadMoreHistory={this.handleLoadMoreHistory}
                onSelectHistoryCommit={this.handleSelectHistoryCommit}
                onSelectHistoryWorktree={this.handleSelectHistoryWorktree}
                onClearDiff={this.handleClearDiff}
                onChangeNewRemoteName={this.handleChangeNewRemoteName}
                onChangeNewRemoteUrl={this.handleChangeNewRemoteUrl}
                onChangeRemoteToken={this.handleChangeRemoteToken}
                onAddRemote={this.handleAddRemote}
                onRemoveRemote={this.handleRemoveRemote}
                onPush={this.handlePush}
                onChangeDefaultBranch={this.handleChangeDefaultBranch}
                onToggleAutoCommit={this.handleToggleAutoCommit}
                onClose={this.handleClose}
                roturGitUsername={this.state.roturGitUsername}
                roturGitConnecting={this.state.roturGitConnecting}
                roturGitCode={this.state.roturGitCode}
                remotesDisabled={this.props.isStudent || isStudentSession()}
                onRoturConnect={this.handleRoturConnect}
                onRoturCancelConnect={this.handleRoturCancelConnect}
                onRoturDisconnect={this.handleRoturDisconnect}
            />
        );
    }
}

TWGitModal.propTypes = {
    openSimpleDialog: PropTypes.func.isRequired,
    onClose: PropTypes.func.isRequired,
    onProjectChanged: PropTypes.func,
    onProjectUnchanged: PropTypes.func,
    vm: PropTypes.instanceOf(VM).isRequired,
    projectTitle: PropTypes.string,
    projectChanged: PropTypes.bool,
    isStudent: PropTypes.bool,
    roturUsername: PropTypes.string
};

const mapStateToProps = state => ({
    vm: state.scratchGui.vm,
    projectTitle: state.scratchGui.projectTitle,
    projectChanged: state.scratchGui.projectChanged,
    isStudent: Boolean(state.scratchGui.rotur && state.scratchGui.rotur.isStudent),
    roturUsername: (state.scratchGui.rotur && state.scratchGui.rotur.username) || null
});

const mapDispatchToProps = dispatch => ({
    openSimpleDialog: config => dispatch(openSimpleDialog(config)),
    onProjectChanged: () => dispatch(setProjectChanged()),
    onProjectUnchanged: () => dispatch(setProjectUnchanged()),
    onClose: () => dispatch(closeGitModal())
});

export default connect(
    mapStateToProps,
    mapDispatchToProps
)(TWGitModal);
