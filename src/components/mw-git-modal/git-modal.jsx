import PropTypes from 'prop-types';
import React from 'react';
import classNames from 'classnames';
import {defineMessages, FormattedMessage, injectIntl, intlShape} from 'react-intl';
import {
    GitBranch,
    History,
    GitCommit,
    Cloud,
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
import {
    ModalSidebar,
    ModalSidebarContent,
    ModalSidebarFooter,
    ModalSidebarItem,
    ModalSidebarLayout
} from '../modal-sidebar/modal-sidebar.jsx';
import copyText from '../../lib/utils/copy-text.js';
import {takeGitModalInitialView} from '../../lib/git/modal-view.js';
import {isRoturGitUrl} from '../../lib/rotur/git-api.js';

import styles from './git-modal.css';

const messages = defineMessages({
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
        return (
            <Box className={styles.emptyState}>
                <GitCommit className={styles.emptyIcon} />
                <p>
                    <FormattedMessage
                        // eslint-disable-next-line max-len
                        defaultMessage="This project has no pushed history yet. Device backups still protect you on this browser."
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
                    <FormattedMessage
                        defaultMessage="Start project history"
                        description="Init button"
                        id="mw.git.empty.init"
                    />
                </button>
                {this.props.remotesDisabled ? null : (
                    <React.Fragment>
                        <div className={styles.emptyDivider}>
                            <FormattedMessage
                                defaultMessage="or clone an existing project"
                                description="Divider between init and clone"
                                id="mw.git.empty.or"
                            />
                        </div>
                        <Box className={styles.cloneForm}>
                            <input
                                className={styles.input}
                                type="text"
                                value={this.props.cloneUrl}
                                onChange={this.props.onChangeCloneUrl}
                                disabled={this.props.busy}
                                placeholder="https://git.example.com/user/project.git"
                            />
                            <button
                                type="button"
                                className={styles.button}
                                disabled={this.props.busy || !this.props.cloneUrl || !this.props.cloneUrl.trim()}
                                onClick={this.props.onClone}
                            >
                                <Download className={styles.buttonIcon} />
                                <FormattedMessage
                                    defaultMessage="Clone"
                                    description="Clone button"
                                    id="mw.git.empty.clone"
                                />
                            </button>
                        </Box>
                        {this.props.cloneConfirm ? (
                            <Box className={styles.cloneConfirm}>
                                <p>
                                    <FormattedMessage
                                        // eslint-disable-next-line max-len
                                        defaultMessage="Cloning replaces your current project. A device backup is saved first. Discard unsaved changes and clone?"
                                        description="Clone overwrite confirmation"
                                        id="mw.git.empty.cloneConfirm"
                                    />
                                </p>
                                <Box className={styles.rowButtons}>
                                    <button
                                        type="button"
                                        className={classNames(styles.button, styles.dangerButton)}
                                        disabled={this.props.busy}
                                        onClick={this.props.onClone}
                                    >
                                        <FormattedMessage
                                            defaultMessage="Clone anyway"
                                            description="Confirm clone button"
                                            id="mw.git.empty.cloneAnyway"
                                        />
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.button}
                                        disabled={this.props.busy}
                                        onClick={this.props.onCancelClone}
                                    >
                                        <FormattedMessage
                                            defaultMessage="Cancel"
                                            description="Cancel clone button"
                                            id="mw.git.empty.cloneCancel"
                                        />
                                    </button>
                                </Box>
                            </Box>
                        ) : (
                            <p className={styles.muted}>
                                <FormattedMessage
                                    defaultMessage="Private repos use your token (Remote) and author name (Settings)."
                                    description="Clone auth hint"
                                    id="mw.git.empty.cloneHint"
                                />
                            </p>
                        )}
                        {isRoturGitUrl((this.props.cloneUrl || '').trim()) && this.renderRoturGit()}
                    </React.Fragment>
                )}
            </Box>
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
                onDownloadCommit={this.props.onDownloadCommit}
                onLoadMore={this.props.onLoadMoreHistory}
                onRestoreCommit={this.props.onRestoreCommit}
                onSelectCommit={this.props.onSelectHistoryCommit}
                onSelectWorktree={this.props.onSelectHistoryWorktree}
            />
        );
    }

    renderBranches () {
        const {branches, currentBranch, mergeConflicts, mergeResolutions} = this.props;
        return (
            <Box className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    <FormattedMessage
                        defaultMessage="Branches"
                        description="Branches section heading"
                        id="mw.git.branches.heading"
                    />
                </h2>
                <Box className={styles.field}>
                    <label className={styles.fieldLabel}>
                        <FormattedMessage
                            defaultMessage="Current branch"
                            description="Current branch label"
                            id="mw.git.branches.current"
                        />
                    </label>
                    <select
                        className={styles.select}
                        value={currentBranch || ''}
                        disabled={this.props.busy}
                        onChange={this.props.onCheckoutBranch}
                    >
                        {(branches || []).map(b => (
                            <option
                                key={b}
                                value={b}
                            >{b}</option>
                        ))}
                    </select>
                </Box>
                <Box className={styles.field}>
                    <label className={styles.fieldLabel}>
                        <FormattedMessage
                            defaultMessage="Create new branch"
                            description="New branch label"
                            id="mw.git.branches.new"
                        />
                    </label>
                    <Box className={styles.inlineForm}>
                        <input
                            className={styles.input}
                            type="text"
                            value={this.props.newBranchName}
                            onChange={this.props.onChangeNewBranchName}
                            disabled={this.props.busy}
                            placeholder="feature/my-branch"
                        />
                        <button
                            type="button"
                            className={styles.button}
                            disabled={this.props.busy || !this.props.newBranchName.trim()}
                            onClick={this.props.onCreateBranch}
                        >
                            <Plus className={styles.buttonIcon} />
                            <FormattedMessage
                                defaultMessage="Create"
                                description="Create branch button"
                                id="mw.git.branches.create"
                            />
                        </button>
                    </Box>
                </Box>
                <ul className={styles.branchList}>
                    {(branches || []).map(b => (
                        <li
                            key={b}
                            className={styles.branchRow}
                        >
                            <span className={styles.filePath}>
                                {b}
                                {b === currentBranch && (
                                    <span className={styles.currentTag}>
                                        <FormattedMessage
                                            defaultMessage="current"
                                            description="Current branch tag"
                                            id="mw.git.branches.currentTag"
                                        />
                                    </span>
                                )}
                            </span>
                            {b !== currentBranch && (
                                <button
                                    type="button"
                                    className={styles.iconButton}
                                    data-ref={b}
                                    disabled={this.props.busy}
                                    onClick={this.props.onDeleteBranch}
                                    title={this.props.intl.formatMessage({
                                        defaultMessage: 'Delete branch',
                                        description: 'Delete branch tooltip',
                                        id: 'mw.git.branches.delete'
                                    })}
                                >
                                    <Trash className={styles.buttonIcon} />
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
                <Box className={styles.subSection}>
                    <h3 className={styles.subTitle}>
                        <GitMerge className={styles.buttonIcon} />
                        <FormattedMessage
                            defaultMessage="Merge"
                            description="Merge heading"
                            id="mw.git.branches.merge"
                        />
                    </h3>
                    <Box className={styles.inlineForm}>
                        <select
                            className={styles.select}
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
                            disabled={this.props.busy || !this.props.mergeSourceBranch}
                            onClick={this.props.onPreviewMerge}
                        >
                            <FormattedMessage
                                defaultMessage="Preview"
                                description="Preview merge button"
                                id="mw.git.branches.preview"
                            />
                        </button>
                    </Box>
                    {Array.isArray(mergeConflicts) && mergeConflicts.length > 0 && (
                        <Box className={styles.conflicts}>
                            <p className={styles.muted}>
                                <FormattedMessage
                                    // eslint-disable-next-line max-len
                                    defaultMessage="These files changed on both branches. Choose which version of each to keep:"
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
                                            <FormattedMessage
                                                defaultMessage="Keep current version"
                                                description="Merge conflict choice: keep the current branch's file"
                                                id="mw.git.branches.keepCurrent"
                                            />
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
                                            <FormattedMessage
                                                defaultMessage="Use version from {branch}"
                                                // eslint-disable-next-line max-len
                                                description="Merge conflict choice: take the file from the branch being merged in. {branch} is its name."
                                                id="mw.git.branches.useIncoming"
                                                values={{branch: this.props.mergeSourceBranch}}
                                            />
                                        </button>
                                    </Box>
                                </Box>
                            ))}
                        </Box>
                    )}
                    {this.props.mergeSourceBranch && (
                        <Box className={styles.rowButtons}>
                            <button
                                type="button"
                                className={styles.primaryButton}
                                disabled={this.props.busy}
                                onClick={this.props.onApplyMerge}
                            >
                                <FormattedMessage
                                    defaultMessage="Apply merge"
                                    description="Apply merge button"
                                    id="mw.git.branches.apply"
                                />
                            </button>
                        </Box>
                    )}
                </Box>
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

    renderRemote () {
        const {remotes} = this.props;
        return (
            <Box className={styles.section}>
                <h2 className={styles.sectionTitle}>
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
                            defaultMessage="No connections yet. Add a repository URL to sync it whenever you save."
                            description="No remotes message"
                            id="mw.git.remote.none"
                        />
                    </div>
                )}
                <Box className={styles.field}>
                    <label className={styles.fieldLabel}>
                        <FormattedMessage
                            defaultMessage="Repository URL"
                            description="Add remote label"
                            id="mw.git.remote.add"
                        />
                    </label>
                    <Box className={styles.inlineForm}>
                        <input
                            className={styles.input}
                            type="text"
                            value={this.props.newRemoteUrl}
                            onChange={this.props.onChangeNewRemoteUrl}
                            disabled={this.props.busy}
                            placeholder="https://github.com/user/repo.git"
                        />
                        <button
                            type="button"
                            className={styles.button}
                            disabled={this.props.busy}
                            onClick={this.props.onAddRemote}
                        >
                            <Plus className={styles.buttonIcon} />
                        </button>
                    </Box>
                </Box>
                {this.renderRoturGit()}
                <p className={styles.muted}>
                    <FormattedMessage
                        // eslint-disable-next-line max-len
                        defaultMessage="Connections you add here sync after Save to MistWarp. Connections imported from a file require an explicit Push."
                        description="Explains automatic repository syncing"
                        id="mw.git.remote.syncNote"
                    />
                </p>
                <Box className={styles.field}>
                    <label className={styles.fieldLabel}>
                        <FormattedMessage
                            defaultMessage="Token or password for other services (stored locally)"
                            description="Token label"
                            id="mw.git.remote.token"
                        />
                    </label>
                    <input
                        className={styles.input}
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
                </Box>
            </Box>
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
                                defaultMessage="Connect once to sync with repositories on git.rotur.dev. You allow it there, and can end its access whenever you like."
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
        if (!this.props.initialized) {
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
                width={Math.min(1200, Math.max(880, window.innerWidth - 64))}
                height={Math.min(800, Math.max(560, window.innerHeight - 64))}
            >
                <ModalSidebarLayout>
                    <ModalSidebar
                        ariaLabel="Version control sections"
                        width="narrow"
                        footer={
                            <ModalSidebarFooter>
                                <button
                                    className={classNames(styles.button, styles.sidebarRefresh)}
                                    disabled={this.props.busy}
                                    onClick={this.props.onRefresh}
                                    type="button"
                                >
                                    <RefreshCcw className={styles.buttonIcon} />
                                    <FormattedMessage
                                        defaultMessage="Refresh"
                                        description="Refresh button"
                                        id="mw.git.refresh"
                                    />
                                </button>
                            </ModalSidebarFooter>
                        }
                    >
                        {categories.map(cat => (
                            <ModalSidebarItem
                                key={cat.id}
                                icon={cat.icon}
                                label={cat.label}
                                selected={this.state.currentView === cat.id}
                                value={cat.id}
                                onClick={this.handleNavigateClick}
                            />
                        ))}
                    </ModalSidebar>
                    <ModalSidebarContent
                        className={classNames(styles.contentArea, {
                            [styles.contentAreaHistory]: this.state.currentView === 'history' && this.props.initialized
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
                    </ModalSidebarContent>
                </ModalSidebarLayout>
            </Modal>
        );
    }
}

GitModalComponent.propTypes = {
    intl: intlShape,
    remotesDisabled: PropTypes.bool,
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
    cloneConfirm: PropTypes.bool,
    onChangeCloneUrl: PropTypes.func,
    onClone: PropTypes.func,
    onCancelClone: PropTypes.func,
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
