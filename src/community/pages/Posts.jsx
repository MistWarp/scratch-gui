import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import React, {useEffect, useRef, useState} from 'react';
import {useNavigate, useSearchParams} from 'react-router-dom';
import {MessageSquare, PenSquare} from 'lucide-react';
import rotur from '../rotur.js';
import {postUrl} from '../following-feed.js';
import {useUser} from '../UserContext.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import SelectMenu from '../../components/dropdown/select-menu.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import ListSkeleton from '../components/ListSkeleton.jsx';
import ExploreHeader, {ExploreSearch} from '../components/ExploreHeader.jsx';
import ClawSidebar from '../components/ClawSidebar.jsx';
import PostComposer from '../components/PostComposer.jsx';
import SocialPost from '../components/SocialPost.jsx';
import styles from './Posts.module.css';

const PERIODS = [
    {key: '24', label: 'Popular today'},
    {key: '168', label: 'Popular this week'},
    {key: '720', label: 'Popular this month'},
    {key: '8760', label: 'Popular this year'}
];
const DEFAULT_PERIOD = '720';
const FOR_YOU = 'for-you';
const FEEDS = {
    [FOR_YOU]: options => rotur.forYou(options),
    following: options => rotur.followingPosts(options),
    latest: options => rotur.latestPosts(options),
    saved: options => rotur.savedPosts(options)
};
const VIEWER_FEEDS = ['following', 'saved'];
const PAGE_SIZE = 40;
const FEED_PAGE = 20;
let forYouKnown = null;

