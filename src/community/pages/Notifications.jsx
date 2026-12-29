import classNames from 'classnames';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {
    AppWindow, AtSign, Bell, ChartColumn, ChevronDown, Coins, Eye, Flag, Gavel, GitFork, GitMerge,
    GitPullRequest, Heart, Layers3, Lightbulb, Megaphone, MessageCircle, PawPrint, Puzzle, Repeat2, RotateCcw, Settings,
    ShieldAlert, Sparkles, Star, Trash2, UserPlus, Users, GraduationCap
} from 'lucide-react';
import {projectUrl} from '../api';
import {MISTWARP_ACCOUNT} from '../mistwarp-posts.js';
import {
    USERNAME_RE, commentAnchor, describeAction, describeGroup, describeMilestones, describeNotification,
    describeStack,
    groupVerbs, joinList, richTranslator, stripSender, targetFor
} from '../notification-text.jsx';
import {
    clawPostId, excerptOf, groupActor, isSystemNotification, matchesFilter, notificationTime, sectionNotifications,
    targetKey
} from '../notification-groups.js';
import rotur from '../rotur.js';
import Avatar from '../components/Avatar.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyState, {SignInPrompt} from '../components/ui/EmptyState.jsx';
import Notice from '../components/ui/Notice.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import ListSkeleton from '../components/ListSkeleton.jsx';
import UnderlineTabs from '../components/UnderlineTabs.jsx';
import {tabPanelProps} from '../components/SectionTabs.jsx';
import RichText from '../components/RichText.jsx';
import {useUser} from '../UserContext.jsx';
import {
    fetchNotifications,
    markNotificationsRead,
    subscribeNotifications
} from '../../lib/rotur/client.js';
import {timeAgo} from '../format';
import {fetchCommentPreview} from '../comment-preview.js';
import styles from './Notifications.module.css';
import {getNotificationPreferences, categoryForNotification} from '../notification-preferences';

const TYPE_ICON = {
    project_shared: Users,
    love: Heart,
    like: Heart,
    pounce: PawPrint,
    like_milestone: Heart,
    follower_milestone: Users,
    post_milestone: Eye,
    claw_weekly_recap: ChartColumn,
    claw_teen_lock: Settings,
    comment: MessageCircle,
    profile_comment: MessageCircle,
    space_comment: MessageCircle,
    roadmap_comment: Lightbulb,
    reply: MessageCircle,
    remix: GitFork,
    repost: Repeat2,
    follow: UserPlus,
    mention: AtSign,
    cosmetic_gift: Coins,
    item_received: Coins,
    item_sold: Coins,
    item_purchased: Coins,
    purchase: Coins,
    donation: Coins,
    standing: ShieldAlert,
    moderation: ShieldAlert,
    ai_label_request: Sparkles,
    ai_label_added: Sparkles,
    project_hidden: ShieldAlert,
    project_restored: ShieldAlert,
    news: Megaphone,
    mistwarp_post: Megaphone,
    report_update: Flag,
    contribution: GitPullRequest,
    contribution_merged: GitMerge,
    space_project: Layers3,
    studio_event: Layers3,
    space_curator_invite: UserPlus,
    space_curator_accepted: Users,
    space_curator_declined: Users,
    space_curator_removed: ShieldAlert,
    challenge_judge_invite: Gavel,
    challenge_judge_accepted: Gavel,
    challenge_join: UserPlus,
    project_feedback: Lightbulb,
    project_review: Star,
    classroom_retention_warning: GraduationCap,
    classroom_turned_in: GraduationCap,
    classroom_released: GraduationCap,
    classroom_co_teacher: GraduationCap,
    classroom_transferred: GraduationCap,
    classroom_returned: GraduationCap,
    extension_review: Puzzle,
    content_removed: Trash2,
    content_restored: RotateCcw,
    notification: AppWindow
};

const BADGE_TONE = {
    love: 'badgeLove',
    like: 'badgeLove'
};

const SECTION_LABELS = {
    new: 'New',
    today: 'Today',
    yesterday: 'Yesterday',
    week: 'Last 7 days',
    earlier: 'Older'
};

const iconFor = type => TYPE_ICON[type] || AppWindow;

const FILTERS = [
    {key: 'all', label: 'All'},
    {key: 'mentions', label: 'Mentions'},
    {key: 'claw', label: 'Claw'},
    {key: 'projects', label: 'Projects'}
];

