import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
/* eslint-disable max-len */
import React, {useEffect, useState, useCallback, useRef} from 'react';
import {unstable_batchedUpdates as batchUpdates} from 'react-dom';
import {Link, useSearchParams} from 'react-router-dom';
import {CheckCircle2, HeartHandshake, Image, Package, Plus, Trash2, Upload} from 'lucide-react';
import {useShareQuestion} from '../components/AiDisclosureModal.jsx';
import api, {editorUrl, projectUrl} from '../api';
import {formatDate} from '../format';
import {itemPicture} from '../../modules/game-items';
import {useUser} from '../UserContext.jsx';
import Button from '../components/ui/Button.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import EmptyState, {SignInPrompt} from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import Notice from '../components/ui/Notice.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import SelectMenu from '../../components/dropdown/select-menu.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import Toast from '../components/ui/Toast.jsx';
import CollectionSaveModal from '../components/CollectionSaveModal.jsx';
import MyStuffLibrary from '../components/MyStuffLibrary.jsx';
import MyStuffOverview from '../components/MyStuffOverview.jsx';
import MyStuffProjects, {getProjectShow, getProjectSort} from '../components/MyStuffProjects.jsx';
import MyStuffSpaces from '../components/MyStuffSpaces.jsx';
import MyStuffStorage, {StorageWarning, storageFull} from '../components/MyStuffStorage.jsx';
import MyStuffThemes from '../components/MyStuffThemes.jsx';
import MyStuffTrash from '../components/MyStuffTrash.jsx';
import SharedProjects from '../components/SharedProjects.jsx';
import Markdown from '../components/Markdown.jsx';
import useLatest from '../use-latest.js';
import styles from './MyStuff.module.css';

const uploadErrorTarget = (agreementAccepted, error) => {
    const message = error && error.message;
    return agreementAccepted ? {
        actionError: message || 'Could not upload that project.',
        agreementError: ''
    } : {
        actionError: '',
        agreementError: message || 'Could not accept agreement.'
    };
};

const uploadProgressLabel = (loaded, total) => {
    if (!(total > 0)) return 'Uploading…';
    const percent = Math.min(100, Math.max(0, Math.floor((loaded / total) * 100)));
    return percent >= 100 ? 'Processing on server…' : `Uploading ${percent}%`;
};

const uploadStageLabel = stage => {
    if (stage === 'reading') return 'Preparing project…';
    if (stage === 'checking') return 'Checking assets…';
    if (stage === 'packing') return 'Packing project…';
    return 'Uploading…';
};

const isAgreementRequiredError = error =>
    Boolean(error && (error.code === 'agreement_required' || error.status === 428));

const shouldRefreshProjectsAfterUploadError = error =>
    Boolean(error && error.code === 'upload_processing_timeout');

const BULK_CONCURRENCY = 4;

const replaceProjectById = (projects, replacement) =>
    (projects || []).map(project => (project.id === replacement.id ? replacement : project));
const removeProjectById = (projects, id) =>
    (projects || []).filter(project => project.id !== id);
const removeProjectsByIds = (projects, ids) =>
    (projects || []).filter(project => !ids.has(project.id));
const mergeProjectsByEditedDesc = (existing, incoming) => {
    const byId = new Map((existing || []).map(project => [project.id, project]));
    for (const project of incoming || []) {
        if (project && project.id) byId.set(project.id, project);
    }
    return Array.from(byId.values()).sort(
        (a, b) => (Number(b.edited || b.created) || 0) - (Number(a.edited || a.created) || 0)
    );
};
const runWithConcurrency = async (items, limit, worker) => {
    const results = new Array(items.length);
    let cursor = 0;
    const workerCount = Math.min(Math.max(1, limit), items.length);
    const runWorker = async () => {
        while (cursor < items.length) {
            const index = cursor++;
            results[index] = await worker(items[index], index);
        }
    };
    await Promise.all(Array.from({length: workerCount}, runWorker));
    return results;
};
const trashPurgeConfirmation = project => ({
    title: 'Delete forever?',
    body: `Permanently delete "${project.title}"? This cannot be undone.`,
    action: 'Delete forever'
});

const Inventory = ({items, error, onRetry}) => {
    const {text: communityText} = useCommunityText();
    let body;
    if (error) {
        body = <StatusMessage compact error onRetry={onRetry}>{communityText('Could not load your inventory.')}</StatusMessage>;
    } else if (items === null) {
        body = (
            <div className={styles.inventoryGrid} role="status" aria-label={communityText('Loading inventory…')}>
                {[0, 1, 2, 3, 4].map(index => <span key={index} className={styles.inventorySkeleton} />)}
            </div>
        );
    } else if (items.length) {
        body = (
            <ul className={styles.inventoryGrid}>
                {items.map(item => (
                    <li key={item.id}>
                        <Link
                            to={projectUrl(item.originProjectId)}
                            className={styles.inventoryItem}
                            aria-label={communityText('{value1}, from {value2}, quantity {value3}', {value1: item.name, value2: item.originProjectTitle, value3: item.quantity})}
                        >
                            <span className={styles.inventoryArt}>
                                {itemPicture(item.visual) ? (
                                    <img src={itemPicture(item.visual)} alt="" loading="lazy" />
                                ) : (
                                    <Image size={28} aria-hidden="true" />
                                )}
                            </span>
                            <span className={styles.inventoryName}>
                                <strong>{item.name}</strong>
                                <span>×{item.quantity}</span>
                            </span>
                            <small>{communityText('From {value1}', {value1: item.originProjectTitle})}</small>
                        </Link>
                    </li>
                ))}
            </ul>
        );
    } else {
        body = (
            <EmptyState
                icon={Package}
                title={communityText('Your inventory is empty')}
                action={<Button as={Link} to="/explore">{communityText('Find projects to play')}</Button>}
            >
                {communityText('Items you collect in MistWarp projects will appear here.')}
            </EmptyState>
        );
    }
    return (
        <section>
            <SectionHeading
                title={communityText('Inventory')}
                lead={communityText('Items collected across MistWarp projects.')}
                actions={items && items.length ? (
                    <span className={styles.count}>
                        {items.length === 1 ? communityText('1 item type') : communityText('{value1} item types', {value1: items.length})}
                    </span>
                ) : null}
            />
            {body}
        </section>
    );
};

const AgreementTab = () => {
    const {text: communityText} = useCommunityText();
    const [agreement, setAgreement] = useState(null);
    const [loadError, setLoadError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let stale = false;
        setAgreement(null);
        setLoadError(false);
        api.agreement()
            .then(data => {
                if (!stale) setAgreement(data.agreement);
            })
            .catch(() => {
                if (!stale) setLoadError(true);
            });
        return () => {
            stale = true;
        };
    }, [attempt]);

    const handleAccept = async () => {
        setBusy(true);
        setError('');
        try {
            await api.acceptAgreement();
            setAgreement(prev => ({...prev, accepted: true, acceptedNow: true}));
        } catch (e) {
            setError(e.message || 'Could not accept agreement.');
        } finally {
            setBusy(false);
        }
    };

    let body;
    if (loadError) {
        body = (
            <StatusMessage compact error onRetry={() => setAttempt(value => value + 1)}>
                {communityText('Could not load the agreement.')}
            </StatusMessage>
        );
    } else if (!agreement) {
        body = <StatusMessage compact>{communityText('Loading agreement…')}</StatusMessage>;
    } else if (!agreement.text && agreement.version === 0) {
        body = (
            <EmptyState icon={HeartHandshake} title={communityText('No agreement yet')}>
                {communityText('No agreement has been set yet.')}
            </EmptyState>
        );
    } else {
        body = (
            <React.Fragment>
                <div className={styles.agreementFooter}>
                    {agreement.accepted === true ? (
                        <p className={styles.agreementAccepted}>
                            <CheckCircle2 size={16} aria-hidden="true" />
                            {communityText('You have accepted version {value1} (updated {value2}).', {value1: agreement.version, value2: formatDate(agreement.updatedAt, 'date unavailable')})}
                        </p>
                    ) : (
                        <React.Fragment>
                            <p className={styles.agreementPrompt}>{communityText('To continue using the platform, please accept this agreement.')}</p>
                            {error ? <Notice variant="error">{error}</Notice> : null}
                            <Button
                                variant="primary"
                                className={styles.agreementAcceptBtn}
                                onClick={handleAccept}
                                busy={busy}
                                busyLabel={communityText('Accepting…')}
                            >
                                {communityText('Accept v{value1}', {value1: agreement.version})}
                            </Button>
                        </React.Fragment>
                    )}
                </div>
                <Markdown className={styles.agreementText}>{agreement.text}</Markdown>
            </React.Fragment>
        );
    }
    return (
        <section className={styles.agreement}>
            <SectionHeading
                title={communityText('Upload agreement')}
                lead={communityText('What you agree to when you upload or share a project.')}
            />
            {body}
        </section>
    );
};

