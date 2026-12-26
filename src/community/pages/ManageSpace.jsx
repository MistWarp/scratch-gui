import {formatCommunityMessage} from '../locale.js';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
/* eslint-disable max-len */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Link, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Building2, CalendarClock, Check, ExternalLink, Gavel, Image as ImageIcon, LayoutGrid, Plus, Search, Settings, Star, Trash2, Trophy, UserPlus, Users, X} from 'lucide-react';
import api from '../api';
import Avatar from '../components/Avatar.jsx';
import UserLink from '../components/UserLink.jsx';
import SpaceProjectPicker from '../components/SpaceProjectPicker.jsx';
import Button from '../components/ui/Button.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import {SignInPrompt} from '../components/ui/EmptyState.jsx';
import IconButton from '../components/ui/IconButton.jsx';
import Notice from '../components/ui/Notice.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import {SwitchRow} from '../components/ui/Switch.jsx';
import {useUser} from '../UserContext.jsx';
import usePublishableOrgs from '../use-publishable-orgs.js';
import {isOrgOwned, ownershipMovable} from '../components/OrgLabel.jsx';
import OrgMoveRow from '../components/OrgMoveRow.jsx';
import useLatest from '../use-latest.js';
import {formatDateTime} from '../format.js';
import styles from './Spaces.module.css';
import SelectMenu from '../../components/dropdown/select-menu.jsx';
import visibilityOptions from '../visibility-options.js';

const confirmationIcon = confirmation => {
    if (confirmation.type !== 'transfer-space') return Trash2;
    return confirmation.kind === 'org' || confirmation.kind === 'self' ? Building2 : Users;
};

const SECTIONS = [
    {key: 'general', label: 'General', Icon: Settings},
    {key: 'curators', label: 'Curators', Icon: Users},
    {key: 'projects', label: 'Projects', Icon: LayoutGrid},
    {key: 'danger', label: 'Danger zone', Icon: Trash2}
];

const CHALLENGE_SECTIONS = [
    {key: 'general', label: 'Details', Icon: Settings},
    {key: 'schedule', label: 'Schedule', Icon: CalendarClock},
    {key: 'judging', label: 'Judging', Icon: Gavel},
    {key: 'projects', label: 'Submissions', Icon: LayoutGrid},
    {key: 'curators', label: 'Host team', Icon: Users},
    {key: 'danger', label: 'Danger zone', Icon: Trash2}
];

const normalizeSpaceSectionParam = (value, kind, isOwner) => {
    const sections = kind === 'challenge' ? CHALLENGE_SECTIONS : SECTIONS;
    const allowed = sections.some(section => section.key === value && (value !== 'danger' || isOwner));
    return allowed ? value : 'general';
};

const spaceTimestamp = value => {
    const parsed = typeof value === 'number' ? value :
        typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : new Date(value).getTime();
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};
const dateTimeInput = value => {
    const parsed = spaceTimestamp(value);
    if (!parsed) return '';
    return new Date(parsed - (new Date(parsed).getTimezoneOffset() * 60000)).toISOString().slice(0, 16);
};
const scheduleIsValid = ({startsAt, endsAt, judgingEndsAt}) => {
    const start = spaceTimestamp(startsAt);
    const end = spaceTimestamp(endsAt);
    const judgingEnd = spaceTimestamp(judgingEndsAt);
    return start > 0 && end > start && judgingEnd > end;
};

const spaceConfirmationDetails = (confirmation, space) => {
    if (!confirmation || !space) return null;
    if (confirmation.type === 'remove-project') {
        return {
            title: formatCommunityMessage('Remove project?'),
            body: formatCommunityMessage('Remove {project} from {space}? The project itself will not be deleted.', {project: confirmation.project.title, space: space.title}),
            action: formatCommunityMessage('Remove project')
        };
    }
    if (confirmation.type === 'publish-results') {
        return {
            title: formatCommunityMessage('Publish final results?'),
            body: Number(space.judgingEndsAt) > Date.now() ?
                formatCommunityMessage('Voting and judging are still open. Publishing now closes them and reveals the final rankings to participants. You cannot hide the results again.') :
                formatCommunityMessage('This reveals the final rankings to participants. You cannot hide the results again.'),
            action: formatCommunityMessage('Publish results')
        };
    }
    if (confirmation.type === 'delete-space') {
        return {
            title: formatCommunityMessage('Delete {space}?', {space: space.title}),
            body: formatCommunityMessage('This permanently deletes the space. Its projects will not be deleted.'),
            action: formatCommunityMessage('Delete space')
        };
    }
    if (confirmation.type === 'transfer-space' && confirmation.kind === 'org') {
        return {
            title: formatCommunityMessage('Move space to an organisation?'),
            body: formatCommunityMessage('Move "{space}" to @{owner}? Members who can publish for the organisation will manage it.', {space: space.title, owner: confirmation.owner}),
            action: formatCommunityMessage('Move to @{owner}', {owner: confirmation.owner})
        };
    }
    if (confirmation.type === 'transfer-space' && confirmation.kind === 'self') {
        return {
            title: formatCommunityMessage('Move space to your account?'),
            body: formatCommunityMessage('Move "{space}" to your account? The organisation will no longer own it.', {space: space.title}),
            action: formatCommunityMessage('Move to your account')
        };
    }
    if (confirmation.type === 'transfer-space') {
        return {
            title: formatCommunityMessage('Transfer space?'),
            body: isOrgOwned(space) ?
                formatCommunityMessage('Transfer "{space}" to @{owner}? The organisation will no longer own it.', {space: space.title, owner: confirmation.owner}) :
                formatCommunityMessage('Transfer "{space}" to @{owner}? Your access may change.', {space: space.title, owner: confirmation.owner}),
            action: formatCommunityMessage('Transfer to @{owner}', {owner: confirmation.owner})
        };
    }
    return null;
};

