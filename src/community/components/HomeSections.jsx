/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {Film, Heart, MessageCircle, PenSquare, Pin, Plus} from 'lucide-react';
import api, {editorUrl, projectUrl} from '../api';
import {compactCount, timeAgo} from '../format';
import {useCommunityIntl} from '../i18n.jsx';
import {postUrl, timestampMs} from '../following-feed.js';
import {postMedia, postStats, withLike, withRating, withRatingState} from '../claw-posts.js';
import {MISTWARP_ACCOUNT, postSummary, homePosts} from '../mistwarp-posts.js';
import rotur from '../rotur.js';
import {useUser} from '../UserContext.jsx';
import {forgetPlays, recentPlays, updatedSincePlayed} from '../recent-plays.js';
import {richTranslator} from '../notification-text.jsx';
import {STARTERS} from '../../lib/starter-projects';
import fog from '../../lib/default-project/fog.svg';
import Avatar from './Avatar.jsx';
import PostComposer from './PostComposer.jsx';
import ProjectThumbnail from './ProjectThumbnail.jsx';
import ScratchImport from './ScratchImport.jsx';
import {SuggestedCreators} from './HomeDiscovery.jsx';
import {DeviceBackup, useRecentProjects} from './HomeWorkspace.jsx';
import Button from './ui/Button.jsx';
import Modal from './ui/Modal.jsx';
import QuietLink from './ui/QuietLink.jsx';
import SectionHeading from './ui/SectionHeading.jsx';
import StatusMessage from './ui/StatusMessage.jsx';
import styles from './HomeSections.module.css';

export const HomeSection = ({action, children, id, lead, title}) => (
    <section
        className={styles.section}
        aria-labelledby={id}
    >
        <SectionHeading
            className={styles.heading}
            id={id}
            title={title}
            lead={lead}
            actions={action}
        />
        {children}
    </section>
);

HomeSection.propTypes = {
    action: PropTypes.node,
    children: PropTypes.node,
    id: PropTypes.string.isRequired,
    lead: PropTypes.node,
    title: PropTypes.node.isRequired
};

const RowLink = ({href, to, children, ...props}) => (href ?
    <a
        href={href}
        {...props}
    >{children}</a> :
    <Link
        to={to}
        {...props}
    >{children}</Link>);

RowLink.propTypes = {
    children: PropTypes.node,
    href: PropTypes.string,
    to: PropTypes.string
};

const ProjectRow = ({href, media, meta, title, to}) => (
    <li className={styles.row}>
        <RowLink
            className={styles.thumb}
            href={href}
            to={to}
            tabIndex={-1}
            aria-hidden="true"
        >{media}</RowLink>
        <div className={styles.rowText}>
            <RowLink
                className={styles.rowTitle}
                href={href}
                to={to}
            >{title}</RowLink>
            {meta ? <span className={styles.rowMeta}>{meta}</span> : null}
        </div>
    </li>
);

ProjectRow.propTypes = {
    href: PropTypes.string,
    media: PropTypes.node,
    meta: PropTypes.node,
    title: PropTypes.node.isRequired,
    to: PropTypes.string
};

const RowsSkeleton = ({count}) => (
    <ul
        className={styles.rows}
        aria-hidden="true"
    >
        {Array.from({length: count}, (_, index) => (
            <li
                key={index}
                className={`${styles.row} ${styles.rowSkeleton}`}
            ><span /><span /></li>
        ))}
    </ul>
);

RowsSkeleton.propTypes = {
    count: PropTypes.number
};

const NewProjectRow = () => {
    const {text} = useCommunityIntl();
    return (
        <ProjectRow
            href={editorUrl()}
            title={text('New project')}
            meta={text('Start from an empty stage')}
            media={<span className={styles.tile}><Plus
                size={20}
                aria-hidden="true"
            /></span>}
        />
    );
};

const StarterRow = ({starter}) => (
    <ProjectRow
        href={editorUrl({starter: starter.id})}
        title={starter.title}
        meta={starter.kind}
        media={<span className={styles.tile}><img
            src={fog}
            alt=""
        /></span>}
    />
);

StarterRow.propTypes = {
    starter: PropTypes.shape({
        id: PropTypes.string,
        kind: PropTypes.string,
        title: PropTypes.string
    }).isRequired
};

