import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
/* eslint-disable max-len */
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Link, useNavigate, useSearchParams} from 'react-router-dom';
import {Gavel, Layers3, Trophy, Library, Plus, Star} from 'lucide-react';
import api from '../api';
import {useUser} from '../UserContext.jsx';
import usePublishableOrgs, {ownerOptions} from '../use-publishable-orgs.js';
import Button from '../components/ui/Button.jsx';
import EmptyState, {SignInPrompt} from '../components/ui/EmptyState.jsx';
import Notice from '../components/ui/Notice.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import ChallengeCalendar from '../components/ChallengeCalendar.jsx';
import SpaceCard from '../components/SpaceCard.jsx';
import {CardRow, CardRowSkeleton} from '../components/GameCard.jsx';
import SectionHeader, {SectionSearch} from '../components/SectionHeader.jsx';
import styles from './Spaces.module.css';
import SelectMenu from '../../components/dropdown/select-menu.jsx';
import visibilityOptions from '../visibility-options.js';

const KINDS = [
    {key: 'mine', label: 'Your spaces'},
    {key: 'studio', label: 'Studios'},
    {key: 'challenge', label: 'Challenges'},
    {key: 'collection', label: 'Collections'}
];

const KIND_ICONS = {studio: Layers3, challenge: Trophy, collection: Library};
const KIND_LABELS = {studio: 'Studio', challenge: 'Challenge', collection: 'Collection'};
const KIND_DESCRIPTIONS = {
    studio: 'Join a studio to share projects, discuss ideas and take part in events.',
    challenge: 'A timed event where people make projects around a prompt.',
    collection: 'A curated project list with submissions closed by default.'
};
const PAGE_SIZE = 24;
const mergeSpaces = (current, incoming) => {
    const byId = new Map(current.map(space => [space._id, space]));
    incoming.forEach(space => byId.set(space._id, space));
    return [...byId.values()];
};
const withSpaceQuery = (params, query) => {
    const next = new URLSearchParams(params);
    const normalized = query.trim();
    if (normalized) next.set('q', normalized);
    else next.delete('q');
    return next;
};

const normalizeSpaceParams = currentParams => {
    const next = new URLSearchParams(currentParams);
    const kind = next.get('kind');
    if (!KINDS.some(item => item.key === kind) || kind === 'studio') next.delete('kind');
    const query = (next.get('q') || '').trim();
    if (query) next.set('q', query);
    else next.delete('q');
    const org = (next.get('org') || '').trim();
    if (org) next.set('org', org);
    else next.delete('org');
    next.delete('group');
    if (next.get('create') !== '1') next.delete('create');
    return next;
};

const withSpaceCreate = (currentParams, open) => {
    const next = new URLSearchParams(currentParams);
    if (open) next.set('create', '1');
    else {
        next.delete('create');
        next.delete('org');
    }
    return next;
};

const challengeDatesValid = (startsAt, endsAt) => {
    const start = new Date(startsAt).getTime();
    const end = new Date(endsAt).getTime();
    return start > 0 && end > start;
};
const spaceCreatePayload = form => ({
    ...form,
    title: form.title.trim(),
    description: form.description.trim(),
    startsAt: form.kind === 'challenge' && form.startsAt ? new Date(form.startsAt).getTime() : 0,
    endsAt: form.kind === 'challenge' && form.endsAt ? new Date(form.endsAt).getTime() : 0,
    votingMode: form.kind === 'challenge' && form.votingMode === 'audience' ? 'audience' : 'judges',
    openSubmissions: form.kind !== 'collection'
});

const spaceOwnerField = ({org, orgs, loaded, failed}) => {
    const match = org ? orgs.find(choice => choice.username.toLowerCase() === org.toLowerCase()) : null;
    const offered = !org || Boolean(match);
    const settled = loaded && !failed;
    return {
        canonical: match && match.username !== org ? match.username : '',
        pending: settled ? '' : org,
        drop: settled && !offered,
        unverified: loaded && failed && Boolean(org)
    };
};

