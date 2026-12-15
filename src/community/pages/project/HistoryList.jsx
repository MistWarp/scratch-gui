/* eslint-disable max-len */
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {CircleDashed, History} from 'lucide-react';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import api, {editorUrl, projectUrl} from '../../api';
import GitGraph from '../../components/GitGraph.jsx';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Notice from '../../components/ui/Notice.jsx';
import StatusMessage from '../../components/ui/StatusMessage.jsx';
import UserLink from '../../components/UserLink.jsx';
import styles from '../Project.module.css';
import {getCommunityLocale} from '../../locale.js';
import {commitHeadline, uncommittedSummaryDetail} from '../../commit-summary.js';
import useCommitSummaries from './use-commit-summaries.js';

const HistoryList = ({id, history, canRestore, onChange, baseUrl}) => {
    const {text: communityText} = useCommunityText();
    const [restoring, setRestoring] = useState(null);
    const [restoreError, setRestoreError] = useState(null);
    const [restoreCandidate, setRestoreCandidate] = useState(null);
    const restoreLocks = useRef(new Set());
    const idRef = useRef(id);
    idRef.current = id;
    const summaryShas = useMemo(() => {
        const nodes = history?.graph?.nodes?.length ? history.graph.nodes : (history?.commits || []);
        return nodes.map(node => node.sha).filter(Boolean);
    }, [history]);
    const summaries = useCommitSummaries(id, summaryShas);
    useEffect(() => {
        restoreLocks.current.clear();
        setRestoring(null);
        setRestoreError(null);
        setRestoreCandidate(null);
    }, [id]);
    const requestRestore = commit => {
        if (restoring) return;
        setRestoreError(null);
        setRestoreCandidate({
            ...commit,
            expectedHead: history.head,
            expectedRevision: history.saveRevision,
            replacesChanges: Boolean(history.uncommitted)
        });
    };
    const restore = async commit => {
        const actionId = id;
        const lockId = `${actionId}\u0000${commit.sha}`;
        if (restoreLocks.current.has(lockId)) return;
        restoreLocks.current.add(lockId);
        setRestoring(commit.sha);
        setRestoreError(null);
        try {
            const {project} = await api.getProject(actionId);
            if (!project.gitHead) throw new Error('This project does not have server-side history');
            const tree = await api.commitTree(actionId, commit.sha);
            const files = await Promise.all((tree.files || []).map(async file => {
                const result = await api.commitFile(actionId, commit.sha, file.path);
                const binary = atob(result.content || '');
                const data = new Uint8Array(binary.length);
                for (let index = 0; index < binary.length; index++) data[index] = binary.charCodeAt(index);
                return {path: file.path, data};
            }));
            const {buildSb3FromFileEntries} = await import('../../../lib/git/mwp.js');
            const sb3 = await buildSb3FromFileEntries(files);
            await api.uploadProject(actionId, sb3, null, null, {
                expectedHead: commit.expectedHead || project.gitHead,
                expectedRevision: commit.expectedRevision || project.saveRevision,
                expectedEdited: project.edited,
                restoreCommit: commit.sha,
                restoreMessage: `Restored version ${commit.sha.slice(0, 7)}`
            });
            if (idRef.current !== actionId) return;
            setRestoreCandidate(null);
            if (onChange) await onChange();
        } catch (error) {
            if (idRef.current === actionId) {
                if (error.code === 'head_changed') {
                    setRestoreCandidate(null);
                    setRestoreError(communityText('Someone saved a newer copy. Review the latest changes before restoring.'));
                    if (onChange) await onChange();
                } else {
                    setRestoreError(error.message || communityText('Could not restore this version.'));
                }
            }
        } finally {
            restoreLocks.current.delete(lockId);
            if (idRef.current === actionId) setRestoring(null);
        }
    };
    if (!history) return <StatusMessage />;
    if (history.error) {
        return <StatusMessage error onRetry={onChange}>{communityText('Could not load version history.')}</StatusMessage>;
    }
    const commits = history.commits || [];
    const uncommitted = history.uncommitted || null;
    if (!commits.length && !uncommitted) {
        return (
            <EmptyState icon={History} title={communityText('No version history yet')}>
                {communityText('Saved versions of this project will appear here.')}
            </EmptyState>
        );
    }
    const commitBase = baseUrl || projectUrl(id);
    const versionName = (restoreCandidate?.message || communityText('Saved version')).split('\n')[0];
    if (history.graph?.nodes?.length) {
        return (
            <>
                {restoreError ? <Notice variant="error" className={styles.pageNotice}>{restoreError}</Notice> : null}
                <GitGraph
                    projectId={id}
                    baseUrl={commitBase}
                    graph={history.graph}
                    currentBranch={history.branch}
                    onRestore={canRestore ? requestRestore : null}
                    restoring={restoring}
                    summaries={summaries}
                    uncommitted={uncommitted}
                />
                {restoreCandidate ? (
                    <ConfirmModal
                        icon={History}
                        title={communityText('Restore this version?')}
                        destructive={restoreCandidate.replacesChanges}
                        confirmLabel={restoreCandidate.replacesChanges ?
                            communityText('Replace changes and restore') :
                            communityText('Restore version')}
                        busy={Boolean(restoring)}
                        busyLabel={communityText('Restoring…')}
                        error={restoreError}
                        onConfirm={() => restore(restoreCandidate)}
                        onCancel={() => setRestoreCandidate(null)}
                    >
                        <p className={styles.restoreSummary}>
                            {restoreCandidate.replacesChanges ? (
                                <React.Fragment>
                                    {communityText('Restoring “{value1}” will replace your uncommitted changes. Commit them first to keep them.', {value1: versionName})}
                                    <a href={editorUrl({platformProject: id})}>{communityText('Open in editor')}</a>
                                </React.Fragment>
                            ) : communityText('{value1} will become the current project. Newer versions will stay in the history.', {
                                value1: versionName
                            })}
                        </p>
                    </ConfirmModal>
                ) : null}
            </>
        );
    }
    const uncommittedDetail = uncommittedSummaryDetail(uncommitted, communityText, getCommunityLocale());
    return (
        <React.Fragment>
            <ul className={styles.commitList}>
                {uncommitted ? (
                    <li key="worktree" className={styles.commitUncommitted}>
                        <Link className={styles.commitLink} to={`${commitBase}/commits/worktree`}>
                            <span className={styles.uncommittedBadge}>
                                <CircleDashed size={12} aria-hidden="true" />
                                {communityText('Not committed')}
                            </span>
                            <span className={styles.commitMsg}>{communityText('Uncommitted changes')}</span>
                            {uncommittedDetail ? <span className={styles.commitDetail}>{uncommittedDetail}</span> : null}
                        </Link>
                        {uncommitted.author ? (
                            <UserLink className={styles.muted} username={uncommitted.author}>{uncommitted.author}</UserLink>
                        ) : null}
                    </li>
                ) : null}
                {commits.map(commit => {
                    const headline = commitHeadline(commit.message, summaries[commit.sha], communityText, getCommunityLocale());
                    return (
                        <li key={commit.sha}>
                            <Link className={styles.commitLink} to={`${commitBase}/commits/${commit.sha}`}>
                                <code>{commit.sha.slice(0, 7)}</code>
                                <span className={styles.commitMsg}>{headline.title}</span>
                                {headline.detail ? <span className={styles.commitDetail}>{headline.detail}</span> : null}
                            </Link>
                            <UserLink className={styles.muted} username={commit.author}>{commit.author}</UserLink>
                        </li>
                    );
                })}
            </ul>
        </React.Fragment>
    );
};

export default HistoryList;