export const ProjectsSection = ({username}) => {
    const {text} = useCommunityIntl();
    const [current, retry] = useRecentProjects(username);
    const projects = current.projects || [];
    return (
        <HomeSection
            id="home-projects-heading"
            title={projects.length || current.failed ? text('Your projects') : text('Start a project')}
            action={projects.length ? <QuietLink to="/mystuff?section=projects">{text('All your projects')}</QuietLink> : null}
        >
            {current.projects === null && !current.failed ? <RowsSkeleton count={3} /> : null}
            {current.failed ? (
                <StatusMessage
                    className={styles.status}
                    compact
                    error
                    onRetry={retry}
                >{text('Could not load your projects.')}</StatusMessage>
            ) : null}
            {current.projects && !current.failed ? (
                <ul className={styles.rows}>
                    {projects.map(project => {
                        const saved = timeAgo(project.edited || project.created);
                        return (
                            <ProjectRow
                                key={project.id}
                                href={editorUrl({platformProject: project.id})}
                                title={project.title}
                                meta={project.shared ?
                                    text('Shared, saved {value1}', {value1: saved}) :
                                    text('Draft, saved {value1}', {value1: saved})}
                                media={<ProjectThumbnail
                                    project={project}
                                    fallbackClassName={styles.fallback}
                                    lazy
                                />}
                            />
                        );
                    })}
                    {STARTERS.slice(0, 3 - projects.length).map(starter => (
                        <StarterRow
                            key={starter.id}
                            starter={starter}
                        />
                    ))}
                </ul>
            ) : null}
            <DeviceBackup className={styles.backup} />
        </HomeSection>
    );
};

ProjectsSection.propTypes = {
    username: PropTypes.string.isRequired
};

const GONE_STATUSES = [403, 404, 410];
const PLAYING_COUNT = 3;

const playableProject = item => api.getProject(item.id)
    .then(data => {
        const project = data && data.project;
        if (!project || project.shared !== true || project.visibility !== 'public') return {gone: true};
        return {game: {...project, lastPlayed: item.lastPlayed, seenUploadAt: item.seenUploadAt}};
    })
    .catch(error => (GONE_STATUSES.includes(error && error.status) ? {gone: true} : {game: item}));

const devicePlays = async () => {
    const queue = recentPlays();
    const games = [];
    const gone = [];
    while (games.length < PLAYING_COUNT && queue.length) {
        const batch = queue.splice(0, PLAYING_COUNT - games.length);
        const results = await Promise.all(batch.map(playableProject));
        results.forEach((result, index) => {
            if (result.gone) gone.push(batch[index].id);
            else games.push(result.game);
        });
    }
    forgetPlays(gone);
    return games;
};

const accountPlays = username => api.getUser(username)
    .then(data => (data.recentActivity || []).filter(project => Number(project.lastPlayed) > 0));

export const PlayingSection = ({username}) => {
    const {text} = useCommunityIntl();
    const [games, setGames] = useState(null);
    useEffect(() => {
        let active = true;
        setGames(null);
        (username ? accountPlays(username) : devicePlays())
            .then(list => active && setGames(list
                .sort((left, right) => Number(right.lastPlayed) - Number(left.lastPlayed))
                .slice(0, PLAYING_COUNT)))
            .catch(() => active && setGames([]));
        return () => {
            active = false;
        };
    }, [username]);
    if (games ? !games.length : !username) return null;
    return (
        <HomeSection
            id="home-playing-heading"
            title={text('Continue playing')}
            action={username ? <QuietLink to={`/users/${username}/library`}>{text('Library')}</QuietLink> : null}
        >
            {games ? (
                <ul className={styles.rows}>
                    {games.map(project => (
                        <ProjectRow
                            key={project.id}
                            to={projectUrl(project)}
                            title={project.title}
                            meta={updatedSincePlayed(project) ? (
                                <span className={styles.metaSplit}>
                                    <span className={styles.metaOwner}>{project.owner}</span>
                                    <span className={styles.updated}>{text('Updated since you played')}</span>
                                </span>
                            ) : project.owner}
                            media={<ProjectThumbnail
                                project={project}
                                fallbackClassName={styles.fallback}
                                lazy
                            />}
                        />
                    ))}
                </ul>
            ) : <RowsSkeleton count={3} />}
        </HomeSection>
    );
};

PlayingSection.propTypes = {
    username: PropTypes.string
};

