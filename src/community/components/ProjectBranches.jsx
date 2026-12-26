import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
/* eslint-disable max-len */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Check, GitBranch, GitMerge, Pencil, Plus, Trash2, X} from 'lucide-react';
import api from '../api';
import {editorUrl} from '../api/urls.js';
import {formatDate} from '../format.js';
import {
    materializeMerge, resolvedMergeFiles, unresolvedBinaryConflict, unresolvedTextConflict,
    withBinaryChoice, withTextResolution
} from '../merge-session.js';
import MergeConflicts from './MergeConflicts.jsx';
import Button from './ui/Button.jsx';
import EmptyState from './ui/EmptyState.jsx';
import Notice from './ui/Notice.jsx';
import SectionHeading from './ui/SectionHeading.jsx';
import StatusMessage from './ui/StatusMessage.jsx';
import styles from './ProjectBranches.module.css';
import SelectMenu from '../../components/dropdown/select-menu.jsx';

const ProjectBranches = ({id, canManage, onChange}) => {
    const {text: communityText} = useCommunityText();
    const [data, setData] = useState(null);
    const [source, setSource] = useState('');
    const [target, setTarget] = useState('');
    const [newBranch, setNewBranch] = useState('');
    const [newBranchFrom, setNewBranchFrom] = useState('');
    const [editingBranch, setEditingBranch] = useState('');
    const [renamedBranch, setRenamedBranch] = useState('');
    const [deletingBranch, setDeletingBranch] = useState('');
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [session, setSession] = useState(null);
    const [mergeError, setMergeError] = useState('');
    const mounted = useRef(true);
    const currentId = useRef(id);
    currentId.current = id;

    useEffect(() => () => {
        mounted.current = false;
    }, []);

    const stillActive = useCallback(startedFor => mounted.current && currentId.current === startedFor, []);

    const load = useCallback(() => {
        const startedFor = id;
        return api.branches(startedFor).then(result => {
            if (!stillActive(startedFor)) return;
            setData(result);
            const branches = result.branches || [];
            const main = branches.find(branch => branch.name === 'main');
            const current = branches.find(branch => branch.current);
            setTarget(previous => (branches.some(branch => branch.name === previous) ? previous : (main || current || branches[0] || {}).name || ''));
            setSource(previous => (branches.some(branch => branch.name === previous) && previous !== (main || {}).name ? previous : (branches.find(branch => branch.name !== (main || current || branches[0] || {}).name) || {}).name || ''));
            setNewBranchFrom(previous => (branches.some(branch => branch.name === previous) ? previous : (current || main || branches[0] || {}).name || ''));
        }).catch(loadError => {
            if (!stillActive(startedFor)) return;
            setData({branches: []});
            setError(loadError.message || communityText('Could not load branches.'));
        });
    }, [id, stillActive]);

    useEffect(() => {
        currentId.current = id;
        setData(null);
        setSession(null);
        setBusy('');
        setError('');
        setMergeError('');
        setNotice('');
        load();
    }, [id, load]);

    const branches = data?.branches || [];
    const availableSources = useMemo(() => branches.filter(branch => branch.name !== target), [branches, target]);

    useEffect(() => {
        if (source === target) setSource((availableSources[0] || {}).name || '');
    }, [availableSources, source, target]);

    const upload = async (mergeData, files, startedFor) => {
        const {buildProjectArtifactsFromFileEntries} = await import('../../lib/git/mwp.js');
        const artifacts = await buildProjectArtifactsFromFileEntries(
            [...files].map(([path, fileData]) => ({path, data: fileData}))
        );
        if (!stillActive(startedFor)) return;
        await api.uploadBranchMerge(startedFor, {
            sb3: artifacts.sb3,
            mergeTree: artifacts.tree,
            expectedRevision: mergeData.expectedRevision,
            sourceBranch: mergeData.sourceBranch,
            targetBranch: mergeData.targetBranch,
            sourceHead: mergeData.sourceHead,
            targetHead: mergeData.targetHead
        });
        const refreshParent = currentId.current === startedFor && onChange ? onChange() : Promise.resolve();
        if (!stillActive(startedFor)) {
            await refreshParent;
            return;
        }
        setSession(null);
        setNotice(communityText('Merged {value1} into {value2}.', {value1: mergeData.sourceBranch, value2: mergeData.targetBranch}));
        await Promise.all([load(), refreshParent]);
    };

    const failMerge = async (failure, fallback, startedFor) => {
        if (!stillActive(startedFor)) return;
        if (failure.code === 'uncommitted_changes') {
            setSession(null);
            setMergeError((
                <React.Fragment>
                    {communityText('Commit your saved changes before merging branches.')}
                    {' '}
                    <a href={editorUrl({platformProject: startedFor})}>{communityText('Open in editor')}</a>
                </React.Fragment>
            ));
            return;
        }
        if (failure.code === 'branch_head_changed' || failure.code === 'head_changed') {
            setMergeError(communityText('A branch changed while you were merging. Merge again to include the latest changes.'));
            setSession(null);
            await Promise.all([load(), onChange ? onChange() : Promise.resolve()]);
            return;
        }
        if (failure.status === 403) {
            setMergeError(communityText('Only project owners and maintainers can merge branches.'));
            setSession(null);
            await Promise.all([load(), onChange ? onChange() : Promise.resolve()]);
            return;
        }
        if (failure.status === 404) {
            setMergeError(
                failure.message === 'branch not found' ?
                    communityText('One of these branches no longer exists.') :
                    fallback
            );
            setSession(null);
            await Promise.all([load(), onChange ? onChange() : Promise.resolve()]);
            return;
        }
        setMergeError(failure.message || fallback);
    };

    const merge = async () => {
        if (!source || !target || source === target || busy || session) return;
        const startedFor = id;
        setBusy('merge');
        setError('');
        setMergeError('');
        setNotice('');
        try {
            const mergeData = await api.mergeBranches(startedFor, source, target);
            if (!stillActive(startedFor)) return;
            if (mergeData.merge.alreadyMerged) {
                setNotice(communityText('{value1} is already included in {value2}.', {value1: source, value2: target}));
                return;
            }
            const prepared = await materializeMerge(mergeData);
            if (!stillActive(startedFor)) return;
            if (prepared.conflicts.length || prepared.binaryConflicts.length) {
                setSession({...prepared, data: mergeData});
            } else {
                await upload(mergeData, prepared.files, startedFor);
            }
        } catch (prepareError) {
            await failMerge(prepareError, communityText('Could not merge the branches.'), startedFor);
        } finally {
            if (stillActive(startedFor)) setBusy('');
        }
    };

    const resolve = async () => {
        if (!session || busy) return;
        const startedFor = id;
        setBusy('merge');
        setError('');
        setMergeError('');
        try {
            const unresolvedText = unresolvedTextConflict(session);
            if (unresolvedText) {
                setMergeError(communityText('Resolve the conflict in {value1}.', {value1: unresolvedText.path}));
                return;
            }
            const unresolved = unresolvedBinaryConflict(session);
            if (unresolved) {
                setMergeError(communityText('Choose a version for {value1}.', {value1: unresolved.path}));
                return;
            }
            await upload(session.data, resolvedMergeFiles(session), startedFor);
        } catch (resolveError) {
            await failMerge(resolveError, communityText('Could not resolve the merge.'), startedFor);
        } finally {
            if (stillActive(startedFor)) setBusy('');
        }
    };

    const finishManagementAction = async (message, startedFor) => {
        const refreshParent = currentId.current === startedFor && onChange ? onChange() : Promise.resolve();
        if (!stillActive(startedFor)) {
            await refreshParent;
            return;
        }
        setEditingBranch('');
        setRenamedBranch('');
        setDeletingBranch('');
        setNotice(message);
        await Promise.all([load(), refreshParent]);
    };

    const createBranch = async event => {
        event.preventDefault();
        const name = newBranch.trim();
        if (!name || !newBranchFrom || busy || session) return;
        const startedFor = id;
        setBusy('create');
        setError('');
        setMergeError('');
        setNotice('');
        try {
            await api.createBranch(startedFor, name, newBranchFrom);
            if (stillActive(startedFor)) setNewBranch('');
            await finishManagementAction(
                communityText('Created {value1} from {value2}.', {value1: name, value2: newBranchFrom}),
                startedFor
            );
        } catch (createError) {
            if (stillActive(startedFor)) setError(createError.message || communityText('Could not create the branch.'));
        } finally {
            if (stillActive(startedFor)) setBusy('');
        }
    };

    const beginRename = branch => {
        setDeletingBranch('');
        setEditingBranch(branch);
        setRenamedBranch(branch);
        setError('');
        setMergeError('');
        setNotice('');
    };

    const renameBranch = async branch => {
        const name = renamedBranch.trim();
        if (!name || name === branch || busy || session) return;
        const startedFor = id;
        setBusy(`rename:${branch}`);
        setError('');
        setMergeError('');
        setNotice('');
        try {
            await api.renameBranch(startedFor, branch, name);
            await finishManagementAction(
                communityText('Renamed {value1} to {value2}.', {value1: branch, value2: name}),
                startedFor
            );
        } catch (renameError) {
            if (stillActive(startedFor)) setError(renameError.message || communityText('Could not rename the branch.'));
        } finally {
            if (stillActive(startedFor)) setBusy('');
        }
    };

    const deleteBranch = async branch => {
        if (busy || session) return;
        const startedFor = id;
        setBusy(`delete:${branch}`);
        setError('');
        setMergeError('');
        setNotice('');
        try {
            await api.deleteBranch(startedFor, branch);
            await finishManagementAction(
                communityText('Deleted {value1}.', {value1: branch}),
                startedFor
            );
        } catch (deleteError) {
            if (stillActive(startedFor)) setError(deleteError.message || communityText('Could not delete the branch.'));
        } finally {
            if (stillActive(startedFor)) setBusy('');
        }
    };

    const updateText = (path, content) => setSession(current => withTextResolution(current, path, content));
    const chooseBinary = (path, choice) => setSession(current => withBinaryChoice(current, path, choice));

    const locked = Boolean(busy) || Boolean(session);

    if (!data) return <StatusMessage compact>{communityText('Loading branches…')}</StatusMessage>;

    return (
        <div className={styles.panel}>
            <SectionHeading
                icon={GitBranch}
                title={communityText('Branches')}
                lead={communityText('Each branch points to its latest saved project version.')}
            />

            {canManage && branches.length ? (
                <form className={styles.createBox} onSubmit={createBranch}>
                    <label>
                        <span>{communityText('New branch name')}</span>
                        <input
                            type="text"
                            value={newBranch}
                            maxLength={100}
                            placeholder={communityText('feature-name')}
                            disabled={locked}
                            onChange={event => setNewBranch(event.target.value)}
                        />
                    </label>
                    <label>
                        <span>{communityText('Start from')}</span>
                        <SelectMenu
                            disabled={locked}
                            options={branches.map(branch => ({value: branch.name, label: branch.name}))}
                            value={newBranchFrom}
                            onChange={setNewBranchFrom}
                        />
                    </label>
                    <Button type="submit" variant="primary" busy={busy === 'create'} busyLabel={communityText('Creating…')} disabled={!newBranch.trim() || !newBranchFrom || locked}>
                        <Plus size={16} />
                        {communityText('Create branch')}
                    </Button>
                </form>
            ) : null}

            {canManage && branches.length > 1 && !session ? (
                <section className={styles.mergeBox}>
                    <div className={styles.mergeFields}>
                        <label>
                            <span>{communityText('Merge')}</span>
                            <SelectMenu
                                options={availableSources.map(branch => ({value: branch.name, label: branch.name}))}
                                value={source}
                                onChange={setSource}
                            />
                        </label>
                        <span>{communityText('into')}</span>
                        <label>
                            <span className={styles.srOnly}>{communityText('Target branch')}</span>
                            <SelectMenu
                                options={branches.map(branch => ({value: branch.name, label: branch.name}))}
                                value={target}
                                onChange={setTarget}
                            />
                        </label>
                        <Button variant="primary" onClick={merge} busy={busy === 'merge'} busyLabel={communityText('Merging…')} disabled={!source || !target || locked}>
                            <GitMerge size={16} />
                            {communityText('Merge branches')}
                        </Button>
                    </div>
                    <p>{communityText('The project switches to the target branch after the merge.')}</p>
                </section>
            ) : null}

            {error ? <Notice variant="error" className={styles.message}>{error}</Notice> : null}
            {mergeError && !session ? <Notice variant="error" className={styles.message}>{mergeError}</Notice> : null}
            {notice ? <Notice variant="success" className={styles.message}>{notice}</Notice> : null}

            {session ? (
                <MergeConflicts
                    title={communityText('Resolve merge conflicts')}
                    lead={communityText('Edit text conflicts and choose which branch to keep for assets.')}
                    conflicts={session.conflicts}
                    binaryConflicts={session.binaryConflicts}
                    keepLabel={communityText('Keep {value1}', {value1: session.data.targetBranch})}
                    useLabel={communityText('Use {value1}', {value1: session.data.sourceBranch})}
                    submitLabel={communityText('Save resolutions and merge')}
                    busy={busy === 'merge'}
                    busyLabel={communityText('Merging…')}
                    error={mergeError}
                    focusOnMount
                    onTextChange={updateText}
                    onChoose={chooseBinary}
                    onSubmit={resolve}
                    actions={(
                        <Button
                            disabled={busy === 'merge'}
                            onClick={() => {
                                setSession(null);
                                setMergeError('');
                            }}
                        >
                            {communityText('Cancel')}
                        </Button>
                    )}
                />
            ) : null}

            <div className={styles.list}>
                {branches.map(branch => (
                    <article className={styles.branch} key={branch.name}>
                        <GitBranch size={18} />
                        <div className={styles.branchDetails}>
                            {editingBranch === branch.name ? (
                                <form
                                    className={styles.renameForm}
                                    onSubmit={event => {
                                        event.preventDefault();
                                        renameBranch(branch.name);
                                    }}
                                >
                                    <input
                                        autoFocus
                                        type="text"
                                        value={renamedBranch}
                                        maxLength={100}
                                        aria-label={communityText('New name for {value1}', {value1: branch.name})}
                                        disabled={locked}
                                        onChange={event => setRenamedBranch(event.target.value)}
                                    />
                                    <button type="submit" title={communityText('Save branch name')} disabled={!renamedBranch.trim() || renamedBranch.trim() === branch.name || locked}><Check size={15} /></button>
                                    <button type="button" title={communityText('Cancel rename')} disabled={locked} onClick={() => setEditingBranch('')}><X size={15} /></button>
                                </form>
                            ) : <strong>{branch.name}</strong>}
                            {branch.message ? <span>{branch.message}</span> : null}
                        </div>
                        <code>{branch.head.slice(0, 7)}</code>
                        {branch.date ? <time>{formatDate(branch.date)}</time> : null}
                        <span className={styles.status}>
                            {branch.current ? <span className={styles.current}>{communityText('Current')}</span> : null}
                        </span>
                        {canManage ? (
                            <div className={styles.actions}>
                                <button type="button" title={communityText('Rename {value1}', {value1: branch.name})} disabled={locked} onClick={() => beginRename(branch.name)}><Pencil size={15} /></button>
                                {!branch.current ? (
                                    deletingBranch === branch.name ? (
                                        <span className={styles.deleteConfirm}>
                                            {communityText('Delete?')}
                                            <button type="button" disabled={locked} onClick={() => deleteBranch(branch.name)}>{communityText('Yes')}</button>
                                            <button type="button" disabled={locked} onClick={() => setDeletingBranch('')}>{communityText('No')}</button>
                                        </span>
                                    ) : (
                                        <button
                                            type="button"
                                            className={styles.deleteButton}
                                            title={communityText('Delete {value1}', {value1: branch.name})}
                                            disabled={locked}
                                            onClick={() => {
                                                setEditingBranch('');
                                                setDeletingBranch(branch.name);
                                            }}
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    )
                                ) : null}
                            </div>
                        ) : null}
                    </article>
                ))}
                {!branches.length ? (
                    <EmptyState compact icon={GitBranch} title={communityText('No branches yet')}>
                        {communityText('This project does not have saved branch history yet.')}
                    </EmptyState>
                ) : null}
            </div>
        </div>
    );
};

export default ProjectBranches;
