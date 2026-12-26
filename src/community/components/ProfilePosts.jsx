import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import PropTypes from 'prop-types';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import AutoSizer from 'react-virtualized/dist/commonjs/AutoSizer';
import {CellMeasurer, CellMeasurerCache} from 'react-virtualized/dist/commonjs/CellMeasurer';
import List from 'react-virtualized/dist/commonjs/List';
import WindowScroller from 'react-virtualized/dist/commonjs/WindowScroller';
import {MessageCircle, MessageSquare} from 'lucide-react';
import rotur from '../rotur.js';
import Button from './ui/Button.jsx';
import EmptyState from './ui/EmptyState.jsx';
import SelectMenu from '../../components/dropdown/select-menu.jsx';
import PostComposer from './PostComposer.jsx';
import SocialPost from './SocialPost.jsx';
import ListSkeleton from './ListSkeleton.jsx';
import StatusMessage from './ui/StatusMessage.jsx';
import {postUrl} from '../following-feed.js';
import styles from './ProfilePosts.module.css';

export const postMetricCount = value => (Array.isArray(value) ? value.length :
    (Number.isFinite(value) ? Math.max(0, value) : 0));
export const postTimestamp = value => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) return null;
    return numeric > 10000000000 ? numeric : numeric * 1000;
};
export const sortProfilePosts = posts => [...posts].sort((left, right) => {
    if (Boolean(left.pinned) !== Boolean(right.pinned)) return left.pinned ? -1 : 1;
    return (postTimestamp(right.timestamp) || 0) - (postTimestamp(left.timestamp) || 0);
});
export const pouncePostUrl = postUrl;

const VIRTUALIZATION_THRESHOLD = 20;
const STATE_PAGE = 50;

const VirtualPostList = ({posts, renderPost, onReach}) => {
    const cache = useMemo(() => new CellMeasurerCache({fixedWidth: true, defaultHeight: 150}), []);
    useEffect(() => {
        cache.clearAll();
    }, [cache, posts]);
    const scroller = useRef(null);
    useEffect(() => {
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => scroller.current && scroller.current.updatePosition());
        observer.observe(document.body);
        return () => observer.disconnect();
    }, []);
    return (
        <WindowScroller ref={scroller}>
            {({height, isScrolling, onChildScroll, scrollTop}) => (
                <AutoSizer disableHeight>
                    {({width}) => (
                        <List
                            autoHeight
                            deferredMeasurementCache={cache}
                            height={height}
                            isScrolling={isScrolling}
                            onScroll={onChildScroll}
                            onRowsRendered={({stopIndex}) => onReach(stopIndex)}
                            rowCount={posts.length}
                            rowHeight={cache.rowHeight}
                            rowRenderer={({index, key, parent, style}) => (
                                <CellMeasurer
                                    cache={cache}
                                    columnIndex={0}
                                    key={key}
                                    parent={parent}
                                    rowIndex={index}
                                >
                                    {({measure, registerChild}) => (
                                        <div ref={registerChild} style={style} className={styles.virtualRow}>
                                            {renderPost(posts[index], measure)}
                                        </div>
                                    )}
                                </CellMeasurer>
                            )}
                            scrollTop={scrollTop}
                            width={width}
                        />
                    )}
                </AutoSizer>
            )}
        </WindowScroller>
    );
};

VirtualPostList.propTypes = {
    posts: PropTypes.arrayOf(PropTypes.object).isRequired,
    renderPost: PropTypes.func.isRequired,
    onReach: PropTypes.func.isRequired
};

const appendNew = (current, items) => {
    const seen = new Set(current.map(item => item.id));
    return [...current, ...items.filter(item => !seen.has(item.id))];
};

const ProfileReplies = ({username, editable}) => {
    const {text: communityText} = useCommunityText();
    const [items, setItems] = useState(null);
    const [cursor, setCursor] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const latest = useRef(null);

    const load = async from => {
        setBusy(true);
        setError('');
        try {
            const page = await rotur.userReplies(username, {cursor: from});
            if (latest.current !== username) return;
            setItems(current => appendNew(from ? current || [] : [], page.items));
            setCursor(page.next_cursor);
        } catch (cause) {
            if (latest.current === username) setError(cause.message || communityText('Could not load posts.'));
        } finally {
            if (latest.current === username) setBusy(false);
        }
    };

    useEffect(() => {
        latest.current = username;
        setItems(null);
        setCursor(null);
        load(null);
        return () => {
            latest.current = null;
        };
    }, [username]);

    return (
        <React.Fragment>
            {!items && !error ? (
                <ListSkeleton count={3} label={communityText('Loading replies…')} lines={2} />
            ) : null}
            {items && !items.length ? (
                <EmptyState compact icon={MessageCircle} title={communityText('No replies yet')}>
                    {editable ?
                        communityText('You have not replied to anyone yet.') :
                        communityText('{value1} has not replied to anyone yet.', {value1: username})}
                </EmptyState>
            ) : null}
            <div className={styles.list}>
                {(items || []).map(post => (
                    <SocialPost
                        key={post.id}
                        initialPost={post}
                        onChange={next => setItems(current => (
                            current && current.map(item => (item.id === next.id ? next : item))
                        ))}
                        onDelete={id => setItems(current => current && current.filter(item => item.id !== id))}
                    />
                ))}
            </div>
            {error ? <StatusMessage error onRetry={() => load(cursor)}>{error}</StatusMessage> : null}
            {cursor && !error ? (
                <Button className={styles.more} busy={busy} onClick={() => load(cursor)}>
                    {communityText('Show more replies')}
                </Button>
            ) : null}
        </React.Fragment>
    );
};