const SECTIONS = [
    {key: 'overview', label: 'Overview'},
    {key: 'projects', label: 'My projects', group: 'Projects'},
    {key: 'shared', label: 'Shared with you', group: 'Projects'},
    {key: 'library', label: 'Library', group: 'Projects'},
    {key: 'collections', label: 'Collections', group: 'Projects'},
    {key: 'spaces', label: 'Spaces', group: 'Projects'},
    {key: 'themes', label: 'Themes', group: 'Assets'},
    {key: 'inventory', label: 'Inventory', group: 'Assets'},
    {key: 'uploads', label: 'Storage', group: 'Account'},
    {key: 'trash', label: 'Trash', group: 'Account'},
    {key: 'agreement', label: 'Agreement', group: 'Account'}
];
const getMyStuffSection = value => {
    if (value === 'playtime') return 'library';
    if (SECTIONS.some(section => section.key === value)) return value;
    return 'overview';
};
const normalizeMyStuffParams = params => {
    const next = new URLSearchParams(params);
    let section = getMyStuffSection(next.get('section'));
    if (section === 'collections' && next.get('collectionView') === 'library') section = 'library';
    if (section === 'overview') next.delete('section');
    else next.set('section', section);
    if (section !== 'themes' || next.get('themeView') !== 'published') next.delete('themeView');
    if (section !== 'themes') next.delete('saved');
    if (section !== 'projects' || getProjectShow(next.get('show')) === 'all') next.delete('show');
    if (section !== 'projects' || getProjectSort(next.get('sort')) === 'edited') next.delete('sort');
    next.delete('collectionView');
    return next;
};
const sectionUrl = key => (key === 'overview' ? '/mystuff' : `/mystuff?section=${key}`);

