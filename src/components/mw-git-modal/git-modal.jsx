import PropTypes from 'prop-types';
import React from 'react';
import classNames from 'classnames';
import {defineMessages, FormattedMessage, injectIntl, intlShape} from 'react-intl';
import {
    ChevronRight,
    GitBranch,
    History,
    GitCommit,
    Cloud,
    CloudUpload,
    Save,
    FileText,
    Plus,
    RefreshCcw,
    RotateCcw,
    Download,
    Trash,
    Check,
    GitMerge,
    ExternalLink
} from 'lucide-react';

import Box from '../box/box.jsx';
import Modal from '../../containers/windowed-modal.jsx';
import HistoryView from './history-view.jsx';
import DiffViewer from '../mw-git-diff-viewer/diff-viewer.jsx';
import {availableBranchName} from '../../modules/project-history';
import copyText from '../../lib/utils/copy-text.js';
import {takeGitModalInitialView} from '../../lib/git/modal-view.js';
import {isRoturGitUrl} from '../../lib/rotur/git-api.js';

import styles from './git-modal.css';

const HistoryDiffPanel = React.lazy(() => import('./history-diff-panel.jsx'));

const messages = defineMessages({
    mergeSource: {
        defaultMessage: 'Branch to merge',
        description: 'The branch to bring changes from',
        id: 'mw.git.branches.selectSource'
    },
    useBranchFile: {
        defaultMessage: 'Keep {branch}',
        description: 'Keep the named branch’s file when resolving a conflict',
        id: 'mw.git.branches.keepFile'
    },
    useBranchDeletion: {
        defaultMessage: 'Delete as on {branch}',
        description: 'Keep the file deletion from the named branch',
        id: 'mw.git.branches.keepDeletion'
    },
    sections: {
        defaultMessage: 'Project history sections',
        description: 'Navigation for the history window',
        id: 'mw.git.nav.sections'
    },
    switchBranch: {
        defaultMessage: 'Switch branch',
        description: 'Switch the working project to another branch',
        id: 'mw.git.switchBranch'
    },
    switchTo: {
        defaultMessage: 'Switch to {branch}',
        description: 'Button to switch to the specified branch',
        id: 'mw.git.switchTo'
    },
    refresh: {
        defaultMessage: 'Refresh',
        description: 'Refresh the project history',
        id: 'mw.git.refresh'
    },
    saveChanges: {
        defaultMessage: 'Save changes',
        description: 'Save changes on the active branch without adding a commit',
        id: 'mw.git.saveChanges'
    },
    saveCopy: {
        defaultMessage: 'Save a copy',
        description: 'Download an MWP or save a remix when the original is read only',
        id: 'mw.git.saveCopy'
    },
    branchName: {
        defaultMessage: 'New branch name',
        description: 'Enter a new project branch name',
        id: 'mw.git.branchName'
    },
    title: {
        defaultMessage: 'Project history',
        description: 'Title of the git window (pushed history on MistWarp, like git push)',
        id: 'mw.git.title'
    },
    changes: {
        defaultMessage: 'Changes',
        description: 'Changes sidebar item',
        id: 'mw.git.nav.changes'
    },
    history: {
        defaultMessage: 'History',
        description: 'History sidebar item',
        id: 'mw.git.nav.history'
    },
    branches: {
        defaultMessage: 'Branches',
        description: 'Branches sidebar item',
        id: 'mw.git.nav.branches'
    },
    diff: {
        defaultMessage: 'Diff',
        description: 'Diff sidebar item',
        id: 'mw.git.nav.diff'
    },
    remote: {
        defaultMessage: 'Connections',
        description: 'Remote sidebar item',
        id: 'mw.git.nav.remote'
    },
    settings: {
        defaultMessage: 'Settings',
        description: 'Settings sidebar item',
        id: 'mw.git.nav.settings'
    },
    readme: {
        defaultMessage: 'Readme',
        description: 'Readme sidebar item',
        id: 'mw.git.nav.readme'
    },
    rotur: {
        defaultMessage: 'Rotur Git',
        description: 'Rotur Git sidebar item',
        id: 'mw.git.nav.rotur'
    }
});

const changeTypeClass = (styleMap, description) => {
    switch (description) {
    case 'untracked':
    case 'added':
        return styleMap.badgeAdd;
    case 'deleted':
        return styleMap.badgeDelete;
    default:
        return styleMap.badgeModify;
    }
};

// Git status badge: the change-type letter (M/A/D/U) coloured by its kind.
const FileBadge = ({description}) => {
    const letter = description && description[0] ? description[0].toUpperCase() : '?';
    return (
        <span className={classNames(styles.badge, changeTypeClass(styles, description))}>{letter}</span>
    );
};

FileBadge.propTypes = {
    description: PropTypes.string
};

export const GitFileRow = ({description, filepath, onClick, selected}) => {
    const content = (
        <React.Fragment>
            <FileBadge
                filepath={filepath}
                description={description}
            />
            <span className={styles.filePath}>{filepath}</span>
        </React.Fragment>
    );
    return (
        <li className={onClick ? null : styles.fileRow}>
            {onClick ? (
                <button
                    type="button"
                    className={classNames(styles.fileRow, styles.fileRowButton, {
                        [styles.commitRowSelected]: selected
                    })}
                    data-filepath={filepath}
                    aria-pressed={selected || null}
                    onClick={onClick}
                >
                    {content}
                </button>
            ) : content}
        </li>
    );
};

GitFileRow.propTypes = {
    description: PropTypes.string,
    filepath: PropTypes.string.isRequired,
    onClick: PropTypes.func,
    selected: PropTypes.bool
};