const linkify = text => <RichText text={text} />;

// Comment-bearing notifications carry no text (Rotur relays strip the
// payload), so resolve the comment through its thread: `?anchor=` returns
// just that thread. Rendered like a comment section, as a block under the
// headline — never nested inside the headline link, since rendered
// mentions/URLs are links themselves.
const PREVIEW_TYPES = new Set([
    'comment',
    'reply',
    'mention',
    'profile_comment',
    'space_comment',
    'roadmap_comment'
]);

const canPreview = n => {
    if (typeof n.preview === 'string' && n.preview.trim()) return true;
    if (n.post_id) return false;
    if (PREVIEW_TYPES.has(n.type)) return true;
    return n.type === 'like_milestone' && n.contentKind === 'comment';
};

const inlinePreview = n => {
    if (typeof n.preview === 'string' && n.preview.trim()) return n.preview;
    if (n.post_id && typeof n.content === 'string' && n.content.trim()) return n.content;
    if (typeof n.excerpt === 'string' && n.excerpt.trim()) return n.excerpt;
    return null;
};

const CommentPreview = ({n, plain}) => {
    const inline = inlinePreview(n);
    const [fetched, setFetched] = useState(null);
    useEffect(() => {
        if (inline || !canPreview(n)) return () => {};
        let cancelled = false;
        fetchCommentPreview(n).then(text => {
            if (!cancelled && text) setFetched(text);
        });
        return () => {
            cancelled = true;
        };
    }, [inline, n.id]);
    const text = inline || fetched;
    if (!text) return null;
    if (plain) return <span className={styles.detailExcerpt}>{text}</span>;
    return (
        <div className={styles.excerpt}>
            <RichText text={text} />
        </div>
    );
};

CommentPreview.propTypes = {
    n: PropTypes.object.isRequired,
    plain: PropTypes.bool
};

const mergeNotifications = (...lists) => {
    const seen = new Set();
    const merged = [];
    for (const list of lists) {
        for (const item of list || []) {
            if (!item) continue;
            const key = item.id || `${item.type}:${item.created || item.timestamp}:${item.actor || item.title || ''}`;
            if (seen.has(key)) continue;
            seen.add(key);
            merged.push(item);
        }
    }
    return merged;
};

const markItemsRead = items => (items || []).map(item => ({...item, read: true}));

const genericSender = n => {
    const sender = n.title || n.from || n.actor || '';
    const isUser = Boolean(sender) && USERNAME_RE.test(sender) &&
        sender.toLowerCase() !== 'mistwarp' &&
        sender.toLowerCase() !== String(n.source || '').toLowerCase();
    return {sender, isUser};
};