// The ways into My Stuff down the side, like Explore's filters: plain links
// under quiet group names. Phones get one menu instead.
const MyStuffNav = ({active, onFollow, onNavigate}) => {
    const {text: communityText} = useCommunityText();
    const groups = [];
    for (const section of SECTIONS) {
        const last = groups[groups.length - 1];
        if (last && last.name === (section.group || '')) last.sections.push(section);
        else groups.push({name: section.group || '', sections: [section]});
    }
    return (
        <React.Fragment>
            <nav className={styles.nav} aria-label={communityText('My stuff sections')}>
                {groups.map(group => (
                    <div key={group.name || 'top'} className={styles.navGroup}>
                        {group.name ? <h2 id={`mystuff-nav-${group.name}`}>{communityText(group.name)}</h2> : null}
                        <ul aria-labelledby={group.name ? `mystuff-nav-${group.name}` : null}>
                            {group.sections.map(section => (
                                <li key={section.key}>
                                    <Link
                                        to={sectionUrl(section.key)}
                                        className={section.key === active ? styles.navActive : styles.navLink}
                                        aria-current={section.key === active ? 'page' : null}
                                        onClick={onFollow}
                                    >{communityText(section.label)}</Link>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </nav>
            <div className={styles.compactNav}>
                <SelectMenu
                    ariaLabel={communityText('My stuff sections')}
                    value={active}
                    onChange={onNavigate}
                    options={SECTIONS.map(section => ({value: section.key, label: communityText(section.label)}))}
                />
            </div>
        </React.Fragment>
    );
};

const MyStuff = () => {
    const {text: communityText} = useCommunityText();
    const {user, loading, login} = useUser();
    const [searchParams, setSearchParams] = useSearchParams();
    const tab = getMyStuffSection(searchParams.get('section'));
    const projectShow = getProjectShow(searchParams.get('show'));
    const projectSort = getProjectSort(searchParams.get('sort'));
    const [projects, setProjects] = useState(null);
    const [projectTotal, setProjectTotal] = useState(0);
    const [projectOffset, setProjectOffset] = useState(0);
    const [projectsMoreBusy, setProjectsMoreBusy] = useState(false);
    const [projectsMoreFailed, setProjectsMoreFailed] = useState(false);
    const [allProjectsLoading, setAllProjectsLoading] = useState(false);
    const [featuredProject, setFeaturedProject] = useState(user ? user.featuredProject : '');
    const [uploading, setUploading] = useState(false);
    const [uploadStatus, setUploadStatus] = useState('');
    const [uploadFileName, setUploadFileName] = useState('');
    const [actionError, setActionError] = useState('');
    const [toast, setToast] = useState(null);
    const [failed, setFailed] = useState(false);
    const [collectionProject, setCollectionProject] = useState(null);
    const [quota, setQuota] = useState(null);
    const [quotaFailed, setQuotaFailed] = useState(false);
    const [usageAttempt, setUsageAttempt] = useState(0);
    const [perks, setPerks] = useState(null);
    const [stats, setStats] = useState(null);
    const [statsFailed, setStatsFailed] = useState(false);
    const [inventoryItems, setInventoryItems] = useState(null);
    const [inventoryFailed, setInventoryFailed] = useState(false);
    const [pendingUploadFile, setPendingUploadFile] = useState(null);
    const [showAgreeModal, setShowAgreeModal] = useState(false);
    const [agreeData, setAgreeData] = useState(null);
    const [agreeBusy, setAgreeBusy] = useState(false);
    const [agreeError, setAgreeError] = useState('');
    const [mySpaces, setMySpaces] = useState(null);
    const [libraryProjects, setLibraryProjects] = useState(null);
    const [libraryTotal, setLibraryTotal] = useState(0);
    const [libraryOffset, setLibraryOffset] = useState(0);
    const [libraryBusy, setLibraryBusy] = useState(false);
    const [libraryVisibilityBusy, setLibraryVisibilityBusy] = useState('');
    const [libraryVisibilityError, setLibraryVisibilityError] = useState('');
    const [spacesFailed, setSpacesFailed] = useState(false);
    const [libraryFailed, setLibraryFailed] = useState(false);
    const [directoriesLoading, setDirectoriesLoading] = useState(false);
    const [busyProjects, setBusyProjects] = useState(() => new Set());
    const [trashingProjects, setTrashingProjects] = useState(() => new Set());
    const [trashedProjects, setTrashedProjects] = useState(null);
    const [trashBusy, setTrashBusy] = useState('');
    const [trashFailed, setTrashFailed] = useState(false);
    const [purgeConfirmProject, setPurgeConfirmProject] = useState(null);
    const [purgeError, setPurgeError] = useState('');
    const [emptyTrashConfirm, setEmptyTrashConfirm] = useState(false);
    const [emptyTrashError, setEmptyTrashError] = useState('');
    const uploadInput = useRef(null);
    const allProjectsRequest = useRef(false);
    const projectsLoadedRef = useRef(false);
    const projectsDirtyRef = useRef(false);
    const projectsRef = useRef(projects);
    projectsRef.current = projects;
    const projectTotalRef = useRef(projectTotal);
    projectTotalRef.current = projectTotal;
    const projectOffsetRef = useRef(projectOffset);
    projectOffsetRef.current = projectOffset;
    const statsLoadedRef = useRef(false);
    const statsDirtyRef = useRef(false);
    const quotaLoadedRef = useRef(false);
    const quotaInFlightRef = useRef(false);
    const lastQuotaAttemptRef = useRef(0);
    const perksLoadedRef = useRef(false);
    const perksInFlightRef = useRef(false);
    const lastPerksAttemptRef = useRef(0);
    const agreementAcceptedRef = useRef('');
    const beginProjectLoad = useLatest();
    const beginDirectoryLoad = useLatest();
    const beginStatsLoad = useLatest();
    const beginTrashLoad = useLatest();
    const username = user ? user.username : '';
    const featuredFromUser = user ? user.featuredProject : '';
    const accountContextRef = useRef(username);
    React.useLayoutEffect(() => {
        accountContextRef.current = username;
        return () => {
            accountContextRef.current = null;
        };
    }, [username]);
    const tabRef = useRef(tab);
    tabRef.current = tab;
    const actionLocks = useRef(new Set());

    const recordAgreementAccepted = useCallback(account => {
        if (accountContextRef.current === account) agreementAcceptedRef.current = account;
    }, []);

    const beginAccountAction = name => {
        const key = `${accountContextRef.current}\u0000${name}`;
        if (actionLocks.current.has(key)) return null;
        actionLocks.current.add(key);
        return key;
    };
    const releaseAccountAction = key => actionLocks.current.delete(key);
    const setTab = (nextTab, {preserveError = false} = {}) => {
        const next = new URLSearchParams(searchParams);
        if (nextTab === 'overview') next.delete('section');
        else next.set('section', nextTab);
        if (nextTab !== 'themes') {
            next.delete('themeView');
            next.delete('saved');
        }
        if (nextTab !== 'projects') {
            next.delete('show');
            next.delete('sort');
        }
        next.delete('collectionView');
        if (!preserveError) setActionError('');
        setSearchParams(next);
    };
    const setProjectParam = (key, value, fallback) => {
        const next = new URLSearchParams(searchParams);
        if (value === fallback) next.delete(key);
        else next.set(key, value);
        setSearchParams(next, {replace: true});
    };
    const say = useCallback((message, action) => setToast({message, ...action, id: Date.now()}), []);
    const dismissToast = useCallback(() => setToast(null), []);
    const markBusy = (ids, on) => setBusyProjects(current => {
        const next = new Set(current);
        for (const id of ids) {
            if (on) next.add(id);
            else next.delete(id);
        }
        return next;
    });
    const markTrashing = (ids, on) => setTrashingProjects(current => {
        const next = new Set(current);
        for (const id of ids) {
            if (on) next.add(id);
            else next.delete(id);
        }
        return next;
    });

    useEffect(() => {
        const normalized = normalizeMyStuffParams(searchParams);
        if (normalized.toString() !== searchParams.toString()) {
            setSearchParams(normalized, {replace: true});
        }
    }, [searchParams, setSearchParams]);

    useEffect(() => {
        beginDirectoryLoad();
        beginProjectLoad();
        beginStatsLoad();
        beginTrashLoad();
        allProjectsRequest.current = false;
        projectsLoadedRef.current = false;
        projectsDirtyRef.current = false;
        statsLoadedRef.current = false;
        statsDirtyRef.current = false;
        quotaLoadedRef.current = false;
        quotaInFlightRef.current = false;
        lastQuotaAttemptRef.current = 0;
        perksLoadedRef.current = false;
        perksInFlightRef.current = false;
        lastPerksAttemptRef.current = 0;
        agreementAcceptedRef.current = '';
        setProjects(null);
        setProjectTotal(0);
        setProjectOffset(0);
        setProjectsMoreBusy(false);
        setProjectsMoreFailed(false);
        setAllProjectsLoading(false);
        setFailed(false);
        setQuota(null);
        setQuotaFailed(false);
        setUsageAttempt(0);
        setPerks(null);
        setStats(null);
        setStatsFailed(false);
        setMySpaces(null);
        setLibraryProjects(null);
        setLibraryTotal(0);
        setLibraryOffset(0);
        setLibraryBusy(false);
        setLibraryVisibilityBusy('');
        setLibraryVisibilityError('');
        setSpacesFailed(false);
        setLibraryFailed(false);
        setDirectoriesLoading(false);
        setBusyProjects(new Set());
        setTrashingProjects(new Set());
        setTrashedProjects(null);
        setTrashBusy('');
        setTrashFailed(false);
        setPurgeConfirmProject(null);
        setPurgeError('');
        setEmptyTrashConfirm(false);
        setUploading(false);
        setUploadStatus('');
        setUploadFileName('');
        setPendingUploadFile(null);
        setShowAgreeModal(false);
        setAgreeData(null);
        setAgreeBusy(false);
        setAgreeError('');
        setCollectionProject(null);
        setActionError('');
        setToast(null);
        setInventoryItems(null);
        setInventoryFailed(false);
    }, [beginDirectoryLoad, beginProjectLoad, beginStatsLoad, beginTrashLoad, username]);

    useEffect(() => {
        if (!username) return;
        const context = accountContextRef.current;
        const needsQuota = tab === 'overview' || tab === 'projects' || tab === 'uploads';
        const needsPerks = tab === 'uploads';
        const quotaRetry = usageAttempt !== lastQuotaAttemptRef.current;
        const perksRetry = usageAttempt !== lastPerksAttemptRef.current;
        const fetchQuota = needsQuota && !quotaInFlightRef.current && (!quotaLoadedRef.current || quotaRetry);
        const fetchPerks = needsPerks && !perksInFlightRef.current && (!perksLoadedRef.current || perksRetry);
        if (!fetchQuota && !fetchPerks) return;
        if (fetchQuota) {
            quotaInFlightRef.current = true;
            lastQuotaAttemptRef.current = usageAttempt;
            setQuotaFailed(false);
        }
        if (fetchPerks) {
            perksInFlightRef.current = true;
            lastPerksAttemptRef.current = usageAttempt;
        }
        const quotaPromise = fetchQuota ? api.quota() : null;
        const perksPromise = fetchPerks ? api.perks() : null;
        Promise.allSettled([
            quotaPromise || Promise.resolve(null),
            perksPromise || Promise.resolve(null)
        ]).then(([quotaResult, perksResult]) => {
            if (accountContextRef.current !== context) return;
            batchUpdates(() => {
                if (quotaPromise) {
                    quotaInFlightRef.current = false;
                    if (quotaResult.status === 'fulfilled') {
                        quotaLoadedRef.current = true;
                        setQuota(quotaResult.value);
                        setQuotaFailed(false);
                    } else {
                        quotaLoadedRef.current = false;
                        setQuotaFailed(true);
                    }
                }
                if (perksPromise) {
                    perksInFlightRef.current = false;
                    if (perksResult.status === 'fulfilled') {
                        perksLoadedRef.current = true;
                        setPerks(perksResult.value.current || null);
                    } else {
                        perksLoadedRef.current = false;
                    }
                }
            });
        });
    }, [tab, usageAttempt, username]);

    useEffect(() => {
        setFeaturedProject(featuredFromUser);
    }, [featuredFromUser]);

    const loadStats = useCallback(() => {
        if (!username) {
            setStats(null);
            setStatsFailed(false);
            return;
        }
        const context = accountContextRef.current;
        const fresh = beginStatsLoad();
        statsLoadedRef.current = true;
        statsDirtyRef.current = false;
        setStatsFailed(false);
        api.stats()
            .then(fresh(data => {
                if (accountContextRef.current !== context) return;
                if (data && data.stats) setStats(data.stats);
                else {
                    statsLoadedRef.current = false;
                    setStatsFailed(true);
                }
            }))
            .catch(fresh(() => {
                if (accountContextRef.current === context) {
                    statsLoadedRef.current = false;
                    setStatsFailed(true);
                }
            }));
    }, [beginStatsLoad, username]);

    useEffect(() => {
        if (!username || tab !== 'overview') return;
        if (!statsLoadedRef.current || statsDirtyRef.current) loadStats();
    }, [loadStats, tab, username]);

    const load = useCallback(() => {
        const fresh = beginProjectLoad();
        allProjectsRequest.current = false;
        setAllProjectsLoading(false);
        if (!username || tab !== 'projects') {
            return;
        }
        projectsLoadedRef.current = true;
        projectsDirtyRef.current = false;
        setProjects(null);
        setProjectTotal(0);
        setProjectOffset(0);
        setProjectsMoreBusy(false);
        setProjectsMoreFailed(false);
        setFailed(false);
        api.myProjectPage(username)
            .then(fresh(data => {
                const page = data.projects || [];
                batchUpdates(() => {
                    setProjects(page);
                    setProjectTotal(Number.isFinite(data.total) ? data.total : page.length);
                    setProjectOffset(Number.isFinite(data.nextOffset) ? data.nextOffset : page.length);
                });
            }))
            .catch(fresh(() => {
                projectsLoadedRef.current = false;
                setFailed(true);
            }));
    }, [beginProjectLoad, username, tab]);

    useEffect(() => {
        if (!username || tab !== 'projects') return;
        if (!projectsLoadedRef.current || projectsDirtyRef.current) load();
    }, [load, tab, username]);

    // Filtering, sorting and searching cover every project, so fetch the
    // rest of the list once instead of page by page.
    const loadAllProjects = useCallback(() => {
        if (!username || allProjectsRequest.current) return;
        const fresh = beginProjectLoad();
        allProjectsRequest.current = true;
        setProjectsMoreBusy(false);
        setProjectsMoreFailed(false);
        setAllProjectsLoading(true);
        api.myProjects(username)
            .then(fresh(data => {
                const all = data.projects || [];
                batchUpdates(() => {
                    setProjects(all);
                    setProjectTotal(all.length);
                    setProjectOffset(all.length);
                    setAllProjectsLoading(false);
                });
            }))
            .catch(fresh(() => {
                allProjectsRequest.current = false;
                batchUpdates(() => {
                    setProjectsMoreFailed(true);
                    setAllProjectsLoading(false);
                });
            }));
    }, [beginProjectLoad, username]);

    const loadInventory = useCallback(() => {
        if (!username || tab !== 'inventory') return;
        const context = accountContextRef.current;
        setInventoryItems(null);
        setInventoryFailed(false);
        api.gameInventory()
            .then(result => {
                if (accountContextRef.current === context) {
                    setInventoryItems((result.inventory && result.inventory.items) || []);
                }
            })
            .catch(() => {
                if (accountContextRef.current === context) setInventoryFailed(true);
            });
    }, [tab, username]);

    useEffect(() => {
        loadInventory();
    }, [loadInventory]);

    const loadTrash = useCallback(() => {
        if (!username || tab !== 'trash') return;
        const fresh = beginTrashLoad();
        setTrashedProjects(null);
        setTrashFailed(false);
        api.trash()
            .then(fresh(data => setTrashedProjects(data.projects || [])))
            .catch(fresh(() => setTrashFailed(true)));
    }, [beginTrashLoad, tab, username]);

    useEffect(() => {
        if (tab === 'trash') loadTrash();
        else beginTrashLoad();
    }, [beginTrashLoad, loadTrash, tab]);

    const refreshUsage = useCallback(({storage = true} = {}) => {
        if (!username) return;
        const context = accountContextRef.current;
        if (storage) {
            if (tabRef.current === 'overview' || tabRef.current === 'projects' || tabRef.current === 'uploads') {
                api.quota()
                    .then(data => {
                        if (accountContextRef.current === context) {
                            batchUpdates(() => {
                                setQuota(data);
                                setQuotaFailed(false);
                            });
                        }
                    })
                    .catch(() => {
                        if (accountContextRef.current === context) setQuotaFailed(true);
                    });
            } else {
                quotaLoadedRef.current = false;
            }
        }
        if (tabRef.current === 'overview') {
            api.stats()
                .then(data => {
                    if (accountContextRef.current === context) {
                        statsDirtyRef.current = false;
                        setStats(data.stats || null);
                    }
                })
                .catch(() => {});
        } else {
            statsDirtyRef.current = true;
        }
    }, [username]);

    const restoreProjects = async (list, {fromTrash = false} = {}) => {
        const context = accountContextRef.current;
        const actionKey = beginAccountAction('project-lifecycle');
        if (!actionKey) return;
        if (fromTrash) setTrashBusy(`restore:${list[0].id}`);
        setActionError('');
        try {
            const outcomes = await runWithConcurrency(list, BULK_CONCURRENCY, async project => {
                if (accountContextRef.current !== context) return {skipped: true, project};
                try {
                    const data = await api.restoreProject(project.id);
                    return {ok: true, project, restored: data && data.project ? data.project : null};
                } catch (e) {
                    return {ok: false, project, error: e};
                }
            });
            if (accountContextRef.current !== context) return;
            const restored = [];
            const restoredRecords = [];
            let missingRecord = false;
            let lastError = null;
            for (const outcome of outcomes) {
                if (outcome.skipped) continue;
                if (outcome.ok) {
                    restored.push(outcome.project);
                    if (outcome.restored) restoredRecords.push(outcome.restored);
                    else missingRecord = true;
                } else {
                    lastError = outcome.error;
                }
            }
            if (lastError) setActionError(lastError.message || 'Could not restore this project.');
            if (!restored.length) return;
            const ids = new Set(restored.map(project => project.id));
            const canMergeInline = projectsLoadedRef.current &&
                projectsRef.current !== null &&
                projectOffsetRef.current >= projectTotalRef.current &&
                !missingRecord;
            beginProjectLoad();
            setProjectsMoreBusy(false);
            allProjectsRequest.current = false;
            setAllProjectsLoading(false);
            batchUpdates(() => {
                setTrashedProjects(current => (current ? current.filter(project => !ids.has(project.id)) : current));
                if (canMergeInline) {
                    setProjects(current => (current ? mergeProjectsByEditedDesc(current, restoredRecords) : current));
                    setProjectTotal(total => total + restoredRecords.length);
                    setProjectOffset(offset => offset + restoredRecords.length);
                } else if (projectsLoadedRef.current) {
                    projectsDirtyRef.current = true;
                }
                say(restored.length === 1 ?
                    communityText('Restored “{value1}”.', {value1: restored[0].title}) :
                    communityText('Restored {value1} projects.', {value1: restored.length}));
            });
            if (tabRef.current === 'projects' && !canMergeInline) load();
            refreshUsage();
        } finally {
            releaseAccountAction(actionKey);
            if (accountContextRef.current === context && fromTrash) setTrashBusy('');
        }
    };

    const purgeTrashedProject = async project => {
        const context = accountContextRef.current;
        const actionKey = beginAccountAction('project-lifecycle');
        if (!actionKey) return;
        setTrashBusy(`purge:${project.id}`);
        setPurgeError('');
        try {
            await api.purgeProject(project.id);
            if (accountContextRef.current === context) {
                batchUpdates(() => {
                    setTrashedProjects(current => removeProjectById(current, project.id));
                    setPurgeConfirmProject(null);
                    say(communityText('Deleted “{value1}” forever.', {value1: project.title}));
                });
                refreshUsage();
            }
        } catch (e) {
            if (accountContextRef.current === context) {
                setPurgeError(e.message || 'Could not permanently delete this project.');
            }
        } finally {
            releaseAccountAction(actionKey);
            if (accountContextRef.current === context) setTrashBusy('');
        }
    };

    const emptyTrash = async () => {
        const context = accountContextRef.current;
        const actionKey = beginAccountAction('project-lifecycle');
        if (!actionKey) return;
        const list = trashedProjects || [];
        setTrashBusy('empty');
        setEmptyTrashError('');
        let deletedIds = new Set();
        try {
            let firstError = null;
            const outcomes = await runWithConcurrency(list, BULK_CONCURRENCY, async project => {
                if (firstError || accountContextRef.current !== context) return {skipped: true, project};
                try {
                    await api.purgeProject(project.id);
                    return {ok: true, project};
                } catch (e) {
                    if (!firstError) firstError = e;
                    return {ok: false, project, error: e};
                }
            });
            if (accountContextRef.current !== context) return;
            deletedIds = new Set(outcomes.filter(outcome => outcome.ok).map(outcome => outcome.project.id));
            batchUpdates(() => {
                if (deletedIds.size) {
                    setTrashedProjects(current => removeProjectsByIds(current, deletedIds));
                }
                if (firstError) {
                    setEmptyTrashError(firstError.message || 'Could not permanently delete this project.');
                } else {
                    setEmptyTrashConfirm(false);
                    say(communityText('Deleted {value1} projects forever.', {value1: deletedIds.size}));
                }
            });
        } finally {
            releaseAccountAction(actionKey);
            if (accountContextRef.current === context) {
                setTrashBusy('');
                if (deletedIds.size) refreshUsage();
            }
        }
    };

    const loadMoreProjects = async () => {
        if (!username || allProjectsLoading || projectsMoreBusy || projectOffset >= projectTotal) return;
        const isCurrent = beginProjectLoad()(() => true);
        setProjectsMoreBusy(true);
        setProjectsMoreFailed(false);
        try {
            const data = await api.myProjectPage(username, {offset: projectOffset, limit: 24});
            if (!isCurrent()) return;
            batchUpdates(() => {
                setProjects(current => {
                    const byId = new Map((current || []).map(project => [project.id, project]));
                    for (const project of data.projects || []) byId.set(project.id, project);
                    return Array.from(byId.values());
                });
                setProjectTotal(Number.isFinite(data.total) ? data.total : projectTotal);
                setProjectOffset(Number.isFinite(data.nextOffset) ? data.nextOffset : projectOffset + 24);
                setProjectsMoreBusy(false);
            });
        } catch (e) {
            if (isCurrent()) {
                batchUpdates(() => {
                    setProjectsMoreFailed(true);
                    setProjectsMoreBusy(false);
                });
            }
        }
    };

    const loadDirectories = useCallback(() => {
        const fresh = beginDirectoryLoad();
        setDirectoriesLoading(true);
        setSpacesFailed(false);
        api.mySpaces().then(fresh(spacesResult => {
            setMySpaces(spacesResult.spaces || []);
            setDirectoriesLoading(false);
        })).catch(fresh(() => {
            setSpacesFailed(true);
            setDirectoriesLoading(false);
        }));
    }, [beginDirectoryLoad]);

    const loadLibrary = useCallback(() => {
        if (!username || tab !== 'library') return;
        const context = accountContextRef.current;
        setLibraryProjects(null);
        setLibraryFailed(false);
        api.library().then(data => {
            if (accountContextRef.current !== context) return;
            const items = data.projects || [];
            batchUpdates(() => {
                setLibraryProjects(items);
                setLibraryTotal(Number.isFinite(data.total) ? data.total : items.length);
                setLibraryOffset(Number.isFinite(data.nextOffset) ? data.nextOffset : items.length);
            });
        }).catch(() => {
            if (accountContextRef.current === context) setLibraryFailed(true);
        });
    }, [tab, username]);

    useEffect(() => {
        loadLibrary();
    }, [loadLibrary]);

    useEffect(() => {
        if (!username || !['collections', 'spaces'].includes(tab)) return;
        if (directoriesLoading || spacesFailed || mySpaces !== null) return;
        loadDirectories();
    }, [directoriesLoading, loadDirectories, mySpaces, spacesFailed, tab, username]);

    const retryDirectories = () => {
        setMySpaces(null);
        loadDirectories();
    };

    const retryLibrary = () => {
        setLibraryProjects(null);
        setLibraryTotal(0);
        setLibraryOffset(0);
        loadLibrary();
    };

    const loadMoreLibrary = async () => {
        if (libraryBusy || libraryOffset >= libraryTotal) return;
        const context = accountContextRef.current;
        setLibraryBusy(true);
        setLibraryVisibilityError('');
        try {
            const data = await api.library({offset: libraryOffset, limit: 24});
            if (accountContextRef.current !== context) return;
            setLibraryProjects(current => {
                const byId = new Map((current || []).map(project => [project.id, project]));
                for (const project of data.projects || []) byId.set(project.id, project);
                return Array.from(byId.values());
            });
            setLibraryTotal(Number.isFinite(data.total) ? data.total : libraryTotal);
            setLibraryOffset(Number.isFinite(data.nextOffset) ? data.nextOffset : libraryOffset + 24);
        } catch (e) {
            if (accountContextRef.current === context) {
                setLibraryVisibilityError(e.message || 'Could not load more library projects.');
            }
        } finally {
            if (accountContextRef.current === context) setLibraryBusy(false);
        }
    };

    const changeLibraryProjectVisibility = async project => {
        const actionKey = beginAccountAction(`library-visibility:${project.id}`);
        if (!actionKey) return;
        const context = accountContextRef.current;
        const nextPublic = project.libraryPublic === false;
        setLibraryVisibilityBusy(project.id);
        setLibraryVisibilityError('');
        try {
            const result = await api.setLibraryProjectVisibility(project.id, nextPublic);
            if (accountContextRef.current !== context) return;
            const libraryPublic = result.public !== false;
            const updateVisibility = item => {
                if (item.id !== project.id) return item;
                return {...item, libraryPublic};
            };
            setLibraryProjects(current => (current || []).map(updateVisibility));
            say(libraryPublic ?
                communityText('“{value1}” shows in your public library again.', {value1: project.title}) :
                communityText('“{value1}” is hidden from your public library.', {value1: project.title}), {
                handleAction: () => changeLibraryProjectVisibility({...project, libraryPublic})
            });
        } catch (e) {
            if (accountContextRef.current === context) {
                setLibraryVisibilityError(e.message || 'Could not update this library item.');
            }
        } finally {
            if (accountContextRef.current === context) setLibraryVisibilityBusy('');
            releaseAccountAction(actionKey);
        }
    };

    const removeLibraryProject = async project => {
        const actionKey = beginAccountAction(`library-remove:${project.id}`);
        if (!actionKey) return;
        const context = accountContextRef.current;
        setLibraryVisibilityBusy(project.id);
        setLibraryVisibilityError('');
        try {
            await api.unsaveProject(project.id);
            if (accountContextRef.current !== context) return;
            setLibraryProjects(current => (current || []).filter(item => item.id !== project.id));
            setLibraryTotal(total => Math.max(0, total - 1));
            setLibraryOffset(offset => Math.max(0, offset - 1));
            say(communityText('Removed “{value1}” from your library.', {value1: project.title}), {
                handleAction: () => {
                    setToast(null);
                    api.saveProject(project.id)
                        .then(() => {
                            if (accountContextRef.current !== context) return;
                            loadLibrary();
                            say(communityText('Put “{value1}” back in your library.', {value1: project.title}));
                        })
                        .catch(e => {
                            if (accountContextRef.current === context) {
                                setLibraryVisibilityError(e.message || 'Could not save this project to your library.');
                            }
                        });
                }
            });
        } catch (e) {
            if (accountContextRef.current === context) {
                setLibraryVisibilityError(e.message || 'Could not remove this project from your library.');
            }
        } finally {
            if (accountContextRef.current === context) setLibraryVisibilityBusy('');
            releaseAccountAction(actionKey);
        }
    };

    const {askThenShare, shareQuestion} = useShareQuestion();

    // Share or unshare, then say so with a way back.
    const setShared = async (project, aiDisclosure) => {
        const actionKey = beginAccountAction(`visibility:${project.id}`);
        if (!actionKey) return;
        const context = accountContextRef.current;
        const sharing = !project.shared;
        markBusy([project.id], true);
        setActionError('');
        try {
            if (aiDisclosure && aiDisclosure.level) {
                const labelled = await api.updateProject(project.id, {aiDisclosure});
                if (accountContextRef.current === context) {
                    setProjects(current => replaceProjectById(current, labelled.project));
                }
            }
            const data = sharing ? await api.publish(project.id) : await api.unpublish(project.id);
            if (accountContextRef.current !== context) return;
            const updated = data.project || {...project, shared: sharing, visibility: sharing ? 'public' : 'private'};
            batchUpdates(() => {
                setProjects(current => replaceProjectById(current, updated));
                if (!sharing && featuredProject === project.id) setFeaturedProject('');
                say(sharing ?
                    communityText('Shared “{value1}”. Anyone can find and play it now.', {value1: project.title}) :
                    communityText('Unshared “{value1}”. It is a draft again.', {value1: project.title}), {
                    handleAction: () => {
                        setToast(null);
                        setShared(updated, null);
                    }
                });
            });
            refreshUsage({storage: false});
        } catch (e) {
            if (accountContextRef.current === context) {
                setActionError(e.message || (sharing ? 'Could not share this project.' : 'Could not unshare this project.'));
            }
        } finally {
            releaseAccountAction(actionKey);
            if (accountContextRef.current === context) markBusy([project.id], false);
        }
    };

    const toggleShared = project => (project.shared ?
        setShared(project, null) :
        askThenShare(project, answer => setShared(project, answer)));

    // Trash is recoverable, so this acts at once and offers the way back
    // rather than asking first.
    const trashProjects = async list => {
        const actionKey = beginAccountAction('project-lifecycle');
        if (!actionKey) return;
        const context = accountContextRef.current;
        const targetIds = list.map(project => project.id);
        markBusy(targetIds, true);
        markTrashing(targetIds, true);
        setActionError('');
        try {
            const outcomes = await runWithConcurrency(list, BULK_CONCURRENCY, async project => {
                if (accountContextRef.current !== context) return {skipped: true, project};
                try {
                    const data = await api.deleteProject(project.id);
                    return {ok: true, project, response: data || {}};
                } catch (e) {
                    return {ok: false, project, error: e};
                }
            });
            if (accountContextRef.current !== context) return;
            const moved = [];
            const trashedEntries = [];
            let lastError = null;
            const now = Date.now();
            for (const outcome of outcomes) {
                if (outcome.skipped) continue;
                if (outcome.ok) {
                    moved.push(outcome.project);
                    trashedEntries.push({
                        id: outcome.project.id,
                        title: outcome.project.title,
                        deletedAt: now,
                        purgeAt: outcome.response.recoverableUntil || 0,
                        recoveryDays: outcome.response.recoveryDays || 0,
                        thumbUrl: outcome.project.thumbUrl || ''
                    });
                } else {
                    lastError = outcome.error;
                }
            }
            const movedIds = new Set(moved.map(project => project.id));
            if (moved.length) {
                beginProjectLoad();
                setProjectsMoreBusy(false);
                allProjectsRequest.current = false;
                setAllProjectsLoading(false);
            }
            batchUpdates(() => {
                if (moved.length) {
                    setProjects(current => removeProjectsByIds(current, movedIds));
                    setProjectTotal(total => Math.max(0, total - moved.length));
                    setProjectOffset(offset => Math.max(0, offset - moved.length));
                    setTrashedProjects(current => (
                        current ? [...trashedEntries, ...current.filter(item => !movedIds.has(item.id))] : current
                    ));
                    if (movedIds.has(featuredProject)) setFeaturedProject('');
                }
                if (lastError) {
                    setActionError(moved.length ?
                        communityText('Moved {value1} of {value2} projects to Trash. {value3}', {
                            value1: moved.length,
                            value2: list.length,
                            value3: lastError.message || ''
                        }) :
                        lastError.message || 'Could not move this project to Trash.');
                }
                if (moved.length) {
                    say(moved.length === 1 ?
                        communityText('Moved “{value1}” to Trash.', {value1: moved[0].title}) :
                        communityText('Moved {value1} projects to Trash.', {value1: moved.length}), {
                        handleAction: () => {
                            setToast(null);
                            restoreProjects(moved);
                        }
                    });
                }
            });
            if (moved.length) refreshUsage();
        } finally {
            releaseAccountAction(actionKey);
            if (accountContextRef.current === context) {
                markBusy(targetIds, false);
                markTrashing(targetIds, false);
            }
        }
    };

    const toggleFeatured = async project => {
        const id = project.id;
        const actionKey = beginAccountAction('feature');
        if (!actionKey) return;
        const context = accountContextRef.current;
        const previous = featuredProject;
        const next = featuredProject === id ? '' : id;
        markBusy([id], true);
        try {
            setActionError('');
            await api.updateProfile({featuredProject: next});
            if (accountContextRef.current !== context) return;
            setFeaturedProject(next);
            say(next ?
                communityText('“{value1}” is featured on your profile.', {value1: project.title}) :
                communityText('“{value1}” is no longer featured on your profile.', {value1: project.title}), {
                handleAction: () => {
                    setToast(null);
                    api.updateProfile({featuredProject: previous})
                        .then(() => {
                            if (accountContextRef.current === context) setFeaturedProject(previous);
                        })
                        .catch(e => {
                            if (accountContextRef.current === context) {
                                setActionError(e.message || 'Could not update the featured project.');
                            }
                        });
                }
            });
        } catch (e) {
            if (accountContextRef.current === context) {
                setActionError(e.message || 'Could not update the featured project.');
            }
        } finally {
            releaseAccountAction(actionKey);
            if (accountContextRef.current === context) markBusy([id], false);
        }
    };

    const createFromSb3 = useCallback(async (file, onUploadProgress, onStage) => {
        let created;
        try {
            const title = file.name.replace(/\.sb3$/i, '') || 'Untitled';
            onStage?.('reading');
            created = await api.createProject({title});
            let uploadFile = file;
            let extensions;
            let preparedSizeBytes = 0;
            try {
                const prepared = await api.prepareSparseProjectUpload(created.id, file, {
                    withExtensions: true,
                    onStage
                });
                uploadFile = prepared.blob;
                extensions = prepared.extensions;
                preparedSizeBytes = Number(prepared.sizeBytes) || 0;
            } catch (e) {
                if (e.code === 'project_too_large' || e.code === 'extension_source_unavailable') throw e;
            }
            onStage?.('uploading');
            const uploaded = await api.uploadProject(created.id, uploadFile, null, onUploadProgress, {extensions});
            const uploadedProject = (uploaded && uploaded.project) || {};
            const now = Date.now();
            const resolvedTitle = uploadedProject.title || (created && created.title) || title;
            const record = {
                id: created.id,
                owner: accountContextRef.current,
                shared: false,
                visibility: 'private',
                created: (created && created.created) || now,
                edited: uploadedProject.edited || now,
                views: 0,
                loveCount: 0,
                sizeBytes: (uploaded && uploaded.sizeBytes) || preparedSizeBytes || file.size || 0,
                thumbUrl: (uploaded && uploaded.thumbUrl) || '',
                ...uploadedProject,
                title: resolvedTitle
            };
            return {...created, title: record.title, project: record};
        } catch (e) {
            if (created && e.code !== 'upload_processing_timeout') {
                await api.deleteProject(created.id).catch(() => {});
            }
            throw e;
        }
    }, []);

    const reconcileUploadedProject = useCallback((projectId, context) => {
        if (!projectId) return;
        api.getProject(projectId)
            .then(data => {
                if (accountContextRef.current !== context || !data || !data.project) return;
                const fresh = data.project;
                setProjects(current => {
                    if (!current || !current.some(item => item.id === fresh.id)) return current;
                    return replaceProjectById(current, fresh);
                });
            })
            .catch(() => {});
    }, []);

    const sayUploaded = useCallback((file, created) => {
        const title = (created && created.title) || file.name.replace(/\.sb3$/i, '');
        say(communityText('Uploaded “{value1}”. It stays a draft until you share it.', {value1: title}), created && created.id ? {
            actionLabel: communityText('Open in editor'),
            handleAction: () => window.location.assign(editorUrl({platformProject: created.id}))
        } : null);
    }, [communityText, say]);

    const finishUpload = useCallback((file, created) => {
        const context = accountContextRef.current;
        const record = created && created.project;
        const canInsertInline = projectsLoadedRef.current && projectsRef.current !== null && Boolean(record);
        beginProjectLoad();
        setProjectsMoreBusy(false);
        allProjectsRequest.current = false;
        batchUpdates(() => {
            setAllProjectsLoading(false);
            if (canInsertInline) {
                setProjects(current => (current ? mergeProjectsByEditedDesc(current, [record]) : [record]));
                setProjectTotal(total => total + 1);
                setProjectOffset(offset => offset + 1);
            } else if (projectsLoadedRef.current) {
                projectsDirtyRef.current = true;
            }
            setTab('projects');
            sayUploaded(file, created);
        });
        if (tabRef.current === 'projects' && !canInsertInline) load();
        if (canInsertInline && record) reconcileUploadedProject(record.id, context);
        refreshUsage();
    }, [beginProjectLoad, load, reconcileUploadedProject, refreshUsage, sayUploaded]);

    const openAgreementForUpload = useCallback(async (file, context, agreementFromError) => {
        agreementAcceptedRef.current = '';
        let ag = agreementFromError;
        if (!ag || !ag.version) {
            try {
                const agreementData = await api.agreement();
                if (accountContextRef.current !== context) return false;
                ag = agreementData && agreementData.agreement;
            } catch (err) {
                return false;
            }
        }
        if (ag && ag.version > 0 && !ag.accepted) {
            setAgreeData(ag);
            setPendingUploadFile(file);
            setShowAgreeModal(true);
            return true;
        }
        return false;
    }, []);

    const uploadSb3 = async event => {
        const file = event.target.files[0];
        const context = accountContextRef.current;
        event.target.value = '';
        if (!file) return;
        if (!file.name.toLowerCase().endsWith('.sb3')) {
            setActionError('Choose a Scratch .sb3 project file.');
            return;
        }
        if (storageFull(quota)) {
            setActionError(quota.shared ?
                'Your Rotur storage is full. Delete projects or backpack items you no longer need and empty the trash, or get more storage with a Rotur membership at rotur.dev/membership.' :
                'Your storage is full. Delete projects you no longer need and empty them from the trash before uploading.');
            return;
        }
        const actionKey = beginAccountAction('upload');
        if (!actionKey) return;

        setActionError('');
        setUploading(true);
        setUploadFileName(file.name);
        setUploadStatus('Preparing project…');

        if (agreementAcceptedRef.current !== context) {
            try {
                const agreementData = await api.agreement();
                if (accountContextRef.current !== context) {
                    releaseAccountAction(actionKey);
                    return;
                }
                const ag = agreementData.agreement;
                if (ag.version > 0 && !ag.accepted) {
                    setAgreeData(ag);
                    setPendingUploadFile(file);
                    setShowAgreeModal(true);
                    setUploading(false);
                    setUploadStatus('');
                    setUploadFileName('');
                    releaseAccountAction(actionKey);
                    return;
                }
                recordAgreementAccepted(context);
            } catch (e) {
                if (accountContextRef.current === context) {
                    setActionError('Could not check the community agreement. Try the upload again.');
                    setUploading(false);
                    setUploadStatus('');
                    setUploadFileName('');
                }
                releaseAccountAction(actionKey);
                return;
            }
        }

        try {
            const created = await createFromSb3(file, (loaded, total) => {
                if (accountContextRef.current === context) {
                    setUploadStatus(uploadProgressLabel(loaded, total));
                }
            }, stage => {
                if (accountContextRef.current === context) {
                    setUploadStatus(uploadStageLabel(stage));
                }
            });
            if (accountContextRef.current !== context) return;
            finishUpload(file, created);
        } catch (e) {
            if (accountContextRef.current === context) {
                if (isAgreementRequiredError(e)) {
                    const opened = await openAgreementForUpload(file, context, e.data && e.data.agreement);
                    if (opened) return;
                }
                setActionError(e.message || 'Could not upload that project.');
                if (shouldRefreshProjectsAfterUploadError(e)) {
                    projectsDirtyRef.current = true;
                    setTab('projects', {preserveError: true});
                    if (tabRef.current === 'projects') load();
                }
            }
        } finally {
            releaseAccountAction(actionKey);
            if (accountContextRef.current === context) {
                setUploading(false);
                setUploadStatus('');
                setUploadFileName('');
            }
        }
    };

    const confirmAgreeAndUpload = useCallback(async () => {
        const actionKey = beginAccountAction('upload');
        if (!actionKey) return;
        const context = accountContextRef.current;
        setAgreeBusy(true);
        setAgreeError('');
        let agreementAccepted = false;
        try {
            await api.acceptAgreement();
            if (accountContextRef.current !== context) return;
            agreementAccepted = true;
            recordAgreementAccepted(context);
            const file = pendingUploadFile;
            setPendingUploadFile(null);
            setShowAgreeModal(false);
            setAgreeData(null);
            setActionError('');
            setUploading(true);
            setUploadFileName(file ? file.name : '');
            setUploadStatus('Preparing project…');
            if (!file) throw new Error('Choose the project file again.');
            const created = await createFromSb3(file, (loaded, total) => {
                if (accountContextRef.current === context) {
                    setUploadStatus(uploadProgressLabel(loaded, total));
                }
            }, stage => {
                if (accountContextRef.current === context) {
                    setUploadStatus(uploadStageLabel(stage));
                }
            });
            if (accountContextRef.current !== context) return;
            finishUpload(file, created);
        } catch (e) {
            if (accountContextRef.current === context) {
                const target = uploadErrorTarget(agreementAccepted, e);
                if (target.actionError) setActionError(target.actionError);
                if (target.agreementError) setAgreeError(target.agreementError);
                if (agreementAccepted && shouldRefreshProjectsAfterUploadError(e)) {
                    projectsDirtyRef.current = true;
                    setTab('projects', {preserveError: true});
                    if (tabRef.current === 'projects') load();
                }
            }
        } finally {
            releaseAccountAction(actionKey);
            if (accountContextRef.current === context) {
                setAgreeBusy(false);
                setUploading(false);
                setUploadStatus('');
                setUploadFileName('');
            }
        }
    }, [pendingUploadFile, load, createFromSb3, finishUpload, recordAgreementAccepted]);

    const cancelAgreeModal = useCallback(() => {
        setPendingUploadFile(null);
        setShowAgreeModal(false);
        setAgreeData(null);
        setAgreeError('');
    }, []);
    const purgeBusy = purgeConfirmProject && trashBusy === `purge:${purgeConfirmProject.id}`;
    const purgeDetails = purgeConfirmProject ? trashPurgeConfirmation(purgeConfirmProject) : null;
    const dismissPurgeConfirm = useCallback(() => {
        if (!trashBusy) {
            setPurgeConfirmProject(null);
            setPurgeError('');
        }
    }, [trashBusy]);
    const chooseUpload = () => uploadInput.current && uploadInput.current.click();

    if (loading) {
        return <main className={styles.page}><StatusMessage /></main>;
    }
    if (!user && tab === 'themes') {
        return (
            <main className={styles.page}>
                <PageHeader compact className={styles.header} title={communityText('My stuff')} />
                <MyStuffThemes onSignIn={login} />
            </main>
        );
    }
    if (!user) {
        return (
            <main className={styles.page}>
                <SignInPrompt onSignIn={login}>{communityText('Sign in to see your projects.')}</SignInPrompt>
            </main>
        );
    }

    let content;
    if (tab === 'overview') {
        content = (
            <MyStuffOverview
                stats={stats}
                statsFailed={statsFailed}
                quota={quota}
                username={username}
                onRetryStats={loadStats}
            />
        );
    } else if (tab === 'shared') {
        content = <SharedProjects key={username} />;
    } else if (tab === 'library') {
        content = (
            <MyStuffLibrary
                projects={libraryProjects || []}
                total={libraryTotal}
                loading={libraryProjects === null && !libraryFailed}
                error={libraryFailed}
                hasMore={libraryOffset < libraryTotal}
                moreBusy={libraryBusy}
                actionBusy={libraryVisibilityBusy}
                actionError={libraryVisibilityError}
                onRetry={retryLibrary}
                onLoadMore={loadMoreLibrary}
                onChangeVisibility={changeLibraryProjectVisibility}
                onRemove={removeLibraryProject}
            />
        );
    } else if (tab === 'uploads') {
        content = (
            <MyStuffStorage
                error={quotaFailed}
                quota={quota}
                perks={perks}
                onRetry={() => setUsageAttempt(value => value + 1)}
            />
        );
    } else if (tab === 'agreement') {
        content = <AgreementTab key={username} />;
    } else if (tab === 'themes') {
        content = <MyStuffThemes username={username} />;
    } else if (tab === 'inventory') {
        content = <Inventory items={inventoryItems} error={inventoryFailed} onRetry={loadInventory} />;
    } else if (tab === 'trash') {
        content = (
            <MyStuffTrash
                projects={trashedProjects}
                failed={trashFailed}
                busy={trashBusy}
                onRetry={loadTrash}
                onRestore={project => restoreProjects([project], {fromTrash: true})}
                onPurge={project => {
                    setPurgeError('');
                    setPurgeConfirmProject(project);
                }}
                onEmpty={() => {
                    setEmptyTrashError('');
                    setEmptyTrashConfirm(true);
                }}
            />
        );
    } else if (tab === 'collections' || tab === 'spaces') {
        content = (
            <MyStuffSpaces
                key={tab}
                mode={tab}
                spaces={mySpaces}
                error={spacesFailed}
                onRetry={retryDirectories}
            />
        );
    } else {
        content = (
            <section>
                <SectionHeading
                    title={communityText('My projects')}
                    actions={projectTotal ? (
                        <span className={styles.count}>
                            {projectTotal === 1 ? communityText('1 project') : communityText('{value1} projects', {value1: projectTotal})}
                        </span>
                    ) : null}
                />
                <MyStuffProjects
                    projects={projects}
                    failed={failed}
                    hasMore={projectOffset < projectTotal}
                    moreBusy={projectsMoreBusy}
                    moreFailed={projectsMoreFailed}
                    allLoading={allProjectsLoading}
                    busyIds={busyProjects}
                    trashingIds={trashingProjects}
                    featuredProject={featuredProject}
                    show={projectShow}
                    sort={projectSort}
                    onShowChange={value => setProjectParam('show', value, 'all')}
                    onSortChange={value => setProjectParam('sort', value, 'edited')}
                    onRetry={load}
                    onLoadMore={loadMoreProjects}
                    onNeedAll={loadAllProjects}
                    onShare={toggleShared}
                    onFeature={toggleFeatured}
                    onTrash={trashProjects}
                    onCollection={setCollectionProject}
                    onUpload={chooseUpload}
                />
            </section>
        );
    }

    return (
        <main className={styles.page}>
            {shareQuestion}
            <PageHeader
                compact
                className={styles.header}
                title={communityText('My stuff')}
                actions={(
                    <React.Fragment>
                        <input
                            ref={uploadInput}
                            className={styles.hiddenInput}
                            type="file"
                            accept=".sb3,application/x.scratch.sb3"
                            onChange={uploadSb3}
                        />
                        <Button
                            busy={uploading}
                            busyLabel={uploadStatus || communityText('Uploading…')}
                            onClick={chooseUpload}
                            title={communityText('Upload .sb3')}
                        >
                            <Upload size={16} aria-hidden="true" />
                            <span className={styles.uploadLabel}>{communityText('Upload .sb3')}</span>
                        </Button>
                        <Button as="a" variant="primary" href={editorUrl()}>
                            <Plus size={16} />{communityText('New project')}</Button>
                    </React.Fragment>
                )}
            />

            {showAgreeModal && agreeData ? (
                <Modal
                    className={styles.agreeModal}
                    title={communityText('Upload agreement v{value1}', {value1: agreeData.version})}
                    onClose={cancelAgreeModal}
                    dismissDisabled={agreeBusy}
                    actions={(
                        <React.Fragment>
                            <Button
                                onClick={cancelAgreeModal}
                                disabled={agreeBusy}
                            >{communityText('Cancel')}</Button>
                            <Button
                                variant="primary"
                                onClick={confirmAgreeAndUpload}
                                busy={agreeBusy}
                                busyLabel={communityText('Accepting…')}
                            >
                                {communityText('Accept v{value1} & upload', {value1: agreeData.version})}
                            </Button>
                        </React.Fragment>
                    )}
                >
                    <div className={styles.agreeModalBody}>
                        <Markdown className={styles.agreementText}>{agreeData.text}</Markdown>
                    </div>
                    {agreeError ? <Notice variant="error">{agreeError}</Notice> : null}
                    <p className={styles.agreementPrompt}>{communityText('You must accept this agreement before you can upload projects.')}</p>
                </Modal>
            ) : null}

            {purgeConfirmProject ? (
                <ConfirmModal
                    destructive
                    icon={Trash2}
                    title={purgeDetails.title}
                    confirmLabel={purgeDetails.action}
                    busy={Boolean(purgeBusy)}
                    busyLabel={communityText('Deleting…')}
                    error={purgeError}
                    onConfirm={() => purgeTrashedProject(purgeConfirmProject)}
                    onCancel={dismissPurgeConfirm}
                >
                    {purgeDetails.body}
                </ConfirmModal>
            ) : null}

            {emptyTrashConfirm ? (
                <ConfirmModal
                    destructive
                    icon={Trash2}
                    title={communityText('Empty Trash?')}
                    confirmLabel={communityText('Delete forever')}
                    busy={trashBusy === 'empty'}
                    busyLabel={communityText('Deleting…')}
                    error={emptyTrashError}
                    onConfirm={emptyTrash}
                    onCancel={() => {
                        if (!trashBusy) setEmptyTrashConfirm(false);
                    }}
                >
                    {communityText('Permanently delete {value1} projects in the trash? This cannot be undone.', {value1: (trashedProjects || []).length})}
                </ConfirmModal>
            ) : null}

            <div className={styles.layout}>
                <MyStuffNav
                    active={tab}
                    onFollow={() => setActionError('')}
                    onNavigate={key => {
                        if (key !== tab) setTab(key);
                    }}
                />
                <div className={styles.content}>
                    {actionError ? (
                        <Notice variant="error" className={styles.pageNotice} onDismiss={() => setActionError('')}>{actionError}</Notice>
                    ) : null}
                    {uploading ? (
                        <Notice variant="info" className={styles.pageNotice}>
                            {uploadFileName ?
                                communityText('Uploading “{value1}”: {value2}', {
                                    value1: uploadFileName,
                                    value2: uploadStatus || communityText('Uploading…')
                                }) :
                                (uploadStatus || communityText('Uploading…'))}
                        </Notice>
                    ) : null}
                    {tab === 'overview' || tab === 'projects' ? (
                        <StorageWarning quota={quota} className={styles.pageNotice} />
                    ) : null}
                    {content}
                </div>
            </div>
            {collectionProject ? (
                <CollectionSaveModal
                    project={collectionProject}
                    onClose={() => setCollectionProject(null)}
                />
            ) : null}
            {toast ? (
                <Toast
                    key={toast.id}
                    actionLabel={toast.actionLabel}
                    onAction={toast.handleAction}
                    onDismiss={dismissToast}
                >{toast.message}</Toast>
            ) : null}
        </main>
    );
};

export {
    getMyStuffSection,
    mergeProjectsByEditedDesc,
    normalizeMyStuffParams,
    removeProjectById,
    removeProjectsByIds,
    replaceProjectById,
    runWithConcurrency,
    shouldRefreshProjectsAfterUploadError,
    trashPurgeConfirmation,
    uploadErrorTarget,
    uploadProgressLabel,
    uploadStageLabel
};
export default MyStuff;