class GitModalComponent extends React.Component {
    constructor (props) {
        super(props);
        const requestedView = takeGitModalInitialView();
        const views = props.remotesDisabled ? ['history', 'branches'] : ['history', 'branches', 'remote'];
        this.state = {
            currentView: views.includes(requestedView) ? requestedView : 'history',
            copiedCode: null
        };
        this.handleNavigate = this.handleNavigate.bind(this);
        this.handleBranchSubmit = this.handleBranchSubmit.bind(this);
        this.handleAddConnection = this.handleAddConnection.bind(this);
        this.handleNavigateClick = this.handleNavigateClick.bind(this);
        this.handleDiffChangedFile = this.handleDiffChangedFile.bind(this);
        this.handleSetMergeResolution = this.handleSetMergeResolution.bind(this);
        this.handleCopyRoturCode = this.handleCopyRoturCode.bind(this);
    }

    handleNavigate (view) {
        this.setState({currentView: view});
        this.props.onClearDiff();
    }

    handleNavigateClick (event) {
        this.handleNavigate(event.currentTarget.value);
    }

    handleDiffChangedFile (event) {
        this.props.onDiffChangedFile(event.currentTarget.dataset.filepath);
    }

    handleSetMergeResolution (event) {
        this.props.onSetMergeResolution(
            event.currentTarget.dataset.filepath,
            event.currentTarget.value
        );
    }

    async handleCopyRoturCode (event) {
        const {userCode} = this.props.roturGitCode;
        await copyText(userCode, {document: event.currentTarget.ownerDocument}).then(
            () => this.setState({copiedCode: userCode}),
            () => null
        );
    }

    renderNotInitialized () {
        if (this.props.historyFailed) {
            return (
                <div className={styles.emptyState}>
                    <button
                        className={styles.button}
                        disabled={this.props.busy}
                        type="button"
                        onClick={this.props.onRefresh}
                    >
                        <RefreshCcw className={styles.buttonIcon} />
                        <FormattedMessage
                            defaultMessage="Reload history"
                            description="Try to open the saved history again"
                            id="mw.git.empty.reload"
                        />
                    </button>
                </div>
            );
        }
        const url = this.props.cloneUrl?.trim();
        return (
            <div className={styles.emptyState}>
                <p className={styles.startNote}>
                    <FormattedMessage
                        defaultMessage="The first commit keeps a copy of your project that you can restore later."
                        description="Shown when no repository exists"
                        id="mw.git.empty.description"
                    />
                </p>
                <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={this.props.busy}
                    onClick={this.props.onInit}
                >
                    <GitCommit className={styles.buttonIcon} />
                    <FormattedMessage
                        defaultMessage="Start project history"
                        description="Init button"
                        id="mw.git.empty.init"
                    />
                </button>
                {this.props.remotesDisabled ? null : (
                    <div className={styles.cloneSection}>
                        <label
                            className={styles.fieldLabel}
                            htmlFor="mw-git-clone"
                        >
                            <FormattedMessage
                                defaultMessage="Or clone a Git repository"
                                description="Repository URL to clone instead of starting a new history"
                                id="mw.git.empty.or"
                            />
                        </label>
                        <div className={styles.cloneForm}>
                            <input
                                className={styles.input}
                                id="mw-git-clone"
                                type="text"
                                value={this.props.cloneUrl}
                                onChange={this.props.onChangeCloneUrl}
                                disabled={this.props.busy}
                                placeholder="https://git.rotur.dev/…"
                            />
                            <button
                                type="button"
                                className={styles.button}
                                disabled={this.props.busy || !url}
                                onClick={this.props.onClone}
                            >
                                <Download className={styles.buttonIcon} />
                                <FormattedMessage
                                    defaultMessage="Clone"
                                    description="Clone button"
                                    id="mw.git.empty.clone"
                                />
                            </button>
                        </div>
                        {url && (isRoturGitUrl(url) ? this.renderRoturGit() : this.renderOtherServices())}
                    </div>
                )}
            </div>
        );
    }