const describeActivity = (item, t, actor) => {
    const project = <strong>{item.projectTitle}</strong>;
    switch (item.type) {
    case 'love': return t('{actor} loved {project}', {actor, project});
    case 'favorite': return t('{actor} favorited {project}', {actor, project});
    case 'share': return t('{actor} shared {project}', {actor, project});
    case 'remix': return t('{actor} remixed {project}', {actor, project: <strong>{item.parentTitle || item.projectTitle}</strong>});
    case 'review': return t('{actor} rated {project} {rating} out of 5', {actor, project, rating: Number(item.rating) || 0});
    default: return t('{actor} posted an update', {actor});
    }
};

const UpdateRow = ({item}) => {
    const {text: communityText} = useCommunityIntl();
    const isPost = item.timelineType === 'following-post';
    const name = isPost ? item.user : item.actor;
    const actor = (<Link
        to={`/users/${name}`}
        className={styles.updateActor}
    >{name}</Link>);
    const to = isPost ? postUrl(item.id) : item.projectId ? projectUrl(item.projectId) : null;
    const t = richTranslator(communityText, to ? children => <Link to={to}>{children}</Link> : null);
    return (
        <li className={styles.update}>
            <Link
                to={`/users/${name}`}
                tabIndex={-1}
                aria-hidden="true"
            >
                <Avatar
                    username={name}
                    size={28}
                />
            </Link>
            <div className={styles.updateBody}>
                <p className={styles.updateText}>
                    {isPost ?
                        t('{actor} posted: {post}', {actor, post: item.content || communityText('View post')}) :
                        describeActivity(item, t, actor)}
                </p>
                <span className={styles.rowMeta}>{timeAgo(item.created || item.timestamp)}</span>
            </div>
        </li>
    );
};

UpdateRow.propTypes = {
    item: PropTypes.object.isRequired
};

export const CreatorsSection = ({viewerName, lead}) => {
    const {text} = useCommunityIntl();
    return (
        <HomeSection
            id="home-creators-heading"
            title={text('Creators to follow')}
            lead={lead}
            action={<QuietLink to="/leaderboard">{text('See all')}</QuietLink>}
        >
            <SuggestedCreators
                viewerName={viewerName}
                limit={4}
            />
        </HomeSection>
    );
};

CreatorsSection.propTypes = {
    lead: PropTypes.node,
    viewerName: PropTypes.string
};

export const FollowingSection = ({onRetry, state, viewerName}) => {
    const {text} = useCommunityIntl();
    if (state && !state.failed && !state.following.length) {
        return (
            <CreatorsSection
                viewerName={viewerName}
                lead={text('Their new projects and posts will show up here.')}
            />
        );
    }
    const updates = state ? state.updates : [];
    const quiet = state && !state.failed && !updates.length;
    return (
        <HomeSection
            id="home-following-heading"
            title={text('From people you follow')}
            action={<QuietLink to="/posts">{text('See all posts')}</QuietLink>}
        >
            {state ? null : <RowsSkeleton count={4} />}
            {state && state.failed ? (
                <StatusMessage
                    className={styles.status}
                    compact
                    error
                    onRetry={onRetry}
                >{text("Couldn't load activity.")}</StatusMessage>
            ) : null}
            {quiet ? (
                <p className={styles.lead}>
                    {text('Nothing new from people you follow lately.')}
                    {' '}
                    <QuietLink to="/explore?sort=recent">{text('See new projects')}</QuietLink>
                </p>
            ) : null}
            {updates.length ? (
                <ul className={`${styles.rows} ${styles.updates}`}>
                    {updates.map((item, index) => (
                        <UpdateRow
                            key={item.timelineType === 'following-post' ? `post:${item.id}` : `${item.actor}-${item.created}-${index}`}
                            item={item}
                        />
                    ))}
                </ul>
            ) : null}
        </HomeSection>
    );
};

FollowingSection.propTypes = {
    onRetry: PropTypes.func,
    state: PropTypes.shape({
        failed: PropTypes.bool,
        following: PropTypes.array,
        updates: PropTypes.array
    }),
    viewerName: PropTypes.string
};

export const StartersSection = () => {
    const {text} = useCommunityIntl();
    return (
        <HomeSection
            id="starter-heading"
            title={text('Starter projects')}
            lead={text('Change one thing and save your own version. No sign-in needed.')}
        >
            <ul className={`${styles.rows} ${styles.strip}`}>
                <NewProjectRow />
                {STARTERS.map(starter => (
                    <StarterRow
                        key={starter.id}
                        starter={starter}
                    />
                ))}
            </ul>
            <div className={styles.import}>
                <ScratchImport source="home" />
                <QuietLink to="/compare">{text('Coming from Scratch or TurboWarp? See what is different')}</QuietLink>
            </div>
        </HomeSection>
    );
};

