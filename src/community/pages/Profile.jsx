import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
/* eslint-disable max-len */
import React, {useEffect, useState, useCallback, useMemo, useRef} from 'react';
import {useLocation, useNavigate, useParams, Link} from 'react-router-dom';
import {
    UserPlus, UserCheck, MoreHorizontal, ExternalLink, Activity, MessagesSquare, MessageSquare, MessageSquareOff, Pencil, Flag, Coins, Star, Ban,
    VolumeX, FolderKanban, Palette, Gamepad2, Library, UserX, EyeOff, ShieldCheck, Shirt
} from 'lucide-react';
import api, {projectUrl} from '../api';
import rotur from '../rotur';
import {payLink} from '../../lib/rotur/payment-window.js';
import {useUser} from '../UserContext.jsx';
import ProjectCard from '../components/ProjectCard.jsx';
import CommentThread from '../components/CommentThread.jsx';
import ReportModal from '../components/ReportModal.jsx';
import ProfileCard from '../components/ProfileCard.jsx';
import ProfileWallpaper from '../components/ProfileWallpaper.jsx';
import ProfileWearing from '../components/ProfileWearing.jsx';
import {PROFILE_EDITOR} from '../../modules/rotur-profile';
import {fetchWorn} from '../../modules/rotur-shop';
import {Dropdown, DropdownItem} from '../components/ui/Dropdown.jsx';
import IconButton from '../components/ui/IconButton.jsx';
import RichText from '../components/RichText.jsx';
import Button from '../components/ui/Button.jsx';
import CardGrid from '../components/ui/CardGrid.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Notice from '../components/ui/Notice.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import UnderlineTabs from '../components/UnderlineTabs.jsx';
import {tabPanelProps} from '../components/SectionTabs.jsx';
import ActivityCard from '../components/ActivityCard.jsx';
import FeaturedProject from '../components/FeaturedProject.jsx';
import FriendButton from '../components/FriendButton.jsx';
import ProfilePosts from '../components/ProfilePosts.jsx';
import ThemeCard from '../components/ThemeCard.jsx';
import UserLink from '../components/UserLink.jsx';
import useLatest from '../use-latest.js';
import setPageMeta from '../page-meta.js';
import scrollToAnchorWithRetry from '../scroll-to-anchor.js';
import {formatPlaytime, safeDate, timeAgo, timeAgoText} from '../format';
import {formatCommunityMessage} from '../locale.js';
import styles from './Profile.module.css';

const PROFILE_TABS = ['projects', 'comments', 'posts', 'themes', 'activity'];
export const profileTabFromHash = hash => {
    const requested = String(hash || '').replace(/^#/, '').toLowerCase();
    if (requested.startsWith('comment-id-') || requested.startsWith('comment-group-')) return 'comments';
    return PROFILE_TABS.includes(requested) ? requested : 'projects';
};
export const mergeProjects = (current, incoming) => {
    const byId = new Map((current || []).map(project => [project.id, project]));
    for (const project of incoming || []) byId.set(project.id, project);
    return Array.from(byId.values());
};
export const profileLoadMessage = error => (
    error && error.status === 404 ? 'This user does not exist on Rotur.' : 'Could not load this profile.'
);

const normalizeThemeColor = value => {
    const color = typeof value === 'string' ? value.trim() : '';
    if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(color)) {
        return `#${color.slice(1).split('').map(part => part + part).join('')}`.toLowerCase();
    }
    return null;
};

const accentContrast = color => {
    const channels = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16) / 255);
    const luminance = channels.reduce((total, channel, index) => (
        total + ((channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)) *
            [0.2126, 0.7152, 0.0722][index])
    ), 0);
    return luminance > 0.48 ? '#090a0b' : '#ffffff';
};

export const profileThemeStyle = theme => {
    if (!theme || typeof theme !== 'object') return {};
    const accent = normalizeThemeColor(theme.accent);
    const background = normalizeThemeColor(theme.background);
    const primary = normalizeThemeColor(theme.primary);
    const secondary = normalizeThemeColor(theme.secondary);
    const tertiary = normalizeThemeColor(theme.tertiary);
    const text = normalizeThemeColor(theme.text);
    return {
        ...(accent ? {
            '--accent': accent,
            '--accent-strong': accent,
            '--accent-border': accent,
            '--accent-soft': `color-mix(in srgb, ${accent} 18%, transparent)`,
            '--accent-softer': `color-mix(in srgb, ${accent} 10%, transparent)`,
            '--accent-contrast': accentContrast(accent)
        } : {}),
        ...(background ? {'--profile-card-background': background} : {}),
        ...(primary ? {'--bg-card': primary, '--mw-panel': primary} : {}),
        ...(secondary ? {'--bg-raised': secondary} : {}),
        ...(tertiary ? {
            '--border': tertiary,
            '--border-soft': `color-mix(in srgb, ${tertiary} 68%, transparent)`,
            '--mw-border': tertiary
        } : {}),
        ...(text ? {
            '--mw-text': text,
            '--text-dim': `color-mix(in srgb, ${text} 72%, transparent)`,
            '--text-faint': `color-mix(in srgb, ${text} 52%, transparent)`,
            '--mw-text-muted': `color-mix(in srgb, ${text} 66%, transparent)`
        } : {})
    };
};