    renderChanges () {
        const {changes} = this.props;
        const hasChanges = Array.isArray(changes) && changes.length > 0;
        return (
            <Box className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    <FormattedMessage
                        defaultMessage="Working changes"
                        description="Changes section heading"
                        id="mw.git.changes.heading"
                    />
                </h2>
                <textarea
                    className={styles.commitBox}
                    placeholder={this.props.intl.formatMessage({
                        defaultMessage: 'Describe your changes…',
                        description: 'Commit message placeholder',
                        id: 'mw.git.changes.placeholder'
                    })}
                    value={this.props.commitMessage}
                    onChange={this.props.onChangeCommitMessage}
                    disabled={this.props.busy}
                />
                <Box className={styles.rowButtons}>
                    <button
                        type="button"
                        className={styles.primaryButton}
                        disabled={this.props.busy || !hasChanges}
                        onClick={this.props.onCommit}
                    >
                        <Check className={styles.buttonIcon} />
                        <FormattedMessage
                            defaultMessage="Commit"
                            description="Commit button"
                            id="mw.git.changes.commit"
                        />
                    </button>
                    <button
                        type="button"
                        className={styles.button}
                        disabled={this.props.busy || !this.props.canUndoCommit}
                        onClick={this.props.onUndoCommit}
                    >
                        <RotateCcw className={styles.buttonIcon} />
                        <FormattedMessage
                            defaultMessage="Undo last commit"
                            description="Undo commit button"
                            id="mw.git.changes.undo"
                        />
                    </button>
                </Box>
                {hasChanges ? (
                    <ul className={styles.fileList}>
                        {changes.map(change => (
                            <GitFileRow
                                key={change.filepath}
                                description={change.description}
                                filepath={change.filepath}
                                onClick={/\.(fractch|svg|json|txt|md)$/i.test(change.filepath) ?
                                    this.handleDiffChangedFile : null}
                            />
                        ))}
                    </ul>
                ) : (
                    <p className={styles.muted}>
                        <FormattedMessage
                            defaultMessage="No uncommitted changes."
                            description="No changes message"
                            id="mw.git.changes.none"
                        />
                    </p>
                )}
                {this.props.diffFilepath && this.props.diffContext === 'working' && (
                    <DiffViewer
                        diff={this.props.diffData}
                        loading={this.props.diffLoading}
                        filepath={this.props.diffFilepath}
                    />
                )}
                <Box className={styles.dangerZone}>
                    <h3 className={styles.subTitle}>
                        <FormattedMessage
                            defaultMessage="Danger zone"
                            description="Danger zone heading"
                            id="mw.git.settings.danger"
                        />
                    </h3>
                    <button
                        type="button"
                        className={classNames(styles.button, styles.dangerButton)}
                        disabled={this.props.busy}
                        onClick={this.props.onDeleteRepo}
                    >
                        <Trash className={styles.buttonIcon} />
                        <FormattedMessage
                            defaultMessage="Delete repository"
                            description="Delete repo button"
                            id="mw.git.settings.deleteRepo"
                        />
                    </button>
                </Box>
            </Box>
        );
    }

    renderHistory () {
        return (
            <HistoryView
                branchColors={this.props.branchColors}
                busy={this.props.busy}
                changeCount={Array.isArray(this.props.changes) ? this.props.changes.length : 0}
                cloudCommit={this.props.cloudCommit}
                commitMessage={this.props.commitMessage}
                currentBranch={this.props.currentBranch}
                detail={this.props.historyDetail}
                graph={{
                    branches: this.props.graphBranches,
                    branchLogs: this.props.graphBranchLogs,
                    nodes: this.props.graphNodes
                }}
                hasMore={this.props.historyHasMore}
                selection={this.props.historySelection}
                onChangeBase={this.props.onChangeHistoryBase}
                onChangeCommitMessage={this.props.onChangeCommitMessage}
                onCommit={this.props.onCommit}
                onDownloadCommit={this.props.onDownloadCommit}
                onLoadMore={this.props.onLoadMoreHistory}
                onRestoreCommit={this.props.onRestoreCommit}
                onSelectCommit={this.props.onSelectHistoryCommit}
                onSelectWorktree={this.props.onSelectHistoryWorktree}
            />
        );
    }

    handleBranchSubmit (event) {
        event.preventDefault();
        if (!this.props.busy && availableBranchName(this.props.newBranchName.trim(), this.props.branches)) {
            this.props.onCreateBranch();
        }
    }

