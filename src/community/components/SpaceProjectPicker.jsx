import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Check, FolderPlus, Plus, Search, X} from 'lucide-react';
import api from '../api';
import {useUser} from '../UserContext.jsx';
import ProjectThumbnail from './ProjectThumbnail.jsx';
import Button from './ui/Button.jsx';
import EmptyState from './ui/EmptyState.jsx';
import IconButton from './ui/IconButton.jsx';
import Notice from './ui/Notice.jsx';
import SectionHeading from './ui/SectionHeading.jsx';
import StatusMessage from './ui/StatusMessage.jsx';
import UnderlineTabs from './UnderlineTabs.jsx';
import {tabPanelProps} from './SectionTabs.jsx';
import UserLink from './UserLink.jsx';
import useLatest from '../use-latest.js';
import styles from '../pages/Spaces.module.css';

const projectIdsForSpace = space => new Set([
    ...(space.projectIds || []),
    ...((space.projects || []).map(project => project.id))
]);

const SpaceProjectPicker = ({space, onAdded}) => {
    const {text: communityText, rich: communityRich} = useCommunityText();
    const {user, login} = useUser();
    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState('mine');
    const [mine, setMine] = useState(null);
    const [mineOffset, setMineOffset] = useState(0);
    const [mineTotal, setMineTotal] = useState(0);
    const [mineMoreBusy, setMineMoreBusy] = useState(false);
    const [mineMoreError, setMineMoreError] = useState(false);
    const [mineError, setMineError] = useState('');
    const [mineAttempt, setMineAttempt] = useState(0);
    const [results, setResults] = useState([]);
    const [query, setQuery] = useState('');
    const [searching, setSearching] = useState(false);
    const [adding, setAdding] = useState('');
    const [error, setError] = useState('');
    const username = (user && user.username) || '';
    const actionContext = `${space._id}\u0000${username}`;
    const currentContext = useRef(actionContext);
    currentContext.current = actionContext;
    const actionLocks = useRef(new Set());
    const beginSearch = useLatest();
    const existingIds = useMemo(() => projectIdsForSpace(space), [space]);

    useEffect(() => {
        beginSearch();
        setAdding('');
        setSearching(false);
        setError('');
    }, [actionContext, beginSearch]);

    useEffect(() => {
        if (!open || !username) {
            setMine(null);
            setMineError('');
            return () => {};
        }
        let active = true;
        setMine(null);
        setMineOffset(0);
        setMineTotal(0);
        setMineMoreBusy(false);
        setMineMoreError(false);
        setMineError('');
        api.myProjectPage(username, {offset: 0, limit: 24})
            .then(data => {
                if (active) {
                    setMine((data.projects || [])
                        .filter(project => project.shared || project.visibility === 'unlisted'));
                    setMineOffset(Number.isFinite(data.nextOffset) ? data.nextOffset : (data.projects || []).length);
                    setMineTotal(Number.isFinite(data.total) ? data.total : (data.projects || []).length);
                }
            })
            .catch(() => {
                if (active) setMineError(communityText('Could not load your projects.'));
            });
        return () => {
            active = false;
        };
    }, [mineAttempt, open, username]);

    const loadMoreMine = async () => {
        if (mineMoreBusy || mineOffset >= mineTotal) return;
        const context = actionContext;
        setMineMoreBusy(true);
        setMineMoreError(false);
        try {
            const data = await api.myProjectPage(username, {offset: mineOffset, limit: 24});
            if (currentContext.current !== context) return;
            const eligible = (data.projects || [])
                .filter(project => project.shared || project.visibility === 'unlisted');
            setMine(current => {
                const byId = new Map((current || []).map(project => [project.id, project]));
                eligible.forEach(project => byId.set(project.id, project));
                return Array.from(byId.values());
            });
            setMineOffset(Number.isFinite(data.nextOffset) ? data.nextOffset : mineOffset + (data.projects || []).length);
            setMineTotal(Number.isFinite(data.total) ? data.total : mineTotal);
        } catch (e) {
            if (currentContext.current === context) setMineMoreError(true);
        } finally {
            if (currentContext.current === context) setMineMoreBusy(false);
        }
    };

    const show = () => {
        if (!user) {
            login();
            return;
        }
        setOpen(true);
    };

    const search = async event => {
        event.preventDefault();
        const value = query.trim();
        if (!value) return;
        const actionKey = `${actionContext}\u0000search`;
        if (actionLocks.current.has(actionKey)) return;
        actionLocks.current.add(actionKey);
        const fresh = beginSearch();
        setSearching(true);
        setError('');
        try {
            const data = await api.explore({q: value, sort: 'recent', limit: 18, ai: '', built: ''});
            fresh(setResults)(data.projects || []);
        } catch (e) {
            fresh(setError)(e.message || communityText('Could not search projects.'));
        } finally {
            actionLocks.current.delete(actionKey);
            fresh(setSearching)(false);
        }
    };

    const add = async project => {
        const context = actionContext;
        const actionKey = `${context}\u0000add`;
        if (actionLocks.current.has(actionKey)) return;
        actionLocks.current.add(actionKey);
        setAdding(project.id);
        setError('');
        try {
            await api.addSpaceProject(space._id, project.id);
            if (currentContext.current === context) await onAdded();
        } catch (e) {
            if (currentContext.current === context) {
                setError(e.message || communityText('Could not add this project.'));
            }
        } finally {
            actionLocks.current.delete(actionKey);
            if (currentContext.current === context) setAdding('');
        }
    };

    const projects = tab === 'mine' ? (mine || []) : results;

    if (!open) {
        return <Button onClick={show}><Plus size={16} />{communityText('Add projects')}</Button>;
    }

    return (
        <section className={styles.projectPicker}>
            <SectionHeading
                as="h3"
                icon={FolderPlus}
                title={communityText('Add projects')}
                lead={communityText('Choose one of your shared or unlisted projects, or search public projects.')}
                actions={(
                    <IconButton
                        variant="secondary"
                        className={styles.iconButton}
                        disabled={Boolean(adding)}
                        onClick={() => setOpen(false)}
                        label={communityText('Close project picker')}
                    ><X size={18} /></IconButton>
                )}
            />
            <UnderlineTabs
                items={[
                    {key: 'mine', label: communityText('Your projects')},
                    ...(space.canManage ? [{key: 'search', label: communityText('Search')}] : [])
                ]}
                value={tab}
                onChange={setTab}
                className={styles.pickerTabs}
                ariaLabel={communityText('Project sources')}
                idPrefix="space-picker"
            />
            <div {...tabPanelProps('space-picker', tab)}>
                {tab === 'search' ? (
                    <form className={styles.projectSearch} onSubmit={search}>
                        <Search size={16} />
                        <input
                            value={query}
                            disabled={searching}
                            onChange={event => setQuery(event.target.value)}
                            placeholder={communityText('Search by title, creator, or tag')}
                        />
                        <Button type="submit" variant="secondary" busy={searching} busyLabel={communityText('Searching…')}>{communityText('Search')}</Button>
                    </form>
                ) : null}
                {error ? <Notice variant="error">{error}</Notice> : null}
                {tab === 'mine' && mine === null && !mineError ? (
                    <StatusMessage compact>{communityText('Loading your projects…')}</StatusMessage>
                ) : null}
                {tab === 'mine' && mineError ? (
                    <StatusMessage compact error onRetry={() => setMineAttempt(attempt => attempt + 1)}>{mineError}</StatusMessage>
                ) : null}
                {tab === 'search' && !results.length && !searching ? (
                    <EmptyState compact icon={Search} title={communityText('No results yet')}>
                        {communityText('Search for a public project to add.')}
                    </EmptyState>
                ) : null}
                {tab === 'mine' && mine && !mine.length && !mineError && mineOffset >= mineTotal ? (
                    <EmptyState compact icon={FolderPlus} title={communityText('No projects to add')}>
                        {communityText('You do not have any shared or unlisted projects yet.')}
                    </EmptyState>
                ) : null}
                <div className={styles.pickerResults}>
                    {projects.map(project => {
                        const added = existingIds.has(project.id);
                        return (
                            <article key={project.id} className={styles.pickerProject}>
                                <ProjectThumbnail project={project} className={styles.pickerThumb} fallbackClassName={styles.pickerThumbFallback} lazy />
                                <div>
                                    <strong>{project.title}</strong>
                                    <span>{communityRich('by {user}', {
                                        user: <UserLink username={project.owner}>{project.owner}</UserLink>
                                    })}</span>
                                    {project.visibility === 'unlisted' ? <small>{communityText('Unlisted')}</small> : null}
                                </div>
                                <Button
                                    variant="secondary"
                                    disabled={added || Boolean(adding)}
                                    busy={adding === project.id}
                                    busyLabel={communityText('Adding…')}
                                    onClick={() => add(project)}
                                >
                                    {added ? <><Check size={14} />{communityText('Added')}</> : <><Plus size={14} />{communityText('Add')}</>}
                                </Button>
                            </article>
                        );
                    })}
                </div>
                {tab === 'mine' && mineOffset < mineTotal ? (
                    <Button variant="secondary" busy={mineMoreBusy} busyLabel={communityText('Loading…')} onClick={loadMoreMine}>{communityText('Load more projects')}</Button>
                ) : null}
                {tab === 'mine' && mineMoreError ? (
                    <Notice variant="error">{communityText('Could not load more projects. Try again.')}</Notice>
                ) : null}
            </div>
        </section>
    );
};

SpaceProjectPicker.propTypes = {
    space: PropTypes.object.isRequired,
    onAdded: PropTypes.func.isRequired
};

export {projectIdsForSpace};
export default SpaceProjectPicker;