const prepareThumbnail = file => new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;
        canvas.getContext('2d').drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
        URL.revokeObjectURL(url);
        canvas.toBlob(blob => {
            if (blob) resolve(blob);
            else reject(new Error('Could not process this image.'));
        }, 'image/png');
    };
    image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read this image.'));
    };
    image.src = url;
});

const buildSpacePatch = (form, section, criteriaLocked) => {
    const patch = {
        title: form.title,
        description: form.description,
        visibility: form.visibility,
        openSubmissions: form.openSubmissions,
        theme: form.theme,
        rules: form.rules
    };
    if (section === 'schedule') {
        Object.assign(patch, {
            startsAt: form.startsAt,
            endsAt: form.endsAt,
            judgingEndsAt: form.judgingEndsAt
        });
    }
    if (section === 'judging') {
        const votingMode = form.votingMode === 'audience' ? 'audience' : 'judges';
        patch.votingMode = votingMode;
        patch.communityVoting = form.communityVoting;
        if (!criteriaLocked && votingMode === 'judges') patch.criteria = form.criteria;
    }
    return patch;
};

const ManageSpace = () => {
    const {text: communityText, rich: communityRich} = useCommunityText();
    const {id} = useParams();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const requestedSection = searchParams.get('section');
    const {user, loading, login} = useUser();
    const viewerName = (user && user.username) || '';
    const loadContext = `${id}\u0000${viewerName}`;
    const [space, setSpace] = useState(null);
    const {orgs: publishOrgs, loaded: orgsLoaded, failed: orgsFailed, retry: retryOrgs} = usePublishableOrgs(space && space.isOwner ? viewerName : '');
    const [spaceLoadContext, setSpaceLoadContext] = useState('');
    const [form, setForm] = useState(null);
    const [active, setActive] = useState('general');
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');
    const [errorLoadContext, setErrorLoadContext] = useState('');
    const [inviteQuery, setInviteQuery] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [searching, setSearching] = useState(false);
    const [busyUser, setBusyUser] = useState('');
    const [busyProject, setBusyProject] = useState('');
    const [saving, setSaving] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [confirmation, setConfirmation] = useState(null);
    const [confirmationError, setConfirmationError] = useState('');
    const [thumbnailBusy, setThumbnailBusy] = useState(false);
    const [transferOwner, setTransferOwner] = useState('');
    const [transferBusy, setTransferBusy] = useState(false);
    const destructiveActionInFlight = useRef(new Set());
    const actionLocks = useRef(new Set());
    const currentLoadContext = useRef(loadContext);
    currentLoadContext.current = loadContext;
    const beginSearch = useLatest();
    const beginLoad = useLatest();

    const setRouteSection = useCallback((value, {replace = false} = {}) => {
        const next = new URLSearchParams(searchParams);
        if (value && value !== 'general') next.set('section', value);
        else next.delete('section');
        setSearchParams(next, {replace});
    }, [searchParams, setSearchParams]);

    const load = useCallback(() => {
        const fresh = beginLoad();
        return api.getSpaceManagement(id).then(fresh(data => {
            if (!data || !data.space) throw new Error('Space response was incomplete.');
            const endsAt = spaceTimestamp(data.space.endsAt);
            const loaded = {
                ...data.space,
                criteria: Array.isArray(data.space.criteria) && data.space.criteria.length ? data.space.criteria : [{id: 'overall', name: 'Overall', description: 'How strong is the entry as a whole?', weight: 1}],
                projects: Array.isArray(data.space.projects) ? data.space.projects : [],
                managers: Array.isArray(data.space.managers) ? data.space.managers : [],
                curatorInvites: Array.isArray(data.space.curatorInvites) ? data.space.curatorInvites : [],
                judges: Array.isArray(data.space.judges) ? data.space.judges : [],
                judgeInvites: Array.isArray(data.space.judgeInvites) ? data.space.judgeInvites : [],
                startsAt: spaceTimestamp(data.space.startsAt),
                endsAt,
                judgingEndsAt: spaceTimestamp(data.space.judgingEndsAt) || (endsAt ? endsAt + 604800000 : 0),
                theme: data.space.theme || '',
                rules: data.space.rules || '',
                votingMode: data.space.votingMode === 'audience' ? 'audience' : 'judges'
            };
            setSpace(loaded);
            setSpaceLoadContext(loadContext);
            setForm(loaded);
            setErrorLoadContext('');
            return loaded;
        }));
    }, [beginLoad, id, loadContext]);

    useEffect(() => {
        let activeRequest = true;
        setSpace(null);
        setForm(null);
        setError('');
        setBusyUser('');
        setBusyProject('');
        setSaving(false);
        setPublishing(false);
        setDeleting(false);
        setThumbnailBusy(false);
        setConfirmation(null);
        setConfirmationError('');
        if (loading || !viewerName) return () => {};
        load().catch(e => {
            if (activeRequest) {
                setErrorLoadContext(loadContext);
                setError(e.message || 'You cannot manage this space.');
            }
        });
        return () => {
            activeRequest = false;
        };
    }, [id, load, loading, viewerName]);

    useEffect(() => {
        if (!space) return;
        const normalized = normalizeSpaceSectionParam(requestedSection, space.kind, space.isOwner);
        setActive(normalized);
        const routeValue = normalized === 'general' ? '' : normalized;
        if ((requestedSection || '') !== routeValue) setRouteSection(routeValue, {replace: true});
    }, [requestedSection, setRouteSection, space]);

    useEffect(() => {
        const query = inviteQuery.trim();
        const fresh = beginSearch();
        if (query.length < 2 || !space || !space.isOwner) {
            setSuggestions([]);
            setSearching(false);
            return () => {};
        }
        setSearching(true);
        const timer = setTimeout(() => {
            api.searchUsers(query)
                .then(fresh(data => setSuggestions(data.users || [])))
                .catch(fresh(() => setSuggestions([])))
                .finally(fresh(() => setSearching(false)));
        }, 250);
        return () => clearTimeout(timer);
    }, [beginSearch, inviteQuery, space]);

    const updateForm = (field, value) => setForm(current => ({...current, [field]: value}));

    const beginAction = name => {
        const key = `${loadContext}\u0000${name}`;
        if (actionLocks.current.has(key)) return null;
        actionLocks.current.add(key);
        return key;
    };
    const releaseAction = key => actionLocks.current.delete(key);

    const uploadThumbnail = async event => {
        const input = event.currentTarget;
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        if (file.size > 1024 * 1024) {
            setError(communityText('Choose an image smaller than 1 MB.'));
            input.value = '';
            return;
        }
        const actionKey = beginAction('thumbnail');
        if (!actionKey) {
            input.value = '';
            return;
        }
        const context = loadContext;
        setThumbnailBusy(true);
        setError('');
        setStatus('');
        try {
            const thumbnail = await prepareThumbnail(file);
            await api.setSpaceThumbnail(id, thumbnail);
            if (currentLoadContext.current === context) {
                await load();
                setStatus('Studio thumbnail updated.');
            }
        } catch (e) {
            if (currentLoadContext.current === context) {
                setError(e.message || 'Could not upload the thumbnail.');
            }
        } finally {
            releaseAction(actionKey);
            if (currentLoadContext.current === context) setThumbnailBusy(false);
            input.value = '';
        }
    };

    const save = async event => {
        event.preventDefault();
        if (active === 'schedule' && !scheduleIsValid(form)) {
            setError(communityText('Submissions must open first, close later, and judging must end last.'));
            return;
        }
        const actionKey = beginAction('save');
        if (!actionKey) return;
        const context = loadContext;
        setSaving(true);
        setError('');
        setStatus('');
        try {
            const criteriaLocked = space.projects.some(project => project.judgeScoreCount > 0);
            const patch = buildSpacePatch(form, active, criteriaLocked);
            await api.updateSpace(id, patch);
            if (currentLoadContext.current === context) {
                await load();
                setStatus('Changes saved.');
            }
        } catch (e) {
            if (currentLoadContext.current === context) {
                setError(e.message || 'Could not save changes.');
            }
        } finally {
            releaseAction(actionKey);
            if (currentLoadContext.current === context) setSaving(false);
        }
    };

    const confirmSpaceTransfer = nextOwner => {
        if (!nextOwner || transferBusy) return;
        const lower = nextOwner.toLowerCase();
        let kind = 'person';
        if (publishOrgs.some(org => org.username.toLowerCase() === lower)) kind = 'org';
        else if (space && isOrgOwned(space) && lower === viewerName.toLowerCase()) kind = 'self';
        setConfirmationError('');
        setConfirmation({type: 'transfer-space', owner: nextOwner, kind});
    };

    const requestSpaceTransfer = () => confirmSpaceTransfer(transferOwner.trim().replace(/^@/, ''));

    const invite = async username => {
        const actionKey = beginAction('user');
        if (!actionKey) return;
        const context = loadContext;
        setBusyUser(username);
        setError('');
        try {
            await api.inviteSpaceCurator(id, username);
            if (currentLoadContext.current === context) {
                setInviteQuery('');
                setSuggestions([]);
                await load();
                setStatus(`Invitation sent to ${username}.`);
            }
        } catch (e) {
            if (currentLoadContext.current === context) {
                setError(e.message || 'Could not send the invitation.');
            }
        } finally {
            releaseAction(actionKey);
            if (currentLoadContext.current === context) setBusyUser('');
        }
    };

    const removeCurator = async username => {
        const actionKey = beginAction('user');
        if (!actionKey) return;
        const context = loadContext;
        setBusyUser(username);
        setError('');
        try {
            await api.removeSpaceCurator(id, username);
            if (currentLoadContext.current === context) await load();
        } catch (e) {
            if (currentLoadContext.current === context) {
                setError(e.message || 'Could not remove this curator.');
            }
        } finally {
            releaseAction(actionKey);
            if (currentLoadContext.current === context) setBusyUser('');
        }
    };

    const inviteJudge = async username => {
        const actionKey = beginAction('user');
        if (!actionKey) return;
        const context = loadContext;
        setBusyUser(username);
        setError('');
        try {
            await api.inviteChallengeJudge(id, username);
            if (currentLoadContext.current === context) {
                setInviteQuery('');
                setSuggestions([]);
                await load();
                setStatus(`Judge invitation sent to ${username}.`);
            }
        } catch (e) {
            if (currentLoadContext.current === context) {
                setError(e.message || 'Could not invite this judge.');
            }
        } finally {
            releaseAction(actionKey);
            if (currentLoadContext.current === context) setBusyUser('');
        }
    };

    const removeJudge = async username => {
        const actionKey = beginAction('user');
        if (!actionKey) return;
        const context = loadContext;
        setBusyUser(username);
        setError('');
        try {
            await api.removeChallengeJudge(id, username);
            if (currentLoadContext.current === context) await load();
        } catch (e) {
            if (currentLoadContext.current === context) {
                setError(e.message || 'Could not remove this judge.');
            }
        } finally {
            releaseAction(actionKey);
            if (currentLoadContext.current === context) setBusyUser('');
        }
    };

    const updateCriterion = (index, field, value) => setForm(current => ({
        ...current,
        criteria: current.criteria.map((criterion, criterionIndex) => (criterionIndex === index ? {...criterion, [field]: value} : criterion))
    }));

    const addCriterion = () => setForm(current => ({
        ...current,
        criteria: [...current.criteria, {id: `jc${Date.now()}`, name: '', description: '', weight: 1}]
    }));

    const removeCriterion = index => setForm(current => ({
        ...current,
        criteria: current.criteria.filter((criterion, criterionIndex) => criterionIndex !== index)
    }));

    const cancelInvitation = async username => {
        const actionKey = beginAction('user');
        if (!actionKey) return;
        const context = loadContext;
        setBusyUser(username);
        setError('');
        try {
            await api.cancelSpaceInvitation(id, username);
            if (currentLoadContext.current === context) await load();
        } catch (e) {
            if (currentLoadContext.current === context) {
                setError(e.message || 'Could not cancel this invitation.');
            }
        } finally {
            releaseAction(actionKey);
            if (currentLoadContext.current === context) setBusyUser('');
        }
    };

    const removeProject = project => {
        if (destructiveActionInFlight.current.has(loadContext)) return;
        setConfirmationError('');
        setConfirmation({type: 'remove-project', project});
    };

    const publishResults = () => {
        if (destructiveActionInFlight.current.has(loadContext)) return;
        setConfirmationError('');
        setConfirmation({type: 'publish-results'});
    };

    const deleteSpace = () => {
        if (destructiveActionInFlight.current.has(loadContext)) return;
        setConfirmationError('');
        setConfirmation({type: 'delete-space'});
    };

    const confirmDestructiveAction = async () => {
        if (!confirmation || destructiveActionInFlight.current.has(loadContext)) return;
        const action = confirmation;
        const actionContext = loadContext;
        const releaseDestructiveAction = () => {
            destructiveActionInFlight.current.delete(actionContext);
        };
        destructiveActionInFlight.current.add(actionContext);
        if (action.type === 'remove-project') setBusyProject(action.project.id);
        if (action.type === 'publish-results') setPublishing(true);
        if (action.type === 'delete-space') setDeleting(true);
        if (action.type === 'transfer-space') setTransferBusy(true);
        setError('');
        setConfirmationError('');
        try {
            if (action.type === 'remove-project') {
                await api.removeSpaceProject(id, action.project.id);
                await load();
            } else if (action.type === 'publish-results') {
                await api.publishChallengeResults(id);
                await load();
                if (currentLoadContext.current === actionContext) setStatus('Results published.');
            } else if (action.type === 'delete-space') {
                await api.deleteSpace(id);
                if (currentLoadContext.current === actionContext) navigate('/spaces');
            } else if (action.type === 'transfer-space') {
                await api.updateSpace(id, {owner: action.owner});
                if (currentLoadContext.current === actionContext) navigate(`/spaces/${id}`);
            }
            if (currentLoadContext.current === actionContext) setConfirmation(null);
        } catch (e) {
            if (currentLoadContext.current === actionContext) {
                const fallback = action.type === 'remove-project' ? 'Could not remove this project.' :
                    action.type === 'publish-results' ? 'Could not publish results.' :
                        action.type === 'transfer-space' ? 'Could not transfer this space.' :
                            'Could not delete this space.';
                setConfirmationError(e.message || fallback);
            }
        } finally {
            releaseDestructiveAction();
            if (currentLoadContext.current === actionContext) {
                if (action.type === 'remove-project') setBusyProject('');
                if (action.type === 'publish-results') setPublishing(false);
                if (action.type === 'delete-space') setDeleting(false);
                if (action.type === 'transfer-space') setTransferBusy(false);
            }
        }
    };

    const unavailableUsers = useMemo(() => {
        if (!space) return new Set();
        const names = space.kind === 'challenge' && active === 'judging' ? [space.owner, ...(space.judges || []), ...(space.judgeInvites || []).map(pendingInvitation => pendingInvitation.username)] : [space.owner, ...(space.managers || []), ...(space.curatorInvites || []).map(pendingInvitation => pendingInvitation.username)];
        return new Set(names.map(name => name.toLowerCase()));
    }, [active, space]);

    if (loading) {
        return <main className={styles.page}><StatusMessage>{communityText('Loading management tools…')}</StatusMessage></main>;
    }
    if (!user) {
        return (
            <main className={styles.page}>
                <SignInPrompt onSignIn={login}>{communityText('Sign in to manage this space.')}</SignInPrompt>
            </main>
        );
    }
    if (!space || !form || spaceLoadContext !== loadContext) {
        return (
            <main className={styles.page}>
                {errorLoadContext === loadContext && error ? (
                    <StatusMessage
                        error
                        onRetry={() => {
                            setError('');
                            load().catch(e => setError(e.message || 'You cannot manage this space.'));
                        }}
                    >{error}</StatusMessage>
                ) : (
                    <StatusMessage>{communityText('Loading management tools…')}</StatusMessage>
                )}
            </main>
        );
    }
    const criteriaLocked = space.projects.some(project => project.judgeScoreCount > 0);
    const audienceMode = space.votingMode === 'audience';
    const formAudienceMode = form.votingMode === 'audience';
    const confirmationDetails = spaceConfirmationDetails(confirmation, space);
    const spaceMovable = ownershipMovable(space);

    return (
        <main className={`${styles.page} ${styles.managePage}`}>
            {confirmationDetails ? (
                <ConfirmModal
                    destructive={!(confirmation.type === 'transfer-space' && confirmation.kind && confirmation.kind !== 'person')}
                    icon={confirmationIcon(confirmation)}
                    title={confirmationDetails.title}
                    confirmLabel={confirmationDetails.action}
                    busy={destructiveActionInFlight.current.has(loadContext)}
                    busyLabel={communityText('Working…')}
                    error={confirmationError}
                    onConfirm={confirmDestructiveAction}
                    onCancel={() => {
                        setConfirmation(null);
                        setConfirmationError('');
                    }}
                >
                    {confirmationDetails.body}
                </ConfirmModal>
            ) : null}
            <PageHeader
                compact
                backTo={`/spaces/${id}`}
                backLabel={communityText('Back to {value1}', {value1: space.title})}
                title={communityText('Manage {value1}', {value1: space.title})}
                actions={(
                    <Button as={Link} to={`/spaces/${id}`}>
                        <ExternalLink size={15} />{communityText('View public page')}</Button>
                )}
            />
            <div className={styles.manageLayout}>
                <nav className={styles.manageNav} aria-label={communityText('Space settings')}>
                    {(space.kind === 'challenge' ? CHALLENGE_SECTIONS : SECTIONS).filter(section => section.key !== 'danger' || space.isOwner).map(({key, label, Icon}) => (
                        <button
                            key={key}
                            type="button"
                            className={active === key ? styles.manageNavActive : ''}
                            onClick={() => {
                                setActive(key);
                                setError('');
                                setStatus('');
                                setRouteSection(key);
                            }}
                        ><Icon size={16} /> {key === 'judging' && audienceMode ? communityText('Voting') : label}</button>
                    ))}
                </nav>
                <div className={styles.manageContent}>
                    {error ? <Notice variant="error">{error}</Notice> : null}
                    {status ? <Notice variant="success">{status}</Notice> : null}
                    {active === 'general' ? (
                        <form className={styles.manageCard} onSubmit={save}>
                            <SectionHeading
                                icon={Settings}
                                className={styles.manageCardHeading}
                                title={space.kind === 'challenge' ? communityText('Challenge details') : communityText('General details')}
                                lead={space.kind === 'challenge' ? communityText('Give participants the context they need before they enter.') : communityText('Change how this space appears and who can submit projects.')}
                            />
                            <fieldset className={styles.manageFormFields} disabled={saving}>
                                {space.kind === 'studio' ? <div className={styles.thumbnailEditor}>{space.thumbnailUrl ? <img src={space.thumbnailUrl} alt="" /> : <span><ImageIcon size={28} />{communityText('No thumbnail')}</span>}<label><strong>{thumbnailBusy ? communityText('Uploading…') : communityText('Choose image')}</strong><small>{communityText('PNG, JPG, or WebP up to 1 MB. A 4:3 image works best.')}</small><input type="file" accept="image/png,image/jpeg,image/webp" disabled={thumbnailBusy} onChange={uploadThumbnail} /></label></div> : null}
                                <label><span>{communityText('Name')}</span><input value={form.title} maxLength={100} required onChange={event => updateForm('title', event.target.value)} /></label>
                                <label><span>{communityText('Description')}</span><textarea value={form.description || ''} maxLength={5000} onChange={event => updateForm('description', event.target.value)} /></label>
                                {space.isOwner && !spaceMovable ? <div className={styles.transferOwner}>
                                    <span><strong>{communityText('Move this space')}</strong><small>{communityText('Only an admin of @{org} can move this space out of the organisation.', {org: space.owner})}</small></span>
                                </div> : null}
                                {space.isOwner && spaceMovable ? <div className={styles.transferOwner}>
                                    <span><strong>{isOrgOwned(space) ? communityText('Move this space') : communityText('Move to an organisation')}</strong><small>{isOrgOwned(space) ? communityText('Move it to another organisation you publish for, or back to your account.') : communityText('Members of the organisation who can publish for it will manage this space with you.')}</small></span>
                                    <OrgMoveRow className={styles.transferRow} orgs={publishOrgs} owner={space.owner} self={viewerName} ownedByOrg={isOrgOwned(space)} loaded={orgsLoaded} failed={orgsFailed} disabled={transferBusy} onMove={confirmSpaceTransfer} onRetry={retryOrgs} />
                                </div> : null}
                                {space.isOwner && spaceMovable ? <div className={styles.transferOwner}>
                                    <span><strong>{communityText('Transfer to another user')}</strong><small>{isOrgOwned(space) ? communityText('The new owner receives this {value1}. The organisation will no longer own it.', {value1: space.kind}) : communityText('The new owner receives this {value1}.', {value1: space.kind})}</small></span>
                                    <div className={styles.transferRow}><input disabled={transferBusy} value={transferOwner} placeholder={communityText('Rotur username')} aria-label={communityText('New owner username')} onChange={event => setTransferOwner(event.target.value)} /><Button variant="secondary" disabled={!transferOwner.trim() || transferBusy} onClick={requestSpaceTransfer}>{communityText('Transfer')}</Button></div>
                                </div> : null}
                                {space.kind === 'challenge' ? <><label><span>{communityText('Theme')}</span><input value={form.theme || ''} maxLength={200} placeholder={communityText('Optional theme or prompt')} onChange={event => updateForm('theme', event.target.value)} /></label><label><span>{communityText('Rules')}</span><textarea value={form.rules || ''} maxLength={10000} placeholder={communityText('Eligibility, team rules, allowed tools, and anything that could disqualify an entry')} onChange={event => updateForm('rules', event.target.value)} /></label></> : null}
                                <div className={styles.formRow}>
                                    <label><span>{communityText('Visibility')}</span>
                                        <SelectMenu
                                            options={visibilityOptions(communityText)}
                                            value={form.visibility}
                                            onChange={value => updateForm('visibility', value)}
                                        />
                                    </label>
                                    <SwitchRow
                                        className={styles.toggleSwitch}
                                        checked={Boolean(form.openSubmissions)}
                                        description={communityText('Let people add their own shared or unlisted projects.')}
                                        label={communityText('Open submissions')}
                                        onChange={value => updateForm('openSubmissions', value)}
                                    />
                                </div>
                                <div className={styles.manageCardActions}><Button type="submit" busy={saving} busyLabel={communityText('Saving…')}>{communityText('Save changes')}</Button></div>
                            </fieldset>
                        </form>
                    ) : null}
                    {active === 'schedule' && space.kind === 'challenge' ? (
                        <form className={styles.manageCard} onSubmit={save}>
                            <SectionHeading icon={CalendarClock} className={styles.manageCardHeading} title={communityText('Schedule')} lead={audienceMode ? communityText('Each deadline changes what participants and voters can do.') : communityText('Each deadline changes what participants and judges can do.')} />
                            <fieldset className={styles.manageFormFields} disabled={saving}>
                                <div className={styles.scheduleFields}>
                                    <label><span>{communityText('Submissions open')}</span><input type="datetime-local" value={dateTimeInput(form.startsAt)} onChange={event => updateForm('startsAt', event.target.value ? new Date(event.target.value).getTime() : 0)} /><small>{communityText('People can start entering projects.')}</small></label>
                                    <label><span>{communityText('Submissions close')}</span><input type="datetime-local" value={dateTimeInput(form.endsAt)} onChange={event => updateForm('endsAt', event.target.value ? new Date(event.target.value).getTime() : 0)} /><small>{audienceMode ? communityText('Entries lock and voting starts.') : communityText('Entries lock and judging starts.')}</small></label>
                                    <label><span>{audienceMode ? communityText('Voting ends') : communityText('Judging ends')}</span><input type="datetime-local" value={dateTimeInput(form.judgingEndsAt)} onChange={event => updateForm('judgingEndsAt', event.target.value ? new Date(event.target.value).getTime() : 0)} /><small>{communityText('The host can publish the final results.')}</small></label>
                                </div>
                                <div className={styles.manageCardActions}><Button type="submit" busy={saving} busyLabel={communityText('Saving…')}>{communityText('Save schedule')}</Button></div>
                            </fieldset>
                        </form>
                    ) : null}
                    {active === 'judging' && space.kind === 'challenge' ? (
                        <section className={styles.judgingStack}>
                            <form className={styles.manageCard} onSubmit={save}>
                                <SectionHeading
                                    icon={Trophy}
                                    className={styles.manageCardHeading}
                                    title={communityText('Who picks the winner?')}
                                    lead={space.resultsPublishedAt ? communityText('Results are published, so this can no longer change.') : communityText('You can switch until results are published.')}
                                />
                                <fieldset className={styles.manageFormFields} disabled={saving}>
                                    <fieldset className={`${styles.typeChoices} ${styles.votingChoices}`} disabled={Boolean(space.resultsPublishedAt)}>
                                        <legend className={styles.srOnly}>{communityText('Who picks the winner?')}</legend>
                                        <div>
                                            <label className={formAudienceMode ? styles.typeChoice : styles.typeChoiceActive}>
                                                <input type="radio" name="voting-mode" value="judges" checked={!formAudienceMode} onChange={() => updateForm('votingMode', 'judges')} />
                                                <Gavel size={18} />
                                                <span><strong>{communityText('Judges')}</strong><small>{communityText('Invited judges score each entry from 1 to 10 against your criteria.')}</small></span>
                                            </label>
                                            <label className={formAudienceMode ? styles.typeChoiceActive : styles.typeChoice}>
                                                <input type="radio" name="voting-mode" value="audience" checked={formAudienceMode} onChange={() => updateForm('votingMode', 'audience')} />
                                                <Star size={18} />
                                                <span><strong>{communityText('Audience vote')}</strong><small>{communityText('Anyone signed in rates entries from 1 to 5 stars. The highest average wins. No judges needed.')}</small></span>
                                            </label>
                                        </div>
                                    </fieldset>
                                    {formAudienceMode ? null : (
                                        <React.Fragment>
                                            <SectionHeading
                                                icon={Gavel}
                                                className={styles.manageCardHeading}
                                                title={communityText('Scoring criteria')}
                                                lead={criteriaLocked ? communityText('Scoring has started, so the criteria are locked.') : communityText('Judges score each entry from 1 to 10. Weights decide how much each criterion counts.')}
                                            />
                                            <div className={styles.criteriaEditor}>
                                                {(form.criteria || []).map((criterion, index) => <article key={criterion.id}><label><span>{communityText('Name')}</span><input required disabled={criteriaLocked} maxLength={60} value={criterion.name} onChange={event => updateCriterion(index, 'name', event.target.value)} /></label><label><span>{communityText('Description')}</span><input disabled={criteriaLocked} maxLength={300} value={criterion.description || ''} onChange={event => updateCriterion(index, 'description', event.target.value)} /></label><label className={styles.weightField}><span>{communityText('Weight {value1}', {value1: criterion.weight})}</span><input type="range" disabled={criteriaLocked} min="1" max="5" step="1" value={criterion.weight} onChange={event => updateCriterion(index, 'weight', Number(event.target.value))} aria-label={communityText('{value1} weight, {value2} of 5', {value1: criterion.name || 'Criterion', value2: criterion.weight})} /></label><IconButton variant="danger" label={communityText('Remove {value1}', {value1: criterion.name || 'criterion'})} onClick={() => removeCriterion(index)} disabled={criteriaLocked || form.criteria.length === 1}><X size={16} /></IconButton></article>)}
                                            </div>
                                            {!criteriaLocked && form.criteria.length < 8 ? <Button className={styles.addCriterion} onClick={addCriterion}><Plus size={15} />{communityText('Add criterion')}</Button> : null}
                                            <SwitchRow
                                                checked={Boolean(form.communityVoting)}
                                                description={communityText('Signed-in users can rate entries from 1 to 5 during judging. Audience ratings are shown separately and do not change the winner.')}
                                                label={communityText('Audience ratings')}
                                                onChange={value => updateForm('communityVoting', value)}
                                            />
                                        </React.Fragment>
                                    )}
                                    <div className={styles.manageCardActions}><Button type="submit" busy={saving} busyLabel={communityText('Saving…')}>{communityText('Save')}</Button></div>
                                </fieldset>
                            </form>
                            {audienceMode ? null : <section className={styles.manageCard}>
                                <SectionHeading icon={Users} className={styles.manageCardHeading} title={communityText('Judges')} lead={communityText('Judges accept an invitation before they can score entries.')} />
                                <div className={styles.curatorInvite}>
                                    <Search size={16} />
                                    <input value={inviteQuery} disabled={Boolean(busyUser)} onChange={event => setInviteQuery(event.target.value)} placeholder={communityText('Search for a judge')} />
                                    {searching ? <span>{communityText('Searching…')}</span> : null}
                                    {inviteQuery.trim().length >= 2 && !searching ? <div className={styles.userSuggestions}>{suggestions.filter(person => !unavailableUsers.has(person.username.toLowerCase())).map(person => <Button key={person.username} busy={busyUser === person.username} busyLabel={communityText('Inviting…')} onClick={() => inviteJudge(person.username)} disabled={Boolean(busyUser)}><Avatar username={person.username} size={32} /><span><strong>{person.username}</strong><small>{communityText('MistWarp user')}</small></span><UserPlus size={16} /></Button>)}{!suggestions.filter(person => !unavailableUsers.has(person.username.toLowerCase())).length ? <p>{communityText('No available users found.')}</p> : null}</div> : null}
                                </div>
                                <div className={styles.peopleList}>{(space.judges || []).map(username => <article key={username}><UserLink username={username}><Avatar username={username} size={38} /></UserLink><div><UserLink username={username}><strong>{username}</strong></UserLink><span>{communityText('Judge')}</span></div><Button variant="danger" busy={busyUser === username} busyLabel={communityText('Removing…')} onClick={() => removeJudge(username)} disabled={Boolean(busyUser)}><X size={15} />{communityText('Remove')}</Button></article>)}{!space.judges?.length ? <p className={styles.pickerEmpty}>{communityText('No judges have accepted yet.')}</p> : null}</div>
                                {(space.judgeInvites || []).length ? <><h3 className={styles.subheading}>{communityText('Pending invitations')}</h3><div className={styles.peopleList}>{space.judgeInvites.map(invitation => <article key={invitation.username}><UserLink username={invitation.username}><Avatar username={invitation.username} size={38} /></UserLink><div><UserLink username={invitation.username}><strong>{invitation.username}</strong></UserLink><span>{communityText('Invited')}</span></div></article>)}</div></> : null}
                            </section>}
                            <section className={styles.manageCard}>
                                <SectionHeading icon={Trophy} className={styles.manageCardHeading} title={communityText('Results')} lead={audienceMode ? communityText('Publishing reveals the ranking by average audience rating on the public challenge page.') : communityText('Publishing reveals the ranked judge scores on the public challenge page.')} />
                                <div className={styles.publishRow}><span>{space.resultsPublishedAt ? communityText('Published {value1}', {value1: formatDateTime(space.resultsPublishedAt, 'date unavailable')}) : audienceMode ? communityText('{value1} of {value2} entries rated', {value1: space.projects.filter(project => project.audienceVoteCount > 0).length, value2: space.projects.length}) : communityText('{value1} of {value2} entries scored', {value1: space.projects.filter(project => project.judgeScoreCount > 0).length, value2: space.projects.length})}</span>{!space.resultsPublishedAt ? <Button
                                    variant="primary" busy={publishing} busyLabel={communityText('Publishing…')} disabled={Number(space.endsAt) > Date.now()} title={Number(space.endsAt) > Date.now() ? communityText('You can publish results after submissions close.') : null} onClick={publishResults}
                                >{communityText('Publish results')}</Button> : <span className={styles.published}><Check size={15} />{communityText('Results are live')}</span>}</div>
                            </section>
                        </section>
                    ) : null}
                    {active === 'curators' ? (
                        <section className={styles.manageCard}>
                            <SectionHeading icon={Users} className={styles.manageCardHeading} title={communityText('Curators')} lead={communityText('Curators can edit this space and organise its projects. Invitations must be accepted before access is granted.')} />
                            {space.isOwner ? (
                                <div className={styles.curatorInvite}>
                                    <Search size={16} />
                                    <input value={inviteQuery} disabled={Boolean(busyUser)} onChange={event => setInviteQuery(event.target.value)} placeholder={communityText('Search for someone to invite')} />
                                    {searching ? <span>{communityText('Searching…')}</span> : null}
                                    {inviteQuery.trim().length >= 2 && !searching ? (
                                        <div className={styles.userSuggestions}>
                                            {suggestions.filter(person => !unavailableUsers.has(person.username.toLowerCase())).map(person => (
                                                <Button key={person.username} busy={busyUser === person.username} busyLabel={communityText('Inviting…')} onClick={() => invite(person.username)} disabled={Boolean(busyUser)}><Avatar username={person.username} size={32} /><span><strong>{person.username}</strong><small>{person.bio || communityText('MistWarp user')}</small></span><UserPlus size={16} /></Button>
                                            ))}
                                            {!suggestions.filter(person => !unavailableUsers.has(person.username.toLowerCase())).length ? <p>{communityText('No available users found.')}</p> : null}
                                        </div>
                                    ) : null}
                                </div>
                            ) : null}
                            <div className={styles.peopleList}>
                                <article><UserLink username={space.owner}><Avatar username={space.owner} size={38} /></UserLink><div><UserLink username={space.owner}><strong>{space.owner}</strong></UserLink><span>{communityText('Owner')}</span></div></article>
                                {(space.managers || []).map(username => <article key={username}><UserLink username={username}><Avatar username={username} size={38} /></UserLink><div><UserLink username={username}><strong>{username}</strong></UserLink><span>{communityText('Curator')}</span></div>{space.isOwner ? <Button variant="danger" busy={busyUser === username} busyLabel={communityText('Removing…')} onClick={() => removeCurator(username)} disabled={Boolean(busyUser)}><X size={15} />{communityText('Remove')}</Button> : null}</article>)}
                            </div>
                            {space.isOwner && (space.curatorInvites || []).length ? <><h3 className={styles.subheading}>{communityText('Pending invitations')}</h3><div className={styles.peopleList}>{space.curatorInvites.map(pendingInvitation => <article key={pendingInvitation.username}><UserLink username={pendingInvitation.username}><Avatar username={pendingInvitation.username} size={38} /></UserLink><div><UserLink username={pendingInvitation.username}><strong>{pendingInvitation.username}</strong></UserLink><span>{communityText('Invited')}</span></div><Button busy={busyUser === pendingInvitation.username} busyLabel={communityText('Cancelling…')} onClick={() => cancelInvitation(pendingInvitation.username)} disabled={Boolean(busyUser)}><X size={15} />{communityText('Cancel')}</Button></article>)}</div></> : null}
                        </section>
                    ) : null}
                    {active === 'projects' ? (
                        <section className={styles.manageCard}>
                            <SectionHeading
                                icon={LayoutGrid}
                                className={styles.manageCardHeading}
                                title={space.kind === 'challenge' ? communityText('Submissions') : communityText('Projects')}
                                lead={space.kind === 'challenge' ? communityText('Review entries or remove one that breaks the rules.') : communityText('Add, find, and remove projects from this space.')}
                                actions={<SpaceProjectPicker space={space} onAdded={load} />}
                            />
                            <div className={styles.manageProjectList}>
                                {space.projects.map(project => <article key={project.id}><div><strong>{project.title}</strong><span>{communityRich('by {user}', {user: <UserLink username={project.owner}>{project.owner}</UserLink>})}</span>{space.kind === 'challenge' && (project.scoreBreakdown || []).length ? <div className={styles.submissionFeedback}>{project.scoreBreakdown.map(score => <span key={score.judge}><UserLink username={score.judge}><strong>{score.judge}</strong></UserLink>{score.feedback || communityText('Score submitted')}</span>)}</div> : null}</div><Link to={`/project/${project.id}`}>{communityText('View')}</Link><Button variant="danger" busy={busyProject === project.id} busyLabel={communityText('Removing…')} disabled={Boolean(busyProject)} onClick={() => removeProject(project)}><Trash2 size={15} />{communityText('Remove')}</Button></article>)}
                                {!space.projects.length ? <p className={styles.pickerEmpty}>{communityText('No projects have been added yet.')}</p> : null}
                            </div>
                        </section>
                    ) : null}
                    {active === 'danger' && space.isOwner ? (
                        <section className={`${styles.manageCard} ${styles.dangerCard}`}>
                            <SectionHeading icon={Trash2} className={styles.manageCardHeading} title={communityText('Delete space')} lead={communityText('This permanently removes the space. Projects are not deleted.')} />
                            <Button
                                variant="danger"
                                busy={deleting}
                                busyLabel={communityText('Deleting…')}
                                onClick={deleteSpace}
                            ><Trash2 size={16} />{communityText('Delete space')}</Button>
                        </section>
                    ) : null}
                </div>
            </div>
        </main>
    );
};

export {
    buildSpacePatch,
    normalizeSpaceSectionParam,
    scheduleIsValid,
    spaceConfirmationDetails,
    spaceTimestamp
};
export default ManageSpace;