    renderBranches () {
        const {branches = [], currentBranch, intl, mergeConflicts = [], mergeResolutions = {}} = this.props;
        const name = (this.props.newBranchName || '').trim();
        const available = availableBranchName(name, branches);
        const preview = this.props.mergePreview;
        const choice = (path, side, branch) => intl.formatMessage(
            preview?.deletedBy?.[path] === side ? messages.useBranchDeletion : messages.useBranchFile, {branch}
        );
        const dirty = this.props.changes?.length > 0;
        const ordered = [currentBranch, ...branches.filter(branch => branch !== currentBranch)].filter(Boolean);
        return (
            <Box className={classNames(styles.section, styles.branches)}>
                <h2 className={styles.sectionTitle}>
                    <GitBranch size={19} />
                    {intl.formatMessage(messages.branches)}
                </h2>
                <form
                    className={styles.inlineForm}
                    onSubmit={this.handleBranchSubmit}
                >
                    <input
                        aria-invalid={Boolean(name && !available)}
                        aria-label={intl.formatMessage(messages.branchName)}
                        className={styles.input}
                        type="text"
                        maxLength={100}
                        value={this.props.newBranchName}
                        onChange={this.props.onChangeNewBranchName}
                        disabled={this.props.busy}
                        placeholder={intl.formatMessage(messages.branchName)}
                    />
                    <button
                        type="submit"
                        className={styles.primaryButton}
                        disabled={this.props.busy || !available}
                    >
                        <Plus className={styles.buttonIcon} />
                        <FormattedMessage
                            defaultMessage="Create and switch"
                            description="Create a branch from the current commit and switch to it"
                            id="mw.git.branches.createAndSwitch"
                        />
                    </button>
                </form>
                <p className={styles.muted}>
                    {name && !available ? (
                        <FormattedMessage
                            defaultMessage="Use a unique name like level-2 or art/sky, without spaces."
                            description="Help when a new branch name is invalid or conflicts with another branch"
                            id="mw.git.branches.unavailable"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="New branches start from {branch} and carry your edits with them."
                            description="Describe what happens to current changes on a new branch"
                            id="mw.git.branches.from"
                            values={{branch: <strong>{currentBranch}</strong>}}
                        />
                    )}
                </p>
                <ul className={styles.branchList}>
                    {ordered.map(b => {
                        const oid = this.props.graphBranchLogs?.find(log => log.branch === b)?.oids?.[0];
                        const node = this.props.graphNodes?.find(item => item.oid === oid);
                        const subject = node?.commit?.message?.split('\n')[0] || '';
                        const current = b === currentBranch;
                        const deleteLabel = intl.formatMessage({
                            defaultMessage: 'Delete branch {branch}',
                            description: 'Delete an inactive branch',
                            id: 'mw.git.branches.deleteNamed'
                        }, {branch: b});
                        return (
                            <li
                                className={classNames(styles.branchRow, {[styles.activeBranch]: current})}
                                key={b}
                            >
                                <GitBranch
                                    className={styles.buttonIcon}
                                    style={{color: this.props.branchColors?.[b]}}
                                />
                                <div className={styles.branchInfo}>
                                    <strong>{b}</strong>
                                    {oid && <span title={subject}><code>{oid.slice(0, 7)}</code>{subject}</span>}
                                </div>
                                {current ? (
                                    <span className={styles.currentTag}>
                                        <Check size={15} />
                                        <FormattedMessage
                                            defaultMessage="Current"
                                            description="Current branch tag"
                                            id="mw.git.branches.currentLabel"
                                        />
                                    </span>
                                ) : (
                                    <React.Fragment>
                                        <button
                                            type="button"
                                            aria-label={intl.formatMessage(messages.switchTo, {branch: b})}
                                            className={styles.button}
                                            disabled={this.props.busy}
                                            value={b}
                                            onClick={this.props.onCheckoutBranch}
                                        >
                                            <FormattedMessage
                                                defaultMessage="Switch"
                                                description="Switch to another branch"
                                                id="mw.git.branches.switch"
                                            />
                                        </button>
                                        <button
                                            aria-label={deleteLabel}
                                            className={styles.iconButton}
                                            data-ref={b}
                                            disabled={this.props.busy}
                                            title={deleteLabel}
                                            type="button"
                                            onClick={this.props.onDeleteBranch}
                                        >
                                            <Trash className={styles.buttonIcon} />
                                        </button>
                                    </React.Fragment>
                                )}
                            </li>
                        );
                    })}
                </ul>
                {branches.length > 1 && <Box className={styles.subSection}>
                    <h3 className={styles.subTitle}>
                        <GitMerge className={styles.buttonIcon} />
                        <FormattedMessage
                            defaultMessage="Merge into {branch}"
                            description="The active branch will receive the merge"
                            id="mw.git.branches.mergeInto"
                            values={{branch: currentBranch}}
                        />
                    </h3>
                    <Box className={styles.inlineForm}>
                        <select
                            className={styles.select}
                            aria-label={intl.formatMessage(messages.mergeSource)}
                            value={this.props.mergeSourceBranch}
                            disabled={this.props.busy}
                            onChange={this.props.onChangeMergeSourceBranch}
                        >
                            <option value="">
                                {this.props.intl.formatMessage({
                                    defaultMessage: 'Merge from…',
                                    description: 'Merge source placeholder',
                                    id: 'mw.git.branches.mergeFrom'
                                })}
                            </option>
                            {(branches || []).filter(b => b !== currentBranch).map(b => (
                                <option
                                    key={b}
                                    value={b}
                                >{b}</option>
                            ))}
                        </select>
                        <button
                            type="button"
                            className={styles.button}
                            disabled={this.props.busy || dirty || !this.props.mergeSourceBranch}
                            onClick={this.props.onPreviewMerge}
                        >
                            <FormattedMessage
                                defaultMessage="Preview"
                                description="Preview merge button"
                                id="mw.git.branches.preview"
                            />
                        </button>
                        {preview && !preview.alreadyMerged && !dirty && (
                            <button
                                type="button"
                                className={styles.primaryButton}
                                disabled={this.props.busy || mergeConflicts.some(path => !mergeResolutions[path])}
                                onClick={this.props.onApplyMerge}
                            >
                                <GitMerge className={styles.buttonIcon} />
                                <FormattedMessage
                                    defaultMessage="Apply merge"
                                    description="Apply merge button"
                                    id="mw.git.branches.apply"
                                />
                            </button>
                        )}
                    </Box>
                    {dirty && (
                        <p className={styles.muted}>
                            <FormattedMessage
                                defaultMessage="Commit your changes before merging branches."
                                description="A merge would discard uncommitted edits"
                                id="mw.git.branches.dirty"
                            />
                        </p>
                    )}
                    {this.props.mergePreview && !dirty && !mergeConflicts.length && (
                        <p className={styles.muted}>
                            {this.props.mergePreview.alreadyMerged ? (
                                <FormattedMessage
                                    defaultMessage="This branch is already merged."
                                    description="No new commits to merge"
                                    id="mw.git.branches.upToDate"
                                />
                            ) : (
                                <FormattedMessage
                                    defaultMessage="These branches can merge without conflicts."
                                    description="The preview found no merge conflicts"
                                    id="mw.git.branches.clean"
                                />
                            )}
                        </p>
                    )}
                    {!dirty && mergeConflicts.length > 0 && (
                        <Box className={styles.conflicts}>
                            <p className={styles.muted}>
                                <FormattedMessage
                                    defaultMessage="Choose which version of each file to keep."
                                    description="Conflict resolution instructions"
                                    id="mw.git.branches.conflictHelp"
                                />
                            </p>
                            {mergeConflicts.map(path => (
                                <Box
                                    key={path}
                                    className={styles.conflictRow}
                                >
                                    <span className={styles.filePath}>{path}</span>
                                    <Box className={styles.rowButtons}>
                                        <button
                                            className={classNames(styles.chip, {
                                                [styles.chipActive]: mergeResolutions[path] === 'ours'
                                            })}
                                            disabled={this.props.busy}
                                            data-filepath={path}
                                            value="ours"
                                            aria-pressed={mergeResolutions[path] === 'ours'}
                                            onClick={this.handleSetMergeResolution}
                                            type="button"
                                        >
                                            {choice(path, 'ours', currentBranch)}
                                        </button>
                                        <button
                                            className={classNames(styles.chip, {
                                                [styles.chipActive]: mergeResolutions[path] === 'theirs'
                                            })}
                                            disabled={this.props.busy}
                                            data-filepath={path}
                                            value="theirs"
                                            aria-pressed={mergeResolutions[path] === 'theirs'}
                                            onClick={this.handleSetMergeResolution}
                                            type="button"
                                        >
                                            {choice(path, 'theirs', this.props.mergeSourceBranch)}
                                        </button>
                                    </Box>
                                </Box>
                            ))}
                        </Box>
                    )}
                    {preview?.changes && !dirty && (
                        <div className={styles.mergeChanges}>
                            <h4 className={styles.subTitle}>
                                <FormattedMessage
                                    defaultMessage="Changes from {branch}"
                                    description="Changes since the branches split"
                                    id="mw.git.branches.incomingChanges"
                                    values={{branch: this.props.mergeSourceBranch}}
                                />
                            </h4>
                            <React.Suspense fallback={null}>
                                <HistoryDiffPanel
                                    assets={preview.changes.assets}
                                    diff={preview.changes.diff}
                                    fileTexts={preview.changes.fileTexts}
                                    locale={intl.locale}
                                />
                            </React.Suspense>
                        </div>
                    )}
                </Box>}
            </Box>
        );
    }