const Spaces = () => {
    const {text: communityText} = useCommunityText();
    const {user, login} = useUser();
    const viewerName = (user && user.username) || '';
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const requestedKind = searchParams.get('kind') || 'studio';
    const kind = KINDS.some(item => item.key === requestedKind) ? requestedKind : 'studio';
    const requestedQuery = searchParams.get('q') || '';
    const requestedOrg = searchParams.get('org') || '';
    const createKind = ['studio', 'challenge', 'collection'].includes(searchParams.get('kind')) ? searchParams.get('kind') : 'studio';
    const [spaces, setSpaces] = useState([]);
    const [query, setQuery] = useState(requestedQuery);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [total, setTotal] = useState(0);
    const [loadingMore, setLoadingMore] = useState(false);
    const [loadMoreError, setLoadMoreError] = useState('');
    const creating = searchParams.get('create') === '1';
    const [createBusy, setCreateBusy] = useState(false);
    const [form, setForm] = useState({title: '', description: '', kind: createKind, visibility: 'public', startsAt: '', endsAt: '', votingMode: 'judges', org: requestedOrg});
    const [error, setError] = useState('');
    const [droppedOrg, setDroppedOrg] = useState('');
    const {orgs: publishOrgs, loaded: orgsLoaded, failed: orgsFailed, retry: retryOrgs} = usePublishableOrgs(creating ? viewerName : '');
    const ownerField = spaceOwnerField({org: form.org, orgs: publishOrgs, loaded: orgsLoaded && Boolean(viewerName), failed: orgsFailed});
    const ownerChoices = viewerName ? ownerOptions({
        selfLabel: communityText('You (@{username})', {username: viewerName}),
        orgs: publishOrgs,
        current: ownerField.pending
    }) : [];
    const loadSequence = useRef(0);
    const createLocks = useRef(new Set());
    const currentViewer = useRef(viewerName);
    currentViewer.current = viewerName;
    const updateForm = (field, value) => setForm(current => ({...current, [field]: value}));

    useEffect(() => {
        const normalized = normalizeSpaceParams(searchParams);
        if (normalized.toString() !== searchParams.toString()) setSearchParams(normalized, {replace: true});
    }, [searchParams, setSearchParams]);

    const load = useCallback((search = '', offset = 0) => {
        const sequence = loadSequence.current + 1;
        loadSequence.current = sequence;
        const initial = offset === 0;
        if (initial) {
            setLoading(true);
            setLoadingMore(false);
            setFailed(false);
            setSpaces([]);
            setLoadMoreError('');
        } else {
            setLoadingMore(true);
            setLoadMoreError('');
        }
        const request = kind === 'mine' ?
            (user ? api.mySpaces() : Promise.resolve({spaces: []})) :
            api.spaces({kind, q: search, offset, limit: PAGE_SIZE});
        request
            .then(data => {
                if (loadSequence.current !== sequence) return;
                const result = data.spaces || [];
                const normalizedSearch = search.trim().toLowerCase();
                const filtered = kind === 'mine' && normalizedSearch ?
                    result.filter(space => `${space.title} ${space.description} ${space.owner}`.toLowerCase().includes(normalizedSearch)) :
                    result;
                setSpaces(current => (initial ? filtered : mergeSpaces(current, filtered)));
                setTotal(kind === 'mine' ? filtered.length : Number(data.total) || 0);
            })
            .catch(() => {
                if (loadSequence.current !== sequence) return;
                if (initial) setFailed(true);
                else setLoadMoreError(communityText('Could not load more spaces.'));
            })
            .finally(() => {
                if (loadSequence.current !== sequence) return;
                if (initial) setLoading(false);
                else setLoadingMore(false);
            });
    }, [kind, user]);

    useEffect(() => setQuery(requestedQuery), [requestedQuery]);
    useEffect(() => load(requestedQuery), [load, requestedQuery]);
    useEffect(() => {
        if (!creating) return;
        setForm(current => ({...current, kind: createKind, org: requestedOrg}));
        setDroppedOrg('');
    }, [createKind, creating, requestedOrg]);
    useEffect(() => {
        if (!creating) setError('');
    }, [creating]);
    useEffect(() => {
        if (ownerField.canonical) setForm(current => ({...current, org: ownerField.canonical}));
    }, [ownerField.canonical]);
    useEffect(() => {
        if (!ownerField.drop) return;
        setDroppedOrg(form.org);
        setForm(current => ({...current, org: ''}));
    }, [form.org, ownerField.drop]);
    useEffect(() => {
        setCreateBusy(false);
        setError('');
        setDroppedOrg('');
        if (creating) setForm(current => ({...current, org: requestedOrg}));
    }, [viewerName]);

    const create = async event => {
        event.preventDefault();
        if (!user) {
            login();
            return;
        }
        const payload = spaceCreatePayload(form);
        if (!payload.title) {
            setError(communityText('Enter a name for this space.'));
            return;
        }
        if (form.kind === 'challenge' && !challengeDatesValid(form.startsAt, form.endsAt)) {
            setError(communityText('Submissions must close after they open.'));
            return;
        }
        const actionViewer = viewerName;
        if (createLocks.current.has(actionViewer)) return;
        createLocks.current.add(actionViewer);
        setCreateBusy(true);
        setError('');
        try {
            const data = await api.createSpace(payload);
            if (currentViewer.current === actionViewer) {
                setForm({title: '', description: '', kind: 'studio', visibility: 'public', startsAt: '', endsAt: '', votingMode: 'judges', org: ''});
                navigate(`/spaces/${data.space._id}/manage`);
            }
        } catch (e) {
            if (currentViewer.current === actionViewer) {
                setError(e.message || communityText('Could not create the space.'));
            }
        } finally {
            createLocks.current.delete(actionViewer);
            if (currentViewer.current === actionViewer) setCreateBusy(false);
        }
    };

    return (
        <main className={`${styles.page} ${styles.browsePage}`}>
            <SectionHeader
                active={kind === 'mine' ? 'studios' : `${kind}s`}
                lead={kind === 'mine' ? communityText('Spaces you own, curate, join, follow, or have been invited to.') : communityText(KIND_DESCRIPTIONS[kind])}
                actions={(
                    <React.Fragment>
                        {kind !== 'mine' ? <Button as={Link} to="/spaces?kind=mine">{communityText('Your spaces')}</Button> : null}
                        <Button
                            variant="primary"
                            disabled={createBusy}
                            onClick={() => (user ? setSearchParams(withSpaceCreate(searchParams, !creating)) : login())}
                        >
                            <Plus size={16} />{communityText('New space')}</Button>
                    </React.Fragment>
                )}
            >
                <SectionSearch
                    ariaLabel={kind === 'mine' ? communityText('Search your spaces') : communityText('Search spaces')}
                    value={query}
                    onChange={setQuery}
                    onSubmit={value => {
                        if (value.trim() === requestedQuery) load(requestedQuery);
                        else setSearchParams(withSpaceQuery(searchParams, value));
                    }}
                />
            </SectionHeader>

            {creating ? (
                <form className={styles.form} onSubmit={create} aria-busy={createBusy}>
                    <SectionHeading icon={Plus} title={communityText('Create a space')} />
                    <label>
                        <span>{communityText('Name')}</span>
                        <input value={form.title} disabled={createBusy} maxLength={100} required onChange={event => updateForm('title', event.target.value)} />
                    </label>
                    <label>
                        <span>{communityText('What is it for?')}</span>
                        <textarea value={form.description} disabled={createBusy} maxLength={5000} onChange={event => updateForm('description', event.target.value)} />
                    </label>
                    <fieldset className={styles.typeChoices} disabled={createBusy}>
                        <legend>{communityText('Type')}</legend>
                        <div>
                            {Object.keys(KIND_DESCRIPTIONS).map(key => {
                                const Icon = KIND_ICONS[key];
                                return (
                                    <label key={key} className={form.kind === key ? styles.typeChoiceActive : styles.typeChoice}>
                                        <input type="radio" name="space-kind" value={key} checked={form.kind === key} onChange={event => updateForm('kind', event.target.value)} />
                                        <Icon size={18} />
                                        <span><strong>{communityText(KIND_LABELS[key])}</strong><small>{communityText(KIND_DESCRIPTIONS[key])}</small></span>
                                    </label>
                                );
                            })}
                        </div>
                    </fieldset>
                    <label>
                        <span>{communityText('Visibility')}</span>
                        <SelectMenu
                            disabled={createBusy}
                            options={visibilityOptions(communityText)}
                            value={form.visibility}
                            onChange={value => updateForm('visibility', value)}
                        />
                    </label>
                    {ownerChoices.length > 1 ? (
                        <label>
                            <span>{communityText('Owner')}</span>
                            <SelectMenu
                                disabled={createBusy}
                                options={ownerChoices}
                                value={form.org}
                                onChange={value => updateForm('org', value)}
                            />
                        </label>
                    ) : null}
                    {form.kind === 'challenge' ? (
                        <div className={styles.formRow}>
                            <label><span>{communityText('Submissions open')}</span><input type="datetime-local" disabled={createBusy} required value={form.startsAt} onChange={event => updateForm('startsAt', event.target.value)} /></label>
                            <label><span>{communityText('Submissions close')}</span><input type="datetime-local" disabled={createBusy} required value={form.endsAt} onChange={event => updateForm('endsAt', event.target.value)} /></label>
                        </div>
                    ) : null}
                    {form.kind === 'challenge' ? (
                        <fieldset className={`${styles.typeChoices} ${styles.votingChoices}`} disabled={createBusy}>
                            <legend>{communityText('Who picks the winner?')}</legend>
                            <div>
                                <label className={form.votingMode === 'audience' ? styles.typeChoice : styles.typeChoiceActive}>
                                    <input type="radio" name="space-voting-mode" value="judges" checked={form.votingMode !== 'audience'} onChange={() => updateForm('votingMode', 'judges')} />
                                    <Gavel size={18} />
                                    <span><strong>{communityText('Judges')}</strong><small>{communityText('Invited judges score each entry from 1 to 10 against your criteria.')}</small></span>
                                </label>
                                <label className={form.votingMode === 'audience' ? styles.typeChoiceActive : styles.typeChoice}>
                                    <input type="radio" name="space-voting-mode" value="audience" checked={form.votingMode === 'audience'} onChange={() => updateForm('votingMode', 'audience')} />
                                    <Star size={18} />
                                    <span><strong>{communityText('Audience vote')}</strong><small>{communityText('Anyone signed in rates entries from 1 to 5 stars. The highest average wins. No judges needed.')}</small></span>
                                </label>
                            </div>
                        </fieldset>
                    ) : null}
                    {droppedOrg && !form.org ? (
                        <Notice variant="warning">{communityText('You can\'t publish for @{org}, so this space will be yours.', {org: droppedOrg})}</Notice>
                    ) : null}
                    {viewerName && orgsFailed && !form.org ? (
                        <Notice
                            variant="warning"
                            action={<Button variant="secondary" size="small" type="button" onClick={retryOrgs}>{communityText('Try again')}</Button>}
                        >{communityText('Could not load your organisations, so this space will be yours.')}</Notice>
                    ) : null}
                    {ownerField.unverified ? (
                        <Notice variant="warning">{communityText('Could not load your organisations, so creating this for @{org} may be refused.', {org: form.org})}</Notice>
                    ) : null}
                    {error ? <Notice variant="error">{error}</Notice> : null}
                    <div className={styles.actions}>
                        <Button variant="primary" type="submit" busy={createBusy} disabled={Boolean(viewerName) && !orgsLoaded} busyLabel={communityText('Creating…')}><Plus size={16} />{communityText('Create')}</Button>
                        <Button variant="secondary" type="button" disabled={createBusy} onClick={() => setSearchParams(withSpaceCreate(searchParams, false))}>{communityText('Cancel')}</Button>
                    </div>
                </form>
            ) : null}


            {loading ? (
                <div
                    role="status"
                    aria-busy="true"
                >
                    <span className={styles.srOnly}>{communityText('Loading spaces…')}</span>
                    <CardRowSkeleton count={8} />
                </div>
            ) : null}
            {failed ? <StatusMessage error onRetry={() => load(requestedQuery)}>{communityText('Could not load spaces.')}</StatusMessage> : null}
            {!loading && !failed && kind === 'mine' && !user ? (
                <SignInPrompt onSignIn={login} title={communityText('Sign in to see your spaces')}>
                    {communityText('Sign in to see spaces you own, curate, follow, or have been invited to.')}
                </SignInPrompt>
            ) : null}
            {!loading && !failed && !(kind === 'mine' && !user) && !spaces.length ? (
                <EmptyState icon={KIND_ICONS[kind] || Layers3} title={communityText('No spaces here yet')}>
                    {requestedQuery ? communityText('Try a different search term.') : communityText('Create a space to get started.')}
                </EmptyState>
            ) : null}
            {!loading && !failed && kind === 'challenge' && spaces.length ? <ChallengeCalendar spaces={spaces} /> : null}
            {spaces.length ? (
                <CardRow>
                    {spaces.map(space => (
                        <SpaceCard
                            key={space._id}
                            space={space}
                            showKind={kind === 'mine'}
                            to={`/spaces/${space._id}`}
                        />
                    ))}
                </CardRow>
            ) : null}
            {!loading && !failed && kind !== 'mine' && spaces.length < total ? (
                <div className={styles.more}>
                    <Button
                        busy={loadingMore}
                        busyLabel={communityText('Loading…')}
                        onClick={() => load(requestedQuery, spaces.length)}
                    >{communityText('Load more ({value1} left)', {value1: total - spaces.length})}</Button>
                    {loadMoreError ? <span role="alert">{loadMoreError}</span> : null}
                </div>
            ) : null}
        </main>
    );
};

export {withSpaceCreate, withSpaceQuery, challengeDatesValid, mergeSpaces, normalizeSpaceParams, spaceCreatePayload, spaceOwnerField};
export default Spaces;