const httpsMedia = value => (typeof value === 'string' && /^https:\/\//i.test(value) ? value : '');

const joinYear = ms => {
    const date = safeDate(ms);
    return date ? date.getFullYear() : null;
};

const lastPlayedLabel = value => {
    const timestamp = Number(value);
    if (!(timestamp > 0)) return '';
    return formatCommunityMessage('Last played {value1}', {value1: timeAgoText(timestamp)});
};

const scrollToCommentAnchor = id => scrollToAnchorWithRetry(id);

const Profile = () => {
    const {text: communityText, rich: communityRich} = useCommunityText();
    const {name} = useParams();
    const location = useLocation();
    const navigate = useNavigate();
    const {user, loading: userLoading, login} = useUser();
    const viewerName = (user && user.username) || '';
    const loadContext = `${name}\u0000${viewerName}`;
    const [profile, setProfile] = useState(null);
    const [profileLoadContext, setProfileLoadContext] = useState('');
    const [mwUser, setMwUser] = useState(null);
    const [mwUserLoadContext, setMwUserLoadContext] = useState('');
    const [error, setError] = useState(null);
    const [errorLoadContext, setErrorLoadContext] = useState('');
    const [actionError, setActionError] = useState(null);
    const [followBusy, setFollowBusy] = useState(false);
    const [commentsBusy, setCommentsBusy] = useState(false);
    const [reporting, setReporting] = useState(false);
    const [adminProjects, setAdminProjects] = useState([]);
    const [adminUser, setAdminUser] = useState(null);
    const [adminLevel, setAdminLevel] = useState('good');
    const [adminReason, setAdminReason] = useState('');
    const [adminMessage, setAdminMessage] = useState('');
    const [adminBusy, setAdminBusy] = useState('');
    const [adminNote, setAdminNote] = useState(null);
    const [reviews, setReviews] = useState(null);
    const [safetyBusy, setSafetyBusy] = useState(false);
    const [blockConfirmOpen, setBlockConfirmOpen] = useState(false);
    const requestedTab = profileTabFromHash(location.hash);
    const [profileBadges, setProfileBadges] = useState([]);
    const [profilePosts, setProfilePosts] = useState([]);
    const [worn, setWorn] = useState([]);
    const [aside, setAside] = useState(null);
    const [asideHeight, setAsideHeight] = useState(0);
    const [profileThemes, setProfileThemes] = useState(null);
    const [profileThemesError, setProfileThemesError] = useState(false);
    const [projectsBusy, setProjectsBusy] = useState(false);
    const [projectsError, setProjectsError] = useState('');
    const actionContext = `${name}\u0000${viewerName}`;
    const actionContextRef = useRef(actionContext);
    actionContextRef.current = actionContext;
    const actionLocks = useRef(new Set());

    const beginLoad = useLatest();

    const loadThemes = useCallback(() => {
        const context = loadContext;
        setProfileThemes(null);
        setProfileThemesError(false);
        api.themes({owner: name})
            .then(data => {
                if (actionContextRef.current !== context) return;
                setProfileThemes(data && Array.isArray(data.themes) ? data.themes : []);
            })
            .catch(() => {
                if (actionContextRef.current !== context) return;
                setProfileThemes([]);
                setProfileThemesError(true);
            });
    }, [loadContext, name]);

    const load = useCallback(() => {
        const fresh = beginLoad();
        setError(null);
        setErrorLoadContext('');
        setProjectsError('');
        setMwUserLoadContext('');
        rotur.profile(name, {includePosts: true})
            .then(fresh(data => {
                if (!data || typeof data !== 'object') throw new Error('Profile response was incomplete.');
                setProfile(data);
                setProfileBadges(Array.isArray(data.badges) ? data.badges : []);
                setProfilePosts(Array.isArray(data.posts) ? data.posts : []);
                setProfileLoadContext(loadContext);
            }))
            .catch(fresh(requestError => {
                setErrorLoadContext(loadContext);
                setError(profileLoadMessage(requestError));
            }));
        api.getUser(name)
            .then(fresh(data => {
                setMwUser(data ? {
                    ...data,
                    projects: Array.isArray(data.projects) ? data.projects : []
                } : null);
                setMwUserLoadContext(loadContext);
            }))
            .catch(fresh(() => {
                setMwUser(null);
                setMwUserLoadContext(loadContext);
            }));
        api.userReviews(name)
            .then(fresh(data => setReviews(data && Array.isArray(data.reviews) ? data.reviews : [])))
            .catch(fresh(() => setReviews([])));
        loadThemes();
    }, [loadContext, name, beginLoad, loadThemes]);

    useEffect(() => {
        setProfile(null);
        setMwUser(null);
        setReviews(null);
        setError(null);
        setActionError(null);
        setFollowBusy(false);
        setCommentsBusy(false);
        setSafetyBusy(false);
        setBlockConfirmOpen(false);
        setReporting(false);
        setProfileBadges([]);
        setProfilePosts([]);
        setProfileThemes(null);
        setProfileThemesError(false);
        setProjectsBusy(false);
        setProjectsError('');
        load();
    }, [name, viewerName, load]);

    const showWorn = Boolean(profile && profileLoadContext === loadContext && !profile.restricted);
    useEffect(() => {
        setWorn([]);
        if (!showWorn) return () => {};
        let stale = false;
        fetchWorn(name)
            .then(items => !stale && setWorn(items))
            .catch(() => null);
        return () => {
            stale = true;
        };
    }, [name, showWorn]);

    useEffect(() => {
        if (!aside || typeof ResizeObserver === 'undefined') return () => {};
        const observer = new ResizeObserver(() => setAsideHeight(aside.offsetHeight));
        observer.observe(aside);
        return () => observer.disconnect();
    }, [aside]);

    useEffect(() => {
        setAdminProjects([]);
        setAdminUser(null);
        setAdminLevel('good');
        setAdminReason('');
        setAdminMessage('');
        setAdminNote(null);
        if (!user || !user.isAdmin) return () => {};
        let active = true;
        api.admin.getUser(name)
            .then(data => {
                if (!active) return;
                setAdminUser(data);
                setAdminLevel((data.standing && data.standing.level) || 'good');
                setAdminProjects(data.projects || []);
            })
            .catch(() => {
                if (!active) return;
                setAdminUser(null);
                setAdminProjects([]);
            });
        return () => {
            active = false;
        };
    }, [name, user]);

    const refreshAdminUser = useCallback(async context => {
        const data = await api.admin.getUser(name);
        if (actionContextRef.current !== context) return;
        setAdminUser(data);
        setMwUser(current => (current ? {...current, banned: data.banned, commentsOff: data.commentsOff} : current));
        setAdminLevel((data.standing && data.standing.level) || 'good');
        setAdminProjects(data.projects || []);
    }, [name]);

    const runAdminAction = useCallback(async (key, action, success) => {
        if (adminBusy) return;
        const context = actionContextRef.current;
        setAdminBusy(key);
        setAdminNote(null);
        try {
            await action();
            await refreshAdminUser(context);
            if (actionContextRef.current === context) setAdminNote({text: success, error: false});
        } catch (requestError) {
            if (actionContextRef.current === context) {
                setAdminNote({text: requestError.message || communityText('Moderation action failed.'), error: true});
            }
        } finally {
            if (actionContextRef.current === context) setAdminBusy('');
        }
    }, [adminBusy, communityText, refreshAdminUser]);

    useEffect(() => {
        if (mwUserLoadContext !== loadContext) return;
        if (mwUser && mwUser.banned) {
            setPageMeta({title: name, description: communityText('Banned from MistWarp by site admins.')});
            return;
        }
        if (!profile || profileLoadContext !== loadContext) return;
        setPageMeta({
            title: profile.username || name,
            description: profile.bio,
            image: rotur.avatar(name, 256),
            card: 'summary'
        });
    }, [communityText, profile, name, mwUser, mwUserLoadContext, loadContext, profileLoadContext]);

    // Scroll to a comment anchor after the comments section renders
    useEffect(() => {
        if (profileLoadContext !== loadContext) return;
        const hash = location.hash;
        if (!hash.startsWith('#comment-')) return;
        return scrollToCommentAnchor(hash.replace('#', ''));
    }, [loadContext, profileLoadContext, location.hash, mwUserLoadContext]);

    const toggleFollow = async () => {
        const context = actionContextRef.current;
        const actionKey = `${context}\u0000follow`;
        if (!user || !user.username || !profile || actionLocks.current.has(actionKey)) return;
        actionLocks.current.add(actionKey);
        setFollowBusy(true);
        setActionError(null);
        const wasFollowed = Boolean(profile.followed);
        // Show the new state straight away and put the old one back if Rotur refuses.
        const showFollow = followed => {
            setProfile(p => (Boolean(p.followed) === followed ? p : {
                ...p,
                followed,
                ...(typeof p.followers === 'number' && {
                    followers: Math.max(0, p.followers + (followed ? 1 : -1))
                })
            }));
        };
        showFollow(!wasFollowed);
        try {
            if (wasFollowed) {
                await rotur.unfollow(name);
            } else {
                await rotur.follow(name);
                api.checkFollowerMilestones(name).catch(() => {});
            }
        } catch (e) {
            if (actionContextRef.current === context) {
                showFollow(wasFollowed);
                setActionError(e.message || communityText('Could not update follow.'));
            }
        } finally {
            actionLocks.current.delete(actionKey);
            if (actionContextRef.current === context) setFollowBusy(false);
        }
    };

    const loadMoreProjects = async () => {
        if (!mwUser || projectsBusy) return;
        const context = actionContextRef.current;
        const offset = Number.isFinite(mwUser.projectOffset) ? mwUser.projectOffset : mwUser.projects.length;
        setProjectsBusy(true);
        setProjectsError('');
        try {
            const data = await api.userProjects(name, {offset, limit: 24});
            if (actionContextRef.current !== context) return;
            setMwUser(current => (current ? {
                ...current,
                projects: mergeProjects(current.projects, data.projects),
                projectTotal: Number.isFinite(data.total) ? data.total : current.projectTotal,
                projectOffset: Number.isFinite(data.nextOffset) ? data.nextOffset : offset + 24
            } : current));
        } catch (e) {
            if (actionContextRef.current === context) setProjectsError('Could not load more projects.');
        } finally {
            if (actionContextRef.current === context) setProjectsBusy(false);
        }
    };

    const isSelf = Boolean(user && user.username && user.username.toLowerCase() === name.toLowerCase());
    const commentsOff = Boolean(mwUser && mwUser.commentsOff);

    const toggleComments = async () => {
        const context = actionContextRef.current;
        const actionKey = `${context}\u0000comments`;
        if (actionLocks.current.has(actionKey)) return;
        actionLocks.current.add(actionKey);
        setCommentsBusy(true);
        setActionError(null);
        try {
            await api.updateProfile({commentsOff: !commentsOff});
            if (actionContextRef.current === context) {
                setMwUser(current => (current ? {...current, commentsOff: !commentsOff} : current));
            }
        } catch (e) {
            if (actionContextRef.current === context) {
                setActionError(e.message || 'Could not update comments.');
            }
        } finally {
            actionLocks.current.delete(actionKey);
            if (actionContextRef.current === context) setCommentsBusy(false);
        }
    };

    const toggleSafety = async (kind, confirmed = false) => {
        const context = actionContextRef.current;
        if (!mwUser) return;
        const active = kind === 'block' ? mwUser.viewerBlocked : mwUser.viewerMuted;
        if (kind === 'block' && !active && !confirmed) {
            setActionError(null);
            setBlockConfirmOpen(true);
            return;
        }
        const actionKey = `${context}\u0000safety`;
        if (actionLocks.current.has(actionKey)) return;
        actionLocks.current.add(actionKey);
        setSafetyBusy(true);
        setActionError(null);
        try {
            if (kind === 'block') {
                if (active) await api.unblockUser(name);
                else await api.blockUser(name);
                if (actionContextRef.current !== context) return;
                setMwUser(current => ({...current, viewerBlocked: !active}));
                setBlockConfirmOpen(false);
            } else {
                if (active) await api.unmuteUser(name);
                else await api.muteUser(name);
                if (actionContextRef.current !== context) return;
                setMwUser(current => ({...current, viewerMuted: !active}));
            }
        } catch (e) {
            if (actionContextRef.current === context) {
                setActionError(e.message || 'Could not update your safety settings.');
            }
        } finally {
            actionLocks.current.delete(actionKey);
            if (actionContextRef.current === context) setSafetyBusy(false);
        }
    };

    const commentSource = useMemo(() => ({
        list: options => api.getProfileComments(name, options),
        add: (content, parent) => api.addProfileComment(name, content, parent),
        remove: commentId => api.deleteProfileComment(name, commentId),
        edit: (commentId, content) => api.editProfileComment(name, commentId, content),
        react: (commentId, type) => api.reactProfileComment(name, commentId, type),
        pin: (commentId, pinned) => api.pinProfileComment(name, commentId, pinned)
    }), [name]);

    if (mwUserLoadContext !== loadContext) {
        return <main className={styles.page}><p className={styles.status}>{communityText('Loading…')}</p></main>;
    }
    if (mwUser && mwUser.banned) {
        return (
            <main className={styles.page}>
                <div className={styles.status}>
                    <Ban size={32} aria-hidden="true" />
                    <p>{communityText('Banned from MistWarp by site admins.')}</p>
                </div>
            </main>
        );
    }
    if (error && errorLoadContext === loadContext && profileLoadContext !== loadContext) {
        return (
            <main className={styles.page}>
                {error === 'Could not load this profile.' ? (
                    <StatusMessage error onRetry={load}>{communityText('Could not load this profile.')}</StatusMessage>
                ) : (
                    <EmptyState
                        icon={UserX}
                        title={communityText('User not found')}
                        action={<Button as={Link} to="/explore">{communityText('Browse projects')}</Button>}
                    >{communityText('This user does not exist on Rotur.')}</EmptyState>
                )}
            </main>
        );
    }
    if (!profile || profileLoadContext !== loadContext) {
        return <main className={styles.page}><StatusMessage /></main>;
    }

    const projects = (mwUser && mwUser.projects) || [];
    const projectTotal = mwUser && Number.isFinite(mwUser.projectTotal) ? mwUser.projectTotal : projects.length;
    const projectOffset = mwUser && Number.isFinite(mwUser.projectOffset) ? mwUser.projectOffset : projects.length;
    const featuredProject = mwUser ? projects.find(project => project.id === mwUser.featuredProject) : null;
    const otherProjects = featuredProject ? projects.filter(project => project.id !== featuredProject.id) : projects;
    const unsharedProjects = adminProjects.filter(project => !project.shared);
    const onMistWarp = !mwUser || mwUser.exists !== false;
    const year = joinYear(profile.created);
    const presence = profile.status || null;
    const activities = presence && Array.isArray(presence.activities) ? presence.activities : [];
    const showRecentActivity = Boolean(mwUser && onMistWarp);
    const recentActivity = mwUser && Array.isArray(mwUser.recentActivity) ?
        mwUser.recentActivity.filter(item => typeof item.libraryPublic === 'boolean') : [];
    const profileTheme = profileThemeStyle(profile.theme);
    const missingTab = !onMistWarp && (requestedTab === 'comments' || (requestedTab === 'activity' && !activities.length));
    const activeTab = missingTab ? 'projects' : requestedTab;
    const selectTab = tab => {
        if (activeTab === tab) return;
        navigate({pathname: location.pathname, search: location.search, hash: `#${tab}`});
    };

    const wallpaper = profile.restricted ? '' : httpsMedia(profile.profile_wallpaper);
    const wallpaperPoster = profile.restricted ? '' : httpsMedia(profile.profile_wallpaper_poster);
    const papered = Boolean(wallpaper || wallpaperPoster);
    const wornBackground = worn.find(item => item.type === 'background');
    const displayName = profile.display_name || profile.username || name;

    return (
        <main className={papered ? `${styles.outer} ${styles.papered}` : styles.outer}>
            {papered ? <ProfileWallpaper src={wallpaper} poster={wallpaperPoster} /> : null}
            <div className={styles.page}>
                {blockConfirmOpen ? (
                    <ConfirmModal
                        icon={Ban}
                        destructive
                        title={communityText('Block {value1}?', {value1: profile.username || name})}
                        confirmLabel={communityText('Block user')}
                        busy={safetyBusy}
                        busyLabel={communityText('Blocking…')}
                        error={actionError}
                        onConfirm={() => toggleSafety('block', true)}
                        onCancel={() => setBlockConfirmOpen(false)}
                    >{communityText('You will stop receiving MistWarp comments and notifications from each other.')}</ConfirmModal>
                ) : null}
                {reporting ? (
                    <ReportModal
                        type="user"
                        target={name}
                        onClose={() => setReporting(false)}
                    />
                ) : null}
                <div className={styles.columns}>
                    <aside ref={setAside} className={styles.aside} style={{'--aside-height': `${asideHeight}px`}}>
                        <ProfileCard
                            key={loadContext}
                            poster={wornBackground ? wornBackground.posterUrl : ''}
                            name={name}
                            profile={profile}
                            theme={profileTheme}
                            isSelf={isSelf}
                            year={year}
                            badges={profileBadges}
                            onBadgesChange={setProfileBadges}
                        >
                            {user && !isSelf ? (
                                <>
                                    <Button
                                        variant={profile.followed ? 'secondary' : 'primary'}
                                        busy={followBusy}
                                        busyLabel={profile.followed ? communityText('Following…') : communityText('Unfollowing…')}
                                        onClick={toggleFollow}
                                    >
                                        {profile.followed ? <UserCheck size={16} /> : <UserPlus size={16} />}
                                        {profile.followed ? communityText('Following') : communityText('Follow')}
                                    </Button>
                                    <FriendButton
                                        username={profile.username || name}
                                        onError={setActionError}
                                    />
                                    <Button
                                        as="a"
                                        variant="secondary"
                                        aria-label={communityText('Donate')}
                                        href={payLink(profile.username || name, {note: 'Sent from MistWarp'})}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={communityText('Send {value1} credits on Rotur', {value1: profile.username || name})}
                                    >
                                        <Coins size={15} /><span>{communityText('Donate')}</span>
                                    </Button>
                                    <Dropdown
                                        portal
                                        renderTrigger={({open, toggle}) => (
                                            <IconButton
                                                label={communityText('More profile actions')}
                                                aria-haspopup="menu"
                                                aria-expanded={open}
                                                onClick={toggle}
                                            >
                                                <MoreHorizontal size={18} />
                                            </IconButton>
                                        )}
                                    >
                                        {({close}) => (
                                            <>
                                                {mwUser && onMistWarp ? (
                                                    <>
                                                        <DropdownItem
                                                            disabled={safetyBusy} onClick={() => {
                                                                close();
                                                                toggleSafety('mute');
                                                            }}
                                                        >
                                                            <VolumeX size={16} />
                                                            {mwUser.viewerMuted ? communityText('Unmute') : communityText('Mute')}
                                                        </DropdownItem>
                                                        <DropdownItem
                                                            disabled={safetyBusy} onClick={() => {
                                                                close();
                                                                toggleSafety('block');
                                                            }}
                                                        >
                                                            <Ban size={16} />
                                                            {mwUser.viewerBlocked ? communityText('Unblock') : communityText('Block')}
                                                        </DropdownItem>
                                                    </>
                                                ) : null}
                                                <DropdownItem
                                                    danger onClick={() => {
                                                        close();
                                                        setReporting(true);
                                                    }}
                                                >
                                                    <Flag size={16} />{communityText('Report')}
                                                </DropdownItem>
                                            </>
                                        )}
                                    </Dropdown>
                                </>
                            ) : !user && !userLoading ? (
                                <Button variant="primary" onClick={login}>
                                    <UserPlus size={16} />{communityText('Sign in to follow')}
                                </Button>
                            ) : null}
                            {isSelf ? (
                                <>
                                    <Button as="a" variant="primary" href={PROFILE_EDITOR} target="_blank" rel="noreferrer">
                                        <Pencil size={15} />{communityText('Edit MistWarp profile')}
                                    </Button>
                                    <Button as={Link} to="/shop">
                                        <Shirt size={15} />{communityText('Customise')}
                                    </Button>
                                    <Button as="a" href="https://rotur.dev/account/profile" target="_blank" rel="noreferrer">
                                        <ExternalLink size={15} />{communityText('Default profile')}
                                    </Button>
                                </>
                            ) : null}
                        </ProfileCard>
                        <ProfileWearing className={styles.wearing} displayName={displayName} items={worn} />
                    </aside>
                    <div className={styles.content}>

                        {actionError ? (
                            <Notice variant="error" className={styles.pageNotice} onDismiss={() => setActionError(null)}>{actionError}</Notice>
                        ) : null}

                        {!onMistWarp ? (
                            <Notice variant="info" className={styles.pageNotice}>
                                {communityText("Not on MistWarp yet. This is {value1}'s Rotur profile.", {value1: profile.username || name})}
                            </Notice>
                        ) : null}

                        <UnderlineTabs
                            className={styles.tabs}
                            ariaLabel="Profile content"
                            idPrefix="profile"
                            value={activeTab}
                            onChange={selectTab}
                            items={[
                                {key: 'projects', label: <><FolderKanban size={16} />{communityText('Projects')}<b>{projectTotal}</b></>},
                                ...(onMistWarp ? [{key: 'comments', label: <><MessagesSquare size={16} />{communityText('Comments')}</>}] : []),
                                {key: 'posts', label: <><MessageSquare size={16} />{communityText('Posts')}<b>{profilePosts.length}</b></>},
                                {key: 'themes', label: <><Palette size={16} />{communityText('Themes')}<b>{profileThemes?.length || 0}</b></>},
                                ...(onMistWarp || activities.length ? [{key: 'activity', label: <><Gamepad2 size={16} />{communityText('Activity')}</>}] : [])
                            ]}
                        />

                        <div {...tabPanelProps('profile', activeTab)}>
                            {activeTab === 'projects' ? (
                                <>
                                    {projects.length ? (
                                        <div className={styles.grid}>
                                            {featuredProject ? (
                                                <section className={styles.featured} aria-label={communityText('Featured project')}>
                                                    <FeaturedProject project={featuredProject} />
                                                </section>
                                            ) : null}
                                            {otherProjects.map(project => <ProjectCard key={project.id} project={project} />)}
                                        </div>
                                    ) : !mwUser ? (
                                        <StatusMessage error onRetry={load}>{communityText('Could not load projects.')}</StatusMessage>
                                    ) : (
                                        <EmptyState icon={FolderKanban} title={communityText('No shared projects yet')} />
                                    )}
                                    {projectOffset < projectTotal && !projectsError ? (
                                        <div className={styles.loadMore}>
                                            <Button
                                                variant="secondary"
                                                busy={projectsBusy}
                                                busyLabel={communityText('Loading…')}
                                                onClick={loadMoreProjects}
                                            >{communityText('Load more projects')}</Button>
                                        </div>
                                    ) : null}
                                    {projectsError ? (
                                        <StatusMessage error compact onRetry={loadMoreProjects}>{communityText('Could not load more projects.')}</StatusMessage>
                                    ) : null}
                                    {user && user.isAdmin && unsharedProjects.length ? (
                                        <section className={styles.section}>
                                            <SectionHeading
                                                icon={EyeOff}
                                                title={communityText('Unshared projects')}
                                                lead={communityText('Only admins can see these projects.')}
                                            />
                                            <div className={styles.grid}>
                                                {unsharedProjects.map(project => (
                                                    <ProjectCard
                                                        key={project.id}
                                                        project={project}
                                                    />
                                                ))}
                                            </div>
                                        </section>
                                    ) : null}
                                </>
                            ) : null}

                            {activeTab === 'comments' ? (
                                <section className={styles.feed} id="comments">
                                    <SectionHeading
                                        icon={MessageSquare}
                                        title={communityText('Comments')}
                                        actions={isSelf ? (
                                            <Button
                                                variant="secondary"
                                                onClick={toggleComments}
                                                busy={commentsBusy}
                                                busyLabel={commentsOff ? communityText('Turning on…') : communityText('Turning off…')}
                                            >
                                                {commentsOff ? <MessageSquare size={14} /> : <MessageSquareOff size={14} />}
                                                {commentsOff ? communityText('Turn on comments') : communityText('Turn off comments')}
                                            </Button>
                                        ) : null}
                                    />
                                    <CommentThread
                                        source={commentSource}
                                        canModerate={isSelf}
                                        canPin={isSelf}
                                        disabled={commentsOff}
                                        reportContext={`profile ${name}`}
                                        draftKey={`profile:${String(name).toLowerCase()}`}
                                    />
                                </section>
                            ) : null}

                            {activeTab === 'posts' ? (
                                <section className={styles.feed}>
                                    <ProfilePosts
                                        posts={profilePosts}
                                        username={profile.username || name}
                                        viewer={user}
                                        editable={isSelf}
                                        onChange={setProfilePosts}
                                    />
                                </section>
                            ) : null}

                            {activeTab === 'themes' ? (
                                <section className={styles.section}>
                                    <SectionHeading icon={Palette} title={communityText('Published themes')} />
                                    {profileThemes === null ? (
                                        <StatusMessage compact>{communityText('Loading themes…')}</StatusMessage>
                                    ) : profileThemesError ? (
                                        <StatusMessage error onRetry={loadThemes}>{communityText('Could not load published themes.')}</StatusMessage>
                                    ) : profileThemes.length ? (
                                        <CardGrid>
                                            {profileThemes.map(item => <ThemeCard key={item.id} theme={item} />)}
                                        </CardGrid>
                                    ) : (
                                        <EmptyState icon={Palette} title={communityText('No published themes yet')}>
                                            {communityText('Themes this user publishes will appear here.')}
                                        </EmptyState>
                                    )}
                                </section>
                            ) : null}

                            {activeTab === 'activity' ? (
                                <>
                                    {activities.length ? (
                                        <section className={styles.section}>
                                            <SectionHeading icon={Activity} title={communityText('Active now')} />
                                            <div className={styles.activityList}>
                                                {activities.slice(0, 3).map((activity, index) => (
                                                    <ActivityCard key={activity.id || index} activity={activity} />
                                                ))}
                                            </div>
                                        </section>
                                    ) : null}
                                    {showRecentActivity ? (
                                        <section className={styles.section}>
                                            <SectionHeading
                                                icon={Library}
                                                title={communityText('Recent activity')}
                                                link={`/users/${name}/library`}
                                                linkLabel={communityText('View library')}
                                                actions={isSelf && mwUser.recentActivityVisible === false ? <span className={styles.privateActivity}>{communityText('Only visible to you')}</span> : null}
                                            />
                                            {recentActivity.length ? (
                                                <div className={styles.recentActivity}>
                                                    {recentActivity.map(item => {
                                                        const projectId = item.projectId || item.id || item._id;
                                                        return (
                                                            <article className={styles.recentActivityItem} key={projectId}>
                                                                <Link className={styles.recentActivityLink} to={projectUrl(projectId)} aria-label={communityText('Open {value1}', {value1: item.title})} />
                                                                <div className={styles.recentActivityThumb}>
                                                                    <img src={item.thumbUrl} alt="" loading="lazy" />
                                                                </div>
                                                                <div className={styles.recentActivityBody}>
                                                                    <div
                                                                        className={styles.recentActivityTitle}
                                                                        title={item.title}
                                                                    >{item.title}</div>
                                                                    <div className={styles.recentActivityOwner}><span>{communityRich('by {user}', {
                                                                        user: <UserLink username={item.owner}>{item.owner}</UserLink>
                                                                    })}</span></div>
                                                                    <div className={styles.recentActivityStats}>
                                                                        {item.duration > 0 ?
                                                                            <span>{formatPlaytime(item.duration, false)}</span> : null}
                                                                        {Number(item.lastPlayed) > 0 ?
                                                                            <span>{lastPlayedLabel(item.lastPlayed)}</span> : null}
                                                                    </div>
                                                                </div>
                                                            </article>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <EmptyState
                                                    icon={Library}
                                                    title={mwUser.recentActivityVisible === false && !isSelf ?
                                                        communityText('Activity is private') :
                                                        communityText('No recent activity')}
                                                >
                                                    {mwUser.recentActivityVisible === false && !isSelf ?
                                                        communityText('This user has chosen not to share what they play.') :
                                                        communityText('Projects added to the library will appear here after they are played.')}
                                                </EmptyState>
                                            )}
                                        </section>
                                    ) : null}
                                    {onMistWarp ? (
                                        <section className={styles.section}>
                                            <SectionHeading icon={Star} title={communityText('Recent reviews')} />
                                            {reviews === null ? <StatusMessage compact>{communityText('Loading reviews…')}</StatusMessage> : null}
                                            {reviews && !reviews.length ? (
                                                <EmptyState icon={Star} title={communityText('No reviews yet')}>
                                                    {communityText('Reviews this user writes on projects will appear here.')}
                                                </EmptyState>
                                            ) : null}
                                            {reviews && reviews.length ? (
                                                <div className={styles.reviewGrid}>
                                                    {reviews.slice(0, 6).map(review => (
                                                        <Link
                                                            key={review._id}
                                                            to={projectUrl(review.projectId)}
                                                            className={styles.reviewCard}
                                                        >
                                                            <div className={styles.reviewHead}>
                                                                <strong>{review.projectTitle}</strong>
                                                                <span>{timeAgo(review.edited || review.created)}</span>
                                                            </div>
                                                            <div
                                                                className={styles.reviewStars}
                                                                aria-label={communityText('{value1} out of 5 stars', {value1: review.rating})}
                                                            >
                                                                {[1, 2, 3, 4, 5].map(value => (
                                                                    <Star
                                                                        key={value}
                                                                        size={14}
                                                                        fill={value <= review.rating ? 'currentColor' : 'none'}
                                                                    />
                                                                ))}
                                                            </div>
                                                            {review.message ? (
                                                                <p><RichText text={review.message} /></p>
                                                            ) : (
                                                                <p className={styles.reviewNoText}>{communityText('No written review.')}</p>
                                                            )}
                                                        </Link>
                                                    ))}
                                                </div>
                                            ) : null}
                                        </section>
                                    ) : null}
                                </>
                            ) : null}
                        </div>
                        {user && user.isAdmin && adminUser ? (
                            <section className={styles.adminPanel} aria-labelledby="profile-admin-heading">
                                <SectionHeading
                                    id="profile-admin-heading"
                                    icon={ShieldCheck}
                                    title={communityText('Moderate @{value1}', {value1: adminUser.username})}
                                    lead={communityText('Only admins can see these tools.')}
                                    actions={(
                                        <strong className={styles.adminStanding}>
                                            {adminUser.banned ? communityText('Banned') : (adminUser.standing?.level || communityText('Good standing'))}
                                        </strong>
                                    )}
                                />
                                <div className={styles.adminFields}>
                                    <label>
                                        <span>{communityText('Account standing')}</span>
                                        <select value={adminLevel} onChange={event => setAdminLevel(event.target.value)}>
                                            {['good', 'warning', 'suspended', 'banned'].map(level => (
                                                <option key={level} value={level}>{level}</option>
                                            ))}
                                        </select>
                                    </label>
                                    <label className={styles.adminReason}>
                                        <span>{communityText('Reason shown to the user')}</span>
                                        <input value={adminReason} onChange={event => setAdminReason(event.target.value)} />
                                    </label>
                                    <Button
                                        variant="secondary"
                                        busy={adminBusy === 'standing'}
                                        onClick={() => runAdminAction(
                                            'standing',
                                            () => api.admin.setStanding(adminUser.username, adminLevel, adminReason.trim()),
                                            communityText('Standing updated.')
                                        )}
                                    >{communityText('Apply')}</Button>
                                </div>
                                <div className={styles.adminFields}>
                                    <label className={styles.adminReason}>
                                        <span>{communityText('Private moderation message')}</span>
                                        <input value={adminMessage} onChange={event => setAdminMessage(event.target.value)} />
                                    </label>
                                    <Button
                                        variant="secondary"
                                        disabled={!adminMessage.trim()}
                                        busy={adminBusy === 'message'}
                                        onClick={() => runAdminAction(
                                            'message',
                                            () => api.admin.messageUser(adminUser.username, adminMessage.trim()).then(() => setAdminMessage('')),
                                            communityText('Message sent.')
                                        )}
                                    >{communityText('Send message')}</Button>
                                </div>
                                <div className={styles.adminActions}>
                                    <Button
                                        variant="secondary"
                                        busy={adminBusy === 'comments'}
                                        onClick={() => runAdminAction(
                                            'comments',
                                            () => api.admin.updateUserProfile(adminUser.username, {commentsOff: !adminUser.commentsOff}),
                                            adminUser.commentsOff ? communityText('Profile comments enabled.') : communityText('Profile comments disabled.')
                                        )}
                                    >{adminUser.commentsOff ? communityText('Enable comments') : communityText('Disable comments')}</Button>
                                    <Button
                                        variant={adminUser.banned ? 'secondary' : 'danger'}
                                        busy={adminBusy === 'ban'}
                                        onClick={() => runAdminAction(
                                            'ban',
                                            () => (adminUser.banned ? api.admin.unban(adminUser.username) :
                                                api.admin.ban(adminUser.username, adminReason.trim())),
                                            adminUser.banned ? communityText('User unbanned.') : communityText('User banned.')
                                        )}
                                    >{adminUser.banned ? communityText('Unban user') : communityText('Ban user')}</Button>
                                </div>
                                {adminNote ? (
                                    <Notice
                                        variant={adminNote.error ? 'error' : 'success'}
                                        className={styles.adminNote}
                                        onDismiss={() => setAdminNote(null)}
                                    >{adminNote.text}</Notice>
                                ) : null}
                            </section>
                        ) : null}
                    </div>
                </div>
            </div>
        </main>
    );
};

export {scrollToCommentAnchor};
export default Profile;