    renderDiff () {
        const {changes} = this.props;
        const diffableChanges = (Array.isArray(changes) ? changes : [])
            .filter(change => /\.(fractch|svg|json|txt|md)$/i.test(change.filepath));
        const hasDiffable = diffableChanges.length > 0;
        return (
            <Box className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    <FormattedMessage
                        defaultMessage="Diff"
                        description="Diff section heading"
                        id="mw.git.diff.heading"
                    />
                </h2>
                <p className={styles.muted}>
                    <FormattedMessage
                        defaultMessage="Your changes since the last commit. Select a file to see what changed in it."
                        description="Diff section explanation"
                        id="mw.git.diff.explain"
                    />
                </p>
                {hasDiffable ? (
                    <ul className={styles.fileList}>
                        {diffableChanges.map(change => (
                            <GitFileRow
                                key={change.filepath}
                                description={change.description}
                                filepath={change.filepath}
                                selected={this.props.diffFilepath === change.filepath &&
                                    this.props.diffContext === 'working'}
                                onClick={this.handleDiffChangedFile}
                            />
                        ))}
                    </ul>
                ) : (
                    <p className={styles.muted}>
                        <FormattedMessage
                            defaultMessage="No uncommitted changes to diff."
                            description="Diff empty state"
                            id="mw.git.diff.none"
                        />
                    </p>
                )}
                {this.props.diffContext === 'working' && this.props.diffFilepath && (
                    <DiffViewer
                        diff={this.props.diffData}
                        loading={this.props.diffLoading}
                        filepath={this.props.diffFilepath}
                    />
                )}
            </Box>
        );
    }

    handleAddConnection (event) {
        event.preventDefault();
        if (this.props.newRemoteUrl.trim()) this.props.onAddRemote();
    }