ProfileReplies.propTypes = {
    username: PropTypes.string.isRequired,
    editable: PropTypes.bool
};

const ProfilePosts = ({posts, username, viewer, editable, limit, onChange}) => {
    const {text: communityText} = useCommunityText();
    const [view, setView] = useState('posts');
    const sorted = useMemo(() => sortProfilePosts(posts).map(post => (
        post.user ? post : {...post, user: username}
    )), [posts, username]);
    const shown = limit > 0 ? sorted.slice(0, limit) : sorted;
    const latestPosts = useRef(posts);
    latestPosts.current = posts;
    const removed = useRef(new Set());
    const paging = useRef(null);
    const change = next => {
        latestPosts.current = next;
        onChange(next);
    };
    const replacePost = next => change(latestPosts.current.map(item => (
        item.id === next.id ? {...item, ...next} : item
    )));
    const removePost = id => {
        removed.current.add(id);
        change(latestPosts.current.filter(item => item.id !== id));
    };
    const mergePage = items => {
        const fresh = new Map(items.filter(item => !removed.current.has(item.id)).map(item => [item.id, item]));
        const known = new Set(latestPosts.current.map(item => item.id));
        change([
            ...Array.from(fresh.values()).filter(item => !known.has(item.id)),
            ...latestPosts.current.map(item => (fresh.has(item.id) ? {...item, ...fresh.get(item.id)} : item))
        ]);
    };
    const loadPage = async state => {
        if (state.loading || state.done) return;
        state.loading = true;
        try {
            const page = await rotur.userPosts(username, {limit: STATE_PAGE, cursor: state.cursor});
            if (paging.current !== state) return;
            state.cursor = page.next_cursor;
            state.done = !page.next_cursor;
            page.items.forEach(item => state.loaded.add(item.id));
            mergePage([...page.pinned, ...page.items]);
        } catch (e) {
            state.done = true;
        } finally {
            state.loading = false;
        }
        const waiting = sortProfilePosts(latestPosts.current)[state.reach];
        if (paging.current === state && waiting && !waiting.pinned && !state.loaded.has(waiting.id)) loadPage(state);
    };
    const reach = index => {
        const state = paging.current;
        if (!state) return;
        state.reach = index;
        const post = sorted[index];
        if (post && !post.pinned && !state.loaded.has(post.id)) loadPage(state);
    };
    useEffect(() => {
        const state = {cursor: null, done: false, loading: false, loaded: new Set(), reach: 0};
        paging.current = state;
        removed.current = new Set();
        loadPage(state);
        return () => {
            paging.current = null;
        };
    }, [username]);
    const renderPost = (post, measure) => (
        <SocialPost
            key={post.id}
            initialPost={post}
            onProfile
            onChange={replacePost}
            onDelete={removePost}
            onLayoutChange={measure}
        />
    );
    return (
        <div className={styles.posts}>
            {editable && viewer ? (
                <PostComposer
                    user={viewer}
                    onPosted={post => change([post, ...latestPosts.current])}
                />
            ) : null}
            {limit > 0 ? null : (
                <SelectMenu
                    align="right"
                    compact
                    className={styles.view}
                    ariaLabel={communityText('Show posts or replies')}
                    value={view}
                    onChange={setView}
                    options={[
                        {value: 'posts', label: communityText('Posts')},
                        {value: 'replies', label: communityText('Replies')}
                    ]}
                />
            )}
            {view === 'replies' && !limit ? <ProfileReplies username={username} editable={editable} /> : null}
            {view === 'posts' && !sorted.length ? (
                <EmptyState compact icon={MessageSquare} title={communityText('No posts yet')}>
                    {editable ?
                        communityText('You have not posted anything yet.') :
                        communityText('{value1} has not posted anything yet.', {value1: username})}
                </EmptyState>
            ) : null}
            {view === 'posts' || limit > 0 ? (
                <div className={styles.list}>
                    {shown.length > VIRTUALIZATION_THRESHOLD ? (
                        <VirtualPostList posts={shown} renderPost={renderPost} onReach={reach} />
                    ) : shown.map(post => renderPost(post))}
                </div>
            ) : null}
        </div>
    );
};

ProfilePosts.propTypes = {
    posts: PropTypes.arrayOf(PropTypes.object).isRequired,
    username: PropTypes.string.isRequired,
    viewer: PropTypes.object,
    editable: PropTypes.bool,
    limit: PropTypes.number,
    onChange: PropTypes.func.isRequired
};

export default ProfilePosts;