const Posts = () => {
    const {text: communityText} = useCommunityText();
    const {user, login} = useUser();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const q = (params.get('q') || '').trim();
    const requestedPeriod = params.get('period');
    const hasPeriod = PERIODS.some(option => option.key === requestedPeriod);
    const period = hasPeriod ? requestedPeriod : DEFAULT_PERIOD;
    const [forYou, setForYou] = useState(forYouKnown);
    const requestedFeed = params.get('feed');
    const feed = Object.hasOwn(FEEDS, requestedFeed) && (user || !VIEWER_FEEDS.includes(requestedFeed)) ?
        requestedFeed : FOR_YOU;
    let mode = feed;
    if (q) mode = 'search';
    else if (hasPeriod || (feed === FOR_YOU && forYou === false)) mode = 'top';
    const [query, setQuery] = useState(q);
    const [posts, setPosts] = useState(null);
    const [cursor, setCursor] = useState(null);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState('');
    const [moreError, setMoreError] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [composing, setComposing] = useState(false);
    const viewerName = user ? user.username : '';
    const visible = list => (Array.isArray(list) ? list.filter(post => post && post.id && post.user) : []);

    const feedLoad = useRef(0);

    useEffect(() => setQuery(q), [q]);
    useEffect(() => {
        let active = true;
        feedLoad.current += 1;
        setLoadingMore(false);
        setPosts(null);
        setCursor(null);
        setError('');
        setMoreError('');
        let request;
        if (mode === 'search') request = rotur.searchPosts(q, PAGE_SIZE);
        else if (mode === 'top') request = rotur.topPosts(PAGE_SIZE, Number(period));
        else request = FEEDS[mode]({limit: FEED_PAGE, ...(attempt ? {prompt: true} : {})});
        Promise.resolve(request).then(data => {
            if (!active) return;
            if (mode === FOR_YOU) {
                forYouKnown = Boolean(data);
                setForYou(forYouKnown);
                if (!data) return;
            }
            if (FEEDS[mode]) {
                setPosts(visible(data.items));
                setCursor(data.next_cursor);
                return;
            }
            setPosts(visible(data));
        }).catch(cause => {
            if (active) setError(cause.message || communityText('Could not load posts.'));
        });
        return () => {
            active = false;
        };
    }, [mode, q, period, attempt, viewerName]);

    const loadMore = async () => {
        if (!cursor || loadingMore) return;
        const load = feedLoad.current;
        const current = () => feedLoad.current === load;
        setLoadingMore(true);
        setMoreError('');
        try {
            const page = await FEEDS[mode]({cursor});
            if (!current()) return;
            if (!page) {
                setCursor(null);
                return;
            }
            setPosts(shown => {
                const seen = new Set((shown || []).map(post => post.id));
                return [...(shown || []), ...visible(page.items).filter(post => !seen.has(post.id))];
            });
            setCursor(page.next_cursor);
        } catch (cause) {
            if (current()) setMoreError(cause.message || communityText('Could not load posts.'));
        } finally {
            if (current()) setLoadingMore(false);
        }
    };

    let emptyText = communityText('Nobody has posted much in this time range. Try a longer one.');
    if (mode === 'search') emptyText = communityText('Try a different search term.');
    else if (mode === FOR_YOU) emptyText = communityText('Nothing new from the last week. Try Popular this month.');

    if (mode === 'following') emptyText = communityText('Follow people to see their posts here.');
    else if (mode === 'saved') emptyText = communityText('Save a post from its menu to find it here later.');

    let lead = communityText('Popular posts from claw, the Rotur social network.');
    if (mode === FOR_YOU) lead = communityText('Posts from claw, the Rotur social network, picked for you.');
    else if (mode === 'following') {
        lead = communityText('Posts from people you follow on claw, the Rotur social network.');
    } else if (mode === 'latest') lead = communityText('The newest posts from claw, the Rotur social network.');
    else if (mode === 'saved') lead = communityText('Posts you saved on claw, the Rotur social network.');

    const feedOptions = [
        ...(forYou === false ? [] : [{value: FOR_YOU, label: communityText('For you')}]),
        ...(user ? [{value: 'following', label: communityText('Following')}] : []),
        {value: 'latest', label: communityText('Latest')},
        ...(user ? [{value: 'saved', label: communityText('Saved')}] : []),
        ...PERIODS.map(option => ({value: option.key, label: communityText(option.label)}))
    ];

    const setParam = (key, value) => {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next);
    };

    const chooseFeed = value => {
        const next = new URLSearchParams(params);
        next.delete('feed');
        next.delete('period');
        if (PERIODS.some(option => option.key === value)) next.set('period', value);
        else if (value !== FOR_YOU) next.set('feed', value);
        setParams(next);
    };

    return (
        <main className={styles.page}>
            {composing && user ? (
                <Modal icon={PenSquare} title={communityText('New post')} onClose={() => setComposing(false)}>
                    <PostComposer
                        bare
                        user={user}
                        onPosted={post => {
                            setComposing(false);
                            if (post && post.id) navigate(postUrl(post.id));
                        }}
                    />
                </Modal>
            ) : null}
            <ExploreHeader
                active="posts"
                lead={lead}
                actions={(
                    <Button variant="primary" onClick={() => (user ? setComposing(true) : login())}>
                        <PenSquare size={16} />
                        {communityText('New post')}
                    </Button>
                )}
            >
                <ExploreSearch
                    ariaLabel={communityText('Search posts')}
                    value={query}
                    onChange={setQuery}
                    onSubmit={value => setParam('q', value.trim())}
                />
                {q ? null : (
                    <SelectMenu
                        align="right"
                        ariaLabel={communityText('Show posts')}
                        className={styles.period}
                        value={mode === 'top' ? period : mode}
                        onChange={chooseFeed}
                        options={feedOptions}
                    />
                )}
            </ExploreHeader>
            <div className={styles.layout}>
                <div className={styles.feed}>
                    {error ? (
                        <StatusMessage error onRetry={() => setAttempt(value => value + 1)}>{error}</StatusMessage>
                    ) : null}
                    {!posts && !error ? (
                        <ListSkeleton
                            count={5}
                            label={communityText('Loading posts…')}
                            lines={3}
                        />
                    ) : null}
                    {posts && !posts.length ? (
                        <EmptyState icon={MessageSquare} title={communityText('No posts found')}>
                            {emptyText}
                        </EmptyState>
                    ) : null}
                    {posts && posts.length ? (
                        <div className={styles.list}>
                            {posts.map(post => (
                                <SocialPost
                                    key={post.id}
                                    initialPost={post}
                                    onDelete={id => setPosts(shown => shown && shown.filter(item => item.id !== id))}
                                />
                            ))}
                        </div>
                    ) : null}
                    {moreError ? <StatusMessage error onRetry={loadMore}>{moreError}</StatusMessage> : null}
                    {posts && cursor && FEEDS[mode] ? (
                        <Button className={styles.more} busy={loadingMore} onClick={loadMore}>
                            {communityText('Show more posts')}
                        </Button>
                    ) : null}
                </div>
                {user || forYou ? <ClawSidebar user={user} /> : null}
            </div>
        </main>
    );
};

export default Posts;