    renderRemote () {
        const {remotes = [], pushedRemote} = this.props;
        return (
            <Box className={classNames(styles.section, styles.connections)}>
                <h2 className={styles.sectionTitle}>
                    <Cloud size={18} />
                    <FormattedMessage
                        defaultMessage="Connections"
                        description="Remote section heading"
                        id="mw.git.remote.heading"
                    />
                </h2>
                {remotes && remotes.length > 0 ? (
                    <ul className={styles.remoteList}>
                        {remotes.map(remote => (
                            <li
                                key={remote.name}
                                className={styles.remoteRow}
                            >
                                <Cloud className={styles.remoteIcon} />
                                <div className={styles.remoteInfo}>
                                    <span className={styles.remoteName}>{remote.name}</span>
                                    <span className={styles.remoteUrl}>{remote.url}</span>
                                </div>
                                <button
                                    type="button"
                                    className={styles.button}
                                    data-name={remote.name}
                                    disabled={this.props.busy || !this.props.currentBranch}
                                    onClick={this.props.onPush}
                                >
                                    {pushedRemote === remote.name ? (
                                        <React.Fragment>
                                            <Check className={styles.buttonIcon} />
                                            <FormattedMessage
                                                defaultMessage="Pushed"
                                                description="The latest commit was pushed to this connection"
                                                id="mw.git.remote.pushed"
                                            />
                                        </React.Fragment>
                                    ) : (
                                        <React.Fragment>
                                            <CloudUpload className={styles.buttonIcon} />
                                            <FormattedMessage
                                                defaultMessage="Push"
                                                description="Push the current branch to this connection"
                                                id="mw.git.remote.pushBranch"
                                            />
                                        </React.Fragment>
                                    )}
                                </button>
                                <button
                                    type="button"
                                    className={styles.iconButton}
                                    data-name={remote.name}
                                    disabled={this.props.busy}
                                    onClick={this.props.onRemoveRemote}
                                    title={this.props.intl.formatMessage({
                                        defaultMessage: 'Remove remote',
                                        description: 'Remove remote tooltip',
                                        id: 'mw.git.remote.remove'
                                    })}
                                >
                                    <Trash className={styles.buttonIcon} />
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <div className={styles.remoteEmpty}>
                        <Cloud className={styles.remoteEmptyIcon} />
                        <FormattedMessage
                            defaultMessage="Add a repository to sync your commits when you save to MistWarp."
                            description="No remotes message"
                            id="mw.git.remote.none"
                        />
                    </div>
                )}
                <form
                    className={styles.field}
                    onSubmit={this.handleAddConnection}
                >
                    <label
                        className={styles.fieldLabel}
                        htmlFor="mw-git-repository"
                    >
                        <FormattedMessage
                            defaultMessage="Repository URL"
                            description="Add remote label"
                            id="mw.git.remote.add"
                        />
                    </label>
                    <Box className={styles.inlineForm}>
                        <input
                            className={styles.input}
                            id="mw-git-repository"
                            type="text"
                            value={this.props.newRemoteUrl}
                            onChange={this.props.onChangeNewRemoteUrl}
                            disabled={this.props.busy}
                            placeholder="https://git.rotur.dev/…"
                        />
                        <button
                            type="submit"
                            className={styles.primaryButton}
                            disabled={this.props.busy || !this.props.newRemoteUrl?.trim()}
                        >
                            <Plus className={styles.buttonIcon} />
                            <FormattedMessage
                                defaultMessage="Add"
                                description="Add a Git connection"
                                id="mw.git.remote.addButton"
                            />
                        </button>
                    </Box>
                </form>
                {remotes.length > 0 && (
                    <p className={styles.muted}>
                        <FormattedMessage
                            defaultMessage="Push sends commits on {branch}. Push manually for imported connections."
                            description="When to push manually"
                            id="mw.git.remote.syncBranch"
                            values={{branch: <strong>{this.props.currentBranch}</strong>}}
                        />
                    </p>
                )}
                {this.renderRoturGit()}
                {this.renderOtherServices()}
            </Box>
        );
    }

    renderOtherServices () {
        return (
            <details className={styles.otherServices}>
                <summary>
                    <ChevronRight
                        aria-hidden
                        size={16}
                    />
                    <FormattedMessage
                        defaultMessage="Other Git services"
                        description="Show credentials for Git services other than Rotur Git"
                        id="mw.git.remote.otherServices"
                    />
                </summary>
                <label
                    className={styles.fieldLabel}
                    htmlFor="mw-git-other-service"
                >
                    <FormattedMessage
                        defaultMessage="Token or password for other services (stored locally)"
                        description="Token label"
                        id="mw.git.remote.token"
                    />
                </label>
                <input
                    className={styles.input}
                    id="mw-git-other-service"
                    type="password"
                    value={this.props.remoteToken}
                    onChange={this.props.onChangeRemoteToken}
                    disabled={this.props.busy}
                    placeholder="token…"
                />
                <p className={styles.muted}>
                    <FormattedMessage
                        // eslint-disable-next-line max-len
                        defaultMessage="Rotur Git does not need this. Other services use your author name as the username."
                        description="Explains that the author name is the git username"
                        id="mw.git.remote.usernameNote"
                    />
                </p>
            </details>
        );
    }

    renderRoturGit () {
        const {roturGitCode, roturGitConnecting, roturGitUsername} = this.props;
        return (
            <Box className={styles.roturGit}>
                <span className={styles.fieldLabel}>{this.props.intl.formatMessage(messages.rotur)}</span>
                {roturGitUsername ? (
                    <Box className={styles.roturGitRow}>
                        <FormattedMessage
                            defaultMessage="Connected as {username}"
                            description="Shows which Rotur Git account MistWarp may use"
                            id="mw.git.rotur.connectedAs"
                            values={{username: roturGitUsername}}
                        />
                        <button
                            type="button"
                            className={styles.button}
                            disabled={this.props.busy}
                            onClick={this.props.onRoturDisconnect}
                        >
                            <FormattedMessage
                                defaultMessage="Disconnect"
                                description="Button that ends MistWarp's access to Rotur Git"
                                id="mw.git.rotur.disconnect"
                            />
                        </button>
                    </Box>
                ) : (roturGitCode ? (
                    <React.Fragment>
                        <span>
                            <FormattedMessage
                                defaultMessage="Enter this code on git.rotur.dev and choose Allow."
                                description="Asks the person to type the code shown below on the Rotur Git website"
                                id="mw.git.rotur.connectCode"
                            />
                        </span>
                        <Box className={styles.roturGitRow}>
                            <output className={styles.roturGitCode}>{roturGitCode.userCode}</output>
                            <button
                                type="button"
                                className={styles.button}
                                onClick={this.handleCopyRoturCode}
                            >
                                {this.state.copiedCode === roturGitCode.userCode ? (
                                    <FormattedMessage
                                        defaultMessage="Copied"
                                        description="Shown on the button after the Rotur Git code was copied"
                                        id="mw.git.rotur.connectCopied"
                                    />
                                ) : (
                                    <FormattedMessage
                                        defaultMessage="Copy code"
                                        description="Button that copies the Rotur Git code"
                                        id="mw.git.rotur.connectCopy"
                                    />
                                )}
                            </button>
                            <a
                                className={styles.primaryButton}
                                href={roturGitCode.verificationUri}
                                rel="noopener noreferrer"
                                target="_blank"
                            >
                                <ExternalLink className={styles.buttonIcon} />
                                <FormattedMessage
                                    defaultMessage="Open git.rotur.dev"
                                    description="Link to the page where the Rotur Git code is entered"
                                    id="mw.git.rotur.connectOpen"
                                />
                            </a>
                            <button
                                type="button"
                                className={styles.button}
                                onClick={this.props.onRoturCancelConnect}
                            >
                                <FormattedMessage
                                    defaultMessage="Cancel"
                                    description="Button that stops connecting MistWarp to Rotur Git"
                                    id="mw.git.rotur.connectCancel"
                                />
                            </button>
                        </Box>
                    </React.Fragment>
                ) : (
                    <React.Fragment>
                        <span className={styles.roturGitNote}>
                            <FormattedMessage
                                // eslint-disable-next-line max-len
                                defaultMessage="Connect to sync your commits with repositories on git.rotur.dev."
                                description="Shown before MistWarp has been allowed to use Rotur Git"
                                id="mw.git.rotur.connectIntro"
                            />
                        </span>
                        <Box className={styles.roturGitRow}>
                            <button
                                type="button"
                                className={styles.button}
                                disabled={this.props.busy || roturGitConnecting}
                                onClick={this.props.onRoturConnect}
                            >
                                <FormattedMessage
                                    defaultMessage="Connect Rotur Git"
                                    description="Button that starts connecting MistWarp to Rotur Git"
                                    id="mw.git.rotur.connect"
                                />
                            </button>
                        </Box>
                    </React.Fragment>
                ))}
            </Box>
        );
    }

    renderReadme () {
        return (
            <Box className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    <FileText className={styles.buttonIcon} />
                    <FormattedMessage
                        defaultMessage="Project README"
                        description="Readme section heading"
                        id="mw.git.readme.heading"
                    />
                </h2>
                <p className={styles.muted}>
                    <FormattedMessage
                        // eslint-disable-next-line max-len
                        defaultMessage="Saved as README.md in the repo. It commits, clones, and travels inside the .sb3 with your project."
                        description="Readme explanation"
                        id="mw.git.readme.explain"
                    />
                </p>
                <textarea
                    className={styles.readmeBox}
                    value={this.props.readmeContent}
                    onChange={this.props.onChangeReadme}
                    disabled={this.props.busy}
                    placeholder={'# My Project\n\nDescribe your project here…'}
                />
                <Box className={styles.rowButtons}>
                    <button
                        type="button"
                        className={styles.primaryButton}
                        disabled={this.props.busy || !this.props.readmeDirty}
                        onClick={this.props.onSaveReadme}
                    >
                        <Check className={styles.buttonIcon} />
                        <FormattedMessage
                            defaultMessage="Save README"
                            description="Save readme button"
                            id="mw.git.readme.save"
                        />
                    </button>
                </Box>
            </Box>
        );
    }

    renderContent () {
        if (!this.props.initialized || this.props.historyFailed) {
            return this.renderNotInitialized();
        }
        switch (this.state.currentView) {
        case 'history':
            return this.renderHistory();
        case 'branches':
            return this.renderBranches();
        case 'remote':
            return this.props.remotesDisabled ? this.renderHistory() : this.renderRemote();
        default:
            return this.renderHistory();
        }
    }

    render () {
        const {intl} = this.props;
        const categories = [
            {id: 'history', label: intl.formatMessage(messages.history), icon: History},
            {id: 'branches', label: intl.formatMessage(messages.branches), icon: GitBranch},
            {id: 'remote', label: intl.formatMessage(messages.remote), icon: Cloud}
        ].filter(cat => !this.props.remotesDisabled || cat.id !== 'remote');

        return (
            <Modal
                className={styles.modalContent}
                onRequestClose={this.props.onClose}
                contentLabel={intl.formatMessage(messages.title)}
                id="gitModal"
                minWidth={Math.min(360, window.innerWidth - 16)}
                minHeight={Math.min(420, window.innerHeight - 16)}
                width={Math.min(1120, window.innerWidth - (window.innerWidth < 720 ? 16 : 64))}
                height={Math.min(800, window.innerHeight - (window.innerHeight < 720 ? 16 : 64))}
            >
                <div className={styles.layout}>
                    {this.props.initialized && !this.props.historyFailed && <nav
                        aria-label={intl.formatMessage(messages.sections)}
                        className={styles.toolbar}
                    >
                        {categories.map(({id, label, icon: Icon}) => (
                            <button
                                aria-label={label}
                                aria-pressed={this.state.currentView === id}
                                className={styles.navButton}
                                key={id}
                                title={label}
                                type="button"
                                value={id}
                                onClick={this.handleNavigateClick}
                            >
                                <Icon size={16} />
                                <span>{label}</span>
                                {id === 'history' && this.props.changes?.length > 0 && (
                                    <span className={styles.count}>{this.props.changes.length}</span>
                                )}
                            </button>
                        ))}
                        <div className={styles.tools}>
                            {this.props.initialized && (
                                <label className={styles.branchPicker}>
                                    <GitBranch size={15} />
                                    <select
                                        aria-label={intl.formatMessage(messages.switchBranch)}
                                        disabled={this.props.busy || !this.props.branches?.length}
                                        value={this.props.currentBranch || ''}
                                        onChange={this.props.onCheckoutBranch}
                                    >
                                        {!this.props.currentBranch &&
                                            <option value="">{intl.formatMessage(messages.switchBranch)}</option>}
                                        {(this.props.branches || []).map(name => (
                                            <option
                                                key={name}
                                                value={name}
                                            >{name}</option>
                                        ))}
                                    </select>
                                </label>
                            )}
                            <button
                                aria-label={intl.formatMessage(messages.refresh)}
                                className={styles.iconButton}
                                disabled={this.props.busy}
                                title={intl.formatMessage(messages.refresh)}
                                type="button"
                                onClick={this.props.onRefresh}
                            >
                                <RefreshCcw className={styles.buttonIcon} />
                            </button>
                            {this.props.initialized && this.props.onSave && (
                                <button
                                    aria-label={intl.formatMessage(this.props.cloudCommit ?
                                        messages.saveChanges : messages.saveCopy)}
                                    className={classNames(styles.saveButton, {
                                        [styles.savePending]: this.props.unsaved
                                    })}
                                    disabled={this.props.busy}
                                    title={intl.formatMessage(this.props.cloudCommit ?
                                        messages.saveChanges : messages.saveCopy)}
                                    type="button"
                                    onClick={this.props.onSave}
                                >
                                    {this.props.cloudCommit ? <CloudUpload size={16} /> : <Save size={16} />}
                                    <span>
                                        {intl.formatMessage(this.props.cloudCommit ?
                                            messages.saveChanges : messages.saveCopy)}
                                    </span>
                                </button>
                            )}
                        </div>
                    </nav>}
                    <div
                        className={classNames(styles.contentArea, {
                            [styles.contentAreaHistory]: this.state.currentView === 'history' &&
                                this.props.initialized && !this.props.historyFailed
                        })}
                    >
                        {this.props.busy && (
                            <Box className={styles.busyBar}>
                                <span>{this.props.busyMessage || 'Working…'}</span>
                                {typeof this.props.busyProgress === 'number' && (
                                    <div className={styles.progressBar}>
                                        <div
                                            className={styles.progressBarFill}
                                            style={{width: `${Math.round(this.props.busyProgress * 100)}%`}}
                                        />
                                    </div>
                                )}
                            </Box>
                        )}
                        {this.props.error && (
                            <Box className={styles.errorBar}>{this.props.error}</Box>
                        )}
                        {this.renderContent()}
                    </div>
                </div>
            </Modal>
        );
    }
}

GitModalComponent.propTypes = {
    intl: intlShape,
    remotesDisabled: PropTypes.bool,
    cloudCommit: PropTypes.bool,
    unsaved: PropTypes.bool,
    onSave: PropTypes.func,
    mergePreview: PropTypes.object,
    graphBranches: PropTypes.arrayOf(PropTypes.string),
    graphBranchLogs: PropTypes.arrayOf(PropTypes.object),
    historyDetail: PropTypes.object,
    historyHasMore: PropTypes.bool,
    historySelection: PropTypes.object,
    onChangeHistoryBase: PropTypes.func,
    onLoadMoreHistory: PropTypes.func,
    onSelectHistoryCommit: PropTypes.func,
    onSelectHistoryWorktree: PropTypes.func,
    busy: PropTypes.bool,
    busyMessage: PropTypes.string,
    busyProgress: PropTypes.number,
    error: PropTypes.string,
    initialized: PropTypes.bool,
    currentBranch: PropTypes.string,
    branches: PropTypes.arrayOf(PropTypes.string),
    graphNodes: PropTypes.arrayOf(PropTypes.object),
    branchColors: PropTypes.object,
    commitMessage: PropTypes.string,
    newBranchName: PropTypes.string,
    mergeSourceBranch: PropTypes.string,
    mergeConflicts: PropTypes.arrayOf(PropTypes.string),
    mergeResolutions: PropTypes.object,
    canUndoCommit: PropTypes.bool,
    changes: PropTypes.arrayOf(PropTypes.object),
    remotes: PropTypes.arrayOf(PropTypes.object),
    newRemoteUrl: PropTypes.string,
    remoteToken: PropTypes.string,
    diffLoading: PropTypes.bool,
    diffFilepath: PropTypes.string,
    diffData: PropTypes.object,
    diffContext: PropTypes.string,
    readmeContent: PropTypes.string,
    readmeDirty: PropTypes.bool,
    onChangeReadme: PropTypes.func,
    onSaveReadme: PropTypes.func,
    cloneUrl: PropTypes.string,
    historyFailed: PropTypes.bool,
    onChangeCloneUrl: PropTypes.func,
    onClone: PropTypes.func,
    onChangeCommitMessage: PropTypes.func,
    onChangeNewBranchName: PropTypes.func,
    onCheckoutBranch: PropTypes.func,
    onCreateBranch: PropTypes.func,
    onCommit: PropTypes.func,
    onUndoCommit: PropTypes.func,
    onInit: PropTypes.func,
    onRefresh: PropTypes.func,
    onRestoreCommit: PropTypes.func,
    onDownloadCommit: PropTypes.func,
    onDeleteRepo: PropTypes.func,
    onDeleteBranch: PropTypes.func,
    onChangeMergeSourceBranch: PropTypes.func,
    onPreviewMerge: PropTypes.func,
    onSetMergeResolution: PropTypes.func,
    onApplyMerge: PropTypes.func,
    onDiffChangedFile: PropTypes.func,
    onClearDiff: PropTypes.func,
    onChangeNewRemoteUrl: PropTypes.func,
    onChangeRemoteToken: PropTypes.func,
    onAddRemote: PropTypes.func,
    onRemoveRemote: PropTypes.func,
    onPush: PropTypes.func,
    pushedRemote: PropTypes.string,
    onClose: PropTypes.func,
    roturGitUsername: PropTypes.string,
    roturGitConnecting: PropTypes.bool,
    roturGitCode: PropTypes.shape({
        userCode: PropTypes.string,
        verificationUri: PropTypes.string
    }),
    onRoturConnect: PropTypes.func,
    onRoturCancelConnect: PropTypes.func,
    onRoturDisconnect: PropTypes.func
};

export default injectIntl(GitModalComponent);
export {GitModalComponent};