const genericTarget = n => {
    if (n.projectId && n.pull) return {to: `/project/${n.projectId}/pulls/${n.pull}${commentAnchor(n)}`};
    if (n.projectId) return {to: `${projectUrl(n.projectId)}${commentAnchor(n)}`};
    if (typeof n.source === 'string' && /^https?:\/\//.test(n.source)) return {href: n.source};
    return null;
};

const linkTo = (target, className, children) => {
    if (target && target.href) {
        return <a href={target.href} target="_blank" rel="noreferrer" className={className}>{children}</a>;
    }
    if (target) return <Link to={target.to} className={className}>{children}</Link>;
    return <span>{children}</span>;
};

const linkWrap = (target, className) => children => linkTo(target, className, children);

const postSnippets = new Map();

const loadSnippet = id => {
    if (!postSnippets.has(id)) {
        postSnippets.set(id, Promise.resolve()
            .then(() => rotur.post(id))
            .then(post => (post && typeof post.content === 'string' ? post.content.replace(/\s+/g, ' ').trim() : ''))
            .catch(() => ''));
    }
    return postSnippets.get(id);
};

const PostSnippet = ({id}) => {
    const [text, setText] = useState('');
    useEffect(() => {
        let active = true;
        loadSnippet(id).then(value => {
            if (active) setText(value);
        });
        return () => {
            active = false;
        };
    }, [id]);
    return text ? <span className={styles.detailPost}>{text}</span> : null;
};

PostSnippet.propTypes = {
    id: PropTypes.string.isRequired
};

const ActorLink = ({name}) => (
    <Link to={`/users/${name}`} className={classNames(styles.actor, styles.raised)}>{name}</Link>
);

ActorLink.propTypes = {
    name: PropTypes.string.isRequired
};

const TypeBadge = ({type}) => {
    const Icon = iconFor(type);
    return (
        <span className={classNames(styles.badge, styles[BADGE_TONE[type]])} aria-hidden="true">
            <Icon size={11} strokeWidth={2.6} fill={BADGE_TONE[type] ? 'currentColor' : 'none'} />
        </span>
    );
};

TypeBadge.propTypes = {
    type: PropTypes.string
};

const ActorAvatar = ({name, type}) => (
    <>
        <Link to={`/users/${name}`} className={styles.raised} tabIndex={-1} aria-hidden="true">
            <Avatar username={name} size={36} />
        </Link>
        {type ? <TypeBadge type={type} /> : null}
    </>
);

ActorAvatar.propTypes = {
    name: PropTypes.string.isRequired,
    type: PropTypes.string
};

const TypeIcon = ({type}) => {
    const Icon = iconFor(type);
    return <span className={styles.typeIcon}><Icon size={17} aria-hidden="true" /></span>;
};

TypeIcon.propTypes = {
    type: PropTypes.string
};

const Toggle = ({open, onToggle, stretch, label}) => (
    <button
        type="button"
        className={classNames(styles.toggle, stretch ? styles.stretch : styles.raised, {[styles.toggleOpen]: open})}
        aria-expanded={open}
        aria-label={label}
        onClick={onToggle}
    >
        <ChevronDown size={16} aria-hidden="true" />
    </button>
);

Toggle.propTypes = {
    open: PropTypes.bool,
    onToggle: PropTypes.func.isRequired,
    stretch: PropTypes.bool,
    label: PropTypes.string.isRequired
};

const Row = ({visual, sentence, excerpt, time, toggle, details, cover, sentenceId}) => (
    <li className={styles.row} data-notification-row="">
        <div className={styles.line}>
            {cover}
            <span className={styles.visual}>{visual}</span>
            <div className={styles.main}>
                <p className={styles.sentence} id={sentenceId}>{sentence}</p>
                {excerpt}
            </div>
            <span className={styles.meta}>
                {toggle}
                <time className={styles.time} dateTime={time ? new Date(time).toISOString() : null}>
                    {timeAgo(time)}
                </time>
            </span>
        </div>
        {details}
    </li>
);

Row.propTypes = {
    visual: PropTypes.node,
    sentence: PropTypes.node,
    excerpt: PropTypes.node,
    time: PropTypes.number,
    toggle: PropTypes.node,
    details: PropTypes.node,
    cover: PropTypes.node,
    sentenceId: PropTypes.string
};

const GenericRow = ({n}) => {
    const {text: communityText} = useCommunityText();
    const {sender, isUser} = genericSender(n);
    const raw = n.body || n.content || '';
    if (!isUser && !sender && !raw) return null;
    const text = isUser ? stripSender(sender, raw) : raw;
    const showTitle = !isUser && Boolean(sender) && sender !== text;
    const t = richTranslator(communityText);
    const body = text || sender;
    const message = n.channelName ?
        t('{message} in #{channel}', {message: linkify(body), channel: n.channelName}) :
        linkify(body);
    const showSource = Boolean(n.source) && n.source !== 'mistwarp' && !/^https?:\/\//.test(String(n.source));
    const target = genericTarget(n);
    const sentenceId = `notification-${n.id}`;
    const cover = target ? linkWrap(target, styles.cover)(null) : null;
    return (
        <Row
            time={notificationTime(n)}
            sentenceId={sentenceId}
            cover={cover ? React.cloneElement(cover, {'aria-labelledby': sentenceId}) : null}
            visual={isUser ? <ActorAvatar name={sender} /> : <TypeIcon type="notification" />}
            sentence={(
                <>
                    {isUser ? <><ActorLink name={sender} />{' '}</> : null}
                    {showTitle ? <><strong className={styles.strong}>{sender}</strong>{' '}</> : null}
                    <span className={styles.message}>{message}</span>
                    {showSource ? <span className={styles.sourceTag}>{n.source}</span> : null}
                </>
            )}
        />
    );
};

GenericRow.propTypes = {
    n: PropTypes.object.isRequired
};

const SingleRow = ({n, viewerName}) => {
    const {text: communityText} = useCommunityText();
    if (n.type === 'notification') return <GenericRow n={n} />;
    const system = isSystemNotification(n);
    const isMistWarpPost = n.type === 'mistwarp_post';
    if (!system && !groupActor(n)) return null;
    const actor = isMistWarpPost ? (n.actor || MISTWARP_ACCOUNT) : (system ? null : groupActor(n));
    const target = targetFor(n, viewerName);
    const t = richTranslator(communityText, linkWrap(target, target ? styles.stretch : null));
    const sentence = describeNotification(n, t, actor ? <ActorLink name={actor} /> : null);
    return (
        <Row
            time={notificationTime(n)}
            visual={actor ? <ActorAvatar name={actor} type={n.type} /> : <TypeIcon type={n.type} />}
            sentence={sentence}
            excerpt={<CommentPreview n={n} />}
        />
    );
};

SingleRow.propTypes = {
    n: PropTypes.object.isRequired,
    viewerName: PropTypes.string
};

const ClusterRow = ({row, viewerName, open, onToggle}) => {
    const {text: communityText, locale} = useCommunityText();
    const single = row.targets.length === 1;
    const target = single ? targetFor(row.items[0], viewerName) : null;
    const t = richTranslator(communityText, target ? linkWrap(target, styles.stretch) : null);
    const verbs = groupVerbs(communityText);
    const actions = joinList(row.types.map(type => verbs[type]), locale);
    const sentence = describeGroup(row, t, <ActorLink name={row.actor} />, actions);
    const plain = richTranslator(communityText);
    const details = open ? (
        <ul className={styles.details}>
            {row.items.map(item => {
                const itemTarget = targetFor(item, viewerName);
                const Icon = iconFor(item.type);
                const excerpt = excerptOf(item);
                const content = (
                    <>
                        <Icon size={14} aria-hidden="true" className={styles.detailIcon} />
                        <span className={styles.detailText}>
                            <span className={styles.detailLabel}>{describeAction(item, plain)}</span>
                            {excerpt ? <span className={styles.detailExcerpt}>{excerpt}</span> : null}
                            {!excerpt && clawPostId(item) ? <PostSnippet id={clawPostId(item)} /> : null}
                            {!excerpt && item.type === 'comment' ? <CommentPreview n={item} plain /> : null}
                        </span>
                        <time className={styles.time}>{timeAgo(notificationTime(item))}</time>
                    </>
                );
                return (
                    <li key={item.id || notificationTime(item)}>
                        {itemTarget ? linkWrap(itemTarget, styles.detail)(content) : (
                            <span className={styles.detail}>{content}</span>
                        )}
                    </li>
                );
            })}
        </ul>
    ) : null;
    const excerpt = row.excerpt ? (
        <div className={styles.excerpt}><RichText text={row.excerpt} /></div>
    ) : (row.conversation ? <CommentPreview n={row.conversation} /> : null);
    return (
        <Row
            time={row.time}
            visual={<ActorAvatar name={row.actor} type={row.conversation ? row.conversation.type : row.types[0]} />}
            sentence={sentence}
            excerpt={excerpt}
            toggle={(
                <Toggle
                    open={open}
                    onToggle={onToggle}
                    stretch={!target}
                    label={open ?
                        communityText('Hide details') :
                        communityText('Show all {count}', {count: row.items.length})}
                />
            )}
            details={details}
        />
    );
};

ClusterRow.propTypes = {
    row: PropTypes.object.isRequired,
    viewerName: PropTypes.string,
    open: PropTypes.bool,
    onToggle: PropTypes.func.isRequired
};

const StackRow = ({row, viewerName, open, onToggle}) => {
    const {text: communityText} = useCommunityText();
    const many = row.targets.length > 1;
    const target = many ? null : targetFor(row.items[0], viewerName);
    const t = richTranslator(communityText, linkWrap(target, target ? styles.stretch : null));
    const other = <strong className={styles.strong}>{row.actors[1]}</strong>;
    const sentence = describeStack(row, t, <ActorLink name={row.actors[0]} />, other);
    const seen = new Set();
    const entries = row.items.filter(item => {
        const key = `${String(groupActor(item)).toLowerCase()}|${targetKey(item)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    const details = open ? (
        <ul className={styles.details}>
            {entries.map(item => {
                const name = groupActor(item);
                const itemTarget = many ? targetFor(item, viewerName) : null;
                return (
                    <li key={item.id || `${name}-${targetKey(item)}`}>
                        {linkTo(itemTarget || {to: `/users/${name}`}, styles.detail, (
                            <>
                                <Avatar username={name} size={22} />
                                <span className={styles.detailText}>
                                    <span className={styles.detailName}>{name}</span>
                                    {many && item.projectTitle ? (
                                        <span className={styles.detailPost}>{item.projectTitle}</span>
                                    ) : null}
                                    {many && !item.projectTitle && clawPostId(item) ? (
                                        <PostSnippet id={clawPostId(item)} />
                                    ) : null}
                                </span>
                                <time className={styles.time}>{timeAgo(notificationTime(item))}</time>
                            </>
                        ))}
                    </li>
                );
            })}
        </ul>
    ) : null;
    return (
        <Row
            time={row.time}
            visual={<ActorAvatar name={row.actors[0]} type={row.type} />}
            sentence={sentence}
            toggle={(
                <Toggle
                    open={open}
                    onToggle={onToggle}
                    stretch={!target}
                    label={open ?
                        communityText('Hide details') :
                        communityText('Show all {count}', {count: entries.length})}
                />
            )}
            details={details}
        />
    );
};

StackRow.propTypes = {
    row: PropTypes.object.isRequired,
    viewerName: PropTypes.string,
    open: PropTypes.bool,
    onToggle: PropTypes.func.isRequired
};

const MilestonesRow = ({row, viewerName, open, onToggle}) => {
    const {text: communityText} = useCommunityText();
    const plain = richTranslator(communityText);
    return (
        <Row
            time={row.time}
            visual={<TypeIcon type="post_milestone" />}
            sentence={describeMilestones(row, plain)}
            toggle={(
                <Toggle
                    open={open}
                    onToggle={onToggle}
                    stretch
                    label={open ?
                        communityText('Hide details') :
                        communityText('Show all {count}', {count: row.items.length})}
                />
            )}
            details={open ? (
                <ul className={styles.details}>
                    {row.items.map(item => (
                        <li key={item.id || notificationTime(item)}>
                            {linkTo(targetFor(item, viewerName), styles.detail, (
                                <>
                                    <span className={styles.detailText}>
                                        <span className={styles.detailLabel}>{describeAction(item, plain)}</span>
                                        {clawPostId(item) ? <PostSnippet id={clawPostId(item)} /> : null}
                                    </span>
                                    <time className={styles.time}>{timeAgo(notificationTime(item))}</time>
                                </>
                            ))}
                        </li>
                    ))}
                </ul>
            ) : null}
        />
    );
};

MilestonesRow.propTypes = {
    row: PropTypes.object.isRequired,
    viewerName: PropTypes.string,
    open: PropTypes.bool,
    onToggle: PropTypes.func.isRequired
};

const filterFrom = value => (FILTERS.some(filter => filter.key === value) ? value : 'all');

const Notifications = ({hideHeading}) => {
    const {text: communityText} = useCommunityText();
    const {user, loading, login} = useUser();
    const viewerName = (user && user.username) || '';
    const [items, setItems] = useState(null);
    const [preferences, setPreferences] = useState(getNotificationPreferences());
    const [searchParams, setSearchParams] = useSearchParams();
    const filter = filterFrom(searchParams.get('filter'));
    const [expanded, setExpanded] = useState(() => new Set());

    useEffect(() => {
        const update = () => setPreferences(getNotificationPreferences());
        window.addEventListener('mw:notification-preferences', update);
        return () => window.removeEventListener('mw:notification-preferences', update);
    }, []);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [newIds, setNewIds] = useState(() => new Set());
    const isNew = useCallback(n => !n.read || newIds.has(n.id), [newIds]);

    useEffect(() => {
        setNewIds(new Set());
    }, [viewerName]);

    useEffect(() => {
        if (!viewerName) {
            return () => {};
        }
        return subscribeNotifications(notification => {
            setItems(prev => mergeNotifications([notification], prev || []));
        });
    }, [viewerName]);

    useEffect(() => {
        const onRemoved = event => {
            const id = event.detail && event.detail.id;
            if (typeof id !== 'string') {
                return;
            }
            setItems(prev => (prev ? prev.filter(item => item.id !== id) : prev));
        };
        window.addEventListener('mw:notifications-removed', onRemoved);
        return () => window.removeEventListener('mw:notifications-removed', onRemoved);
    }, []);

    useEffect(() => {
        setItems(null);
        setFailed(false);
        if (!viewerName) {
            return () => {};
        }
        let cancelled = false;
        fetchNotifications().then(list => {
            if (cancelled) return;
            setItems(current => mergeNotifications(current || [], list));
            const unread = (list || []).filter(item => item && item.id && !item.read);
            if (unread.length) setNewIds(current => new Set([...current, ...unread.map(item => item.id)]));
            markNotificationsRead()
                .then(marked => {
                    if (!marked || cancelled) return;
                    setItems(markItemsRead);
                    window.dispatchEvent(new Event('mw:notifications-read'));
                })
                .catch(() => {});
        }, () => {
            if (!cancelled) setFailed(true);
        });
        return () => {
            cancelled = true;
        };
    }, [attempt, viewerName]);

    const visibleItems = useMemo(() => (items || [])
        .filter(item => preferences[categoryForNotification(item.type)] !== false), [items, preferences]);

    const sections = useMemo(() => sectionNotifications(
        visibleItems.filter(item => matchesFilter(item, filter)),
        {isNew, cluster: filter !== 'mentions'}
    ), [visibleItems, filter, isNew]);

    const toggle = useCallback(key => setExpanded(current => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
    }), []);

    const changeFilter = useCallback(key => {
        setSearchParams(current => {
            const next = new URLSearchParams(current);
            if (key === 'all') next.delete('filter');
            else next.set('filter', key);
            return next;
        }, {replace: true});
    }, [setSearchParams]);

    if (loading) {
        return <main className={styles.page}><StatusMessage /></main>;
    }
    if (!user) {
        return (
            <main className={styles.page}>
                <SignInPrompt onSignIn={login}>{communityText('Sign in to see your notifications.')}</SignInPrompt>
            </main>
        );
    }
    const renderRow = row => {
        const shared = {
            key: row.key,
            row,
            viewerName,
            open: expanded.has(row.key),
            onToggle: () => toggle(row.key)
        };
        if (row.kind === 'actor') return <ClusterRow {...shared} />;
        if (row.kind === 'stack') return <StackRow {...shared} />;
        if (row.kind === 'milestones') return <MilestonesRow {...shared} />;
        return <SingleRow key={row.key} n={row.items[0]} viewerName={viewerName} />;
    };

    let body;
    if (items === null) {
        body = failed ? null : <ListSkeleton count={8} />;
    } else if (sections.length) {
        body = sections.map(section => (
            <section key={section.key} className={styles.section} aria-labelledby={`notifications-${section.key}`}>
                <h2 className={styles.sectionTitle} id={`notifications-${section.key}`}>
                    {communityText(SECTION_LABELS[section.key])}
                </h2>
                <ol className={styles.list}>{section.rows.map(renderRow)}</ol>
            </section>
        ));
    } else if (filter !== 'all' && items.length) {
        body = <p className={styles.emptyFilter}>{communityText('Nothing here yet.')}</p>;
    } else if (items.length) {
        body = (
            <EmptyState
                icon={Bell}
                title={communityText('Nothing to show')}
                action={(
                    <Button as={Link} to="/settings?section=notifications">
                        {communityText('Change preferences')}
                    </Button>
                )}
            >
                {communityText('Your notification preferences hide all current activity.')}
            </EmptyState>
        );
    } else {
        body = (
            <EmptyState icon={Bell} title={communityText('Nothing yet')}>
                {communityText('Replies, comments, loves and new followers show up here.')}
            </EmptyState>
        );
    }

    return (
        <main className={styles.page}>
            {hideHeading ? null : (
                <PageHeader compact className={styles.header} title={communityText('Notifications')} />
            )}
            <UnderlineTabs
                items={FILTERS}
                value={filter}
                onChange={changeFilter}
                ariaLabel="Filter notifications"
                idPrefix="notifications"
                className={styles.tabs}
            />
            {failed ? (
                items === null ? (
                    <StatusMessage error onRetry={() => setAttempt(a => a + 1)}>
                        {communityText("Couldn't load activity.")}
                    </StatusMessage>
                ) : (
                    <Notice
                        variant="warning"
                        className={styles.notice}
                        action={<Button onClick={() => setAttempt(a => a + 1)}>{communityText('Try again')}</Button>}
                    >
                        {communityText('Some activity may be missing.')}
                    </Notice>
                )
            ) : null}
            <div {...tabPanelProps('notifications', filter)} className={styles.panel}>
                {body}
            </div>
        </main>
    );
};

Notifications.propTypes = {
    hideHeading: PropTypes.bool
};

export {markItemsRead, mergeNotifications};
export default Notifications;