const PostPollPreview = ({poll}) => {
    const {text} = useCommunityIntl();
    const options = Array.isArray(poll.options) ? poll.options : [];
    const total = Number(poll.total) || 0;
    const voted = Number.isInteger(poll.voted);
    return (
        <span className={styles.postPoll}>
            {options.map((option, index) => (
                <span
                    key={index}
                    className={styles.postPollOption}
                >
                    {voted && total ? <span
                        className={styles.postPollBar}
                        style={{width: `${Math.round((Number(option.count) || 0) / total * 100)}%`}}
                    /> : null}
                    <span>{String((option && option.text) || option || '')}</span>
                </span>
            ))}
            <span className={styles.postPollTotal}>
                {total === 1 ? text('1 vote') : text('{value1} votes', {value1: total})}
            </span>
        </span>
    );
};

PostPollPreview.propTypes = {
    poll: PropTypes.shape({
        options: PropTypes.array,
        total: PropTypes.number,
        voted: PropTypes.number
    }).isRequired
};

const isVideo = url => /\.(?:mp4|webm)(?:[?#].*)?$/i.test(url);

const usePostLike = initialPost => {
    const {text} = useCommunityIntl();
    const {user, login, loading} = useUser();
    const [post, setPost] = useState(initialPost);
    const [error, setError] = useState('');
    const busy = useRef(false);
    useEffect(() => {
        if (!busy.current) setPost(initialPost);
    }, [initialPost]);
    const username = user ? user.username : '';
    const stats = postStats(post, username);
    const {liked, disliked} = stats;
    const send = async () => {
        setError('');
        setPost(current => withLike(current, !liked, username));
        try {
            const result = liked ? await rotur.unlikePost(post.id) : await rotur.likePost(post.id);
            setPost(current => withRating(current, result));
            api.checkPostMilestones(post.id).catch(() => {});
        } catch (cause) {
            setPost(current => withRatingState(current, {liked, disliked}, username));
            setError(cause.message || text('Could not update this post.'));
        }
    };
    const toggleLike = () => {
        if (busy.current || loading) return;
        if (!user) {
            login();
            return;
        }
        busy.current = true;
        send().finally(() => {
            busy.current = false;
        });
    };
    return {error, stats, toggleLike};
};

const MistWarpPostRow = ({post}) => {
    const {text} = useCommunityIntl();
    const {error, stats, toggleLike} = usePostLike(post);
    const summary = postSummary(post);
    const media = postMedia(post);
    const [imageFailed, setImageFailed] = useState(false);
    const image = imageFailed ? null : media.find(url => !isVideo(url));
    const name = (post.author && post.author.display_name) || MISTWARP_ACCOUNT;
    return (
        <li className={styles.postItem}>
            <Link
                className={styles.post}
                to={postUrl(post.id)}
                aria-label={text('Post from {value1}: {value2}', {
                    value1: `@${MISTWARP_ACCOUNT}`,
                    value2: summary.text || (summary.poll ? text('Poll') : text('Media'))
                })}
            >
                <span className={styles.postHead}>
                    <Avatar
                        username={MISTWARP_ACCOUNT}
                        size={32}
                    />
                    <span className={styles.postWho}>
                        <strong>{name}</strong>
                        <span>{`@${MISTWARP_ACCOUNT}`}{' \u00B7 '}{timeAgo(timestampMs(post.timestamp))}</span>
                    </span>
                    {post.pinned ? <span className={styles.postPinned}><Pin
                        size={12}
                        aria-hidden="true"
                    />{text('Pinned')}</span> : null}
                </span>
                {summary.text ? <span className={styles.postText}>{summary.text}</span> : null}
                {image ? <img
                    className={styles.postImage}
                    src={image}
                    alt=""
                    loading="lazy"
                    onError={() => setImageFailed(true)}
                /> : null}
                {!image && media.some(isVideo) ? <span className={styles.postMediaNote}><Film
                    size={14}
                    aria-hidden="true"
                />{text('Video')}</span> : null}
                {post.poll ? <PostPollPreview poll={post.poll} /> : null}
            </Link>
            <div className={styles.postStats}>
                <Link
                    className={styles.postReplies}
                    to={postUrl(post.id)}
                    tabIndex={-1}
                    aria-hidden="true"
                ><MessageCircle size={14} />{compactCount(stats.replyCount)}</Link>
                <Button
                    className={styles.postLike}
                    onClick={toggleLike}
                    aria-pressed={stats.liked}
                    aria-label={stats.liked ? text('Unlike post') : text('Like post')}
                    title={text('{value1, plural, one {# like} other {# likes}}', {value1: stats.likeCount})}
                >
                    <Heart
                        size={14}
                        fill={stats.liked ? 'currentColor' : 'none'}
                        aria-hidden="true"
                    />
                    <span>{compactCount(stats.likeCount)}</span>
                </Button>
                <Link
                    className={styles.postOpen}
                    to={postUrl(post.id)}
                >{post.poll ? text('Vote on Claw') : text('Reply on Claw')}</Link>
            </div>
            {error ? <p
                className={styles.postError}
                role="alert"
            >{error}</p> : null}
        </li>
    );
};

MistWarpPostRow.propTypes = {
    post: PropTypes.shape({
        author: PropTypes.shape({display_name: PropTypes.string}),
        id: PropTypes.string.isRequired,
        pinned: PropTypes.bool,
        poll: PropTypes.object,
        timestamp: PropTypes.oneOfType([PropTypes.number, PropTypes.string])
    }).isRequired
};

const NO_POSTER = {canPost: false, tier: ''};

const useMistWarpPoster = viewerName => {
    const [poster, setPoster] = useState(NO_POSTER);
    useEffect(() => {
        let active = true;
        setPoster(NO_POSTER);
        if (viewerName) {
            api.mistwarpClawAccess()
                .then(data => active && setPoster({
                    canPost: Boolean(data && data.canPost),
                    tier: String((data && data.tier) || '')
                }))
                .catch(() => active && setPoster(NO_POSTER));
        }
        return () => {
            active = false;
        };
    }, [viewerName]);
    return poster;
};

const withoutViewer = post => {
    const next = {...post};
    delete next.viewer;
    return next;
};

export const MistWarpSection = ({viewer}) => {
    const {text} = useCommunityIntl();
    const navigate = useNavigate();
    const [posts, setPosts] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const [composing, setComposing] = useState(false);
    const viewerName = viewer ? viewer.username : '';
    const poster = useMistWarpPoster(viewerName);
    useEffect(() => {
        let active = true;
        setPosts(current => (current ? current.map(withoutViewer) : null));
        rotur.userPosts(MISTWARP_ACCOUNT, {limit: 6})
            .then(page => active && setPosts(homePosts(page)))
            .catch(() => active && setPosts(current => current || false));
        return () => {
            active = false;
        };
    }, [attempt, viewerName]);
    return (
        <HomeSection
            id="home-mistwarp-heading"
            title={text('From MistWarp')}
            action={poster.canPost ? (
                <Button
                    size="small"
                    onClick={() => setComposing(true)}
                >
                    <PenSquare
                        size={14}
                        aria-hidden="true"
                    />
                    {text('Post')}
                </Button>
            ) : null}
        >
            {composing && viewer ? (
                <Modal
                    icon={PenSquare}
                    title={text('Post as {value1}', {value1: `@${MISTWARP_ACCOUNT}`})}
                    onClose={() => setComposing(false)}
                >
                    <PostComposer
                        bare
                        user={viewer}
                        postAs={MISTWARP_ACCOUNT}
                        postAsTier={poster.tier}
                        onPosted={post => {
                            setComposing(false);
                            if (post && post.id) navigate(postUrl(post.id));
                            else setAttempt(value => value + 1);
                        }}
                    />
                </Modal>
            ) : null}
            {posts === null ? <RowsSkeleton count={3} /> : null}
            {posts === false ? (
                <StatusMessage
                    className={styles.status}
                    compact
                    error
                    onRetry={() => setAttempt(value => value + 1)}
                >{text("Couldn't load posts from MistWarp.")}</StatusMessage>
            ) : null}
            {posts && !posts.length ? <p className={styles.lead}>{text('Announcements from MistWarp will show up here.')}</p> : null}
            {posts && posts.length ? (
                <ul className={styles.posts}>
                    {posts.map(post => (
                        <MistWarpPostRow
                            key={post.id}
                            post={post}
                        />
                    ))}
                </ul>
            ) : null}
        </HomeSection>
    );
};

MistWarpSection.propTypes = {
    viewer: PropTypes.shape({username: PropTypes.string})
};
