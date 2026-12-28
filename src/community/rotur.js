import {avatarUrl, bannerUrl, ROTUR_APP_ID} from '../modules/rotur-profile';
import {readSession} from '../lib/rotur/oauth.js';
import {getRoturToken, getState} from '../lib/rotur/identity.js';
import {ensureScopes, isLoggedIn, loadRotur} from '../lib/rotur/client.js';
import {responseMessage} from './api-errors.js';
import {formatCommunityMessage} from './locale.js';

const ROTUR_API = 'https://api.rotur.dev';
const roturToken = () => getRoturToken();

const roturError = (response, data) => {
    const error = new Error(responseMessage(response.status, data && data.error));
    error.status = response.status;
    if (data && typeof data.code === 'string') error.code = data.code;
    if (data && typeof data === 'object') error.data = data;
    return error;
};

const get = async (path, params = {}, {optionalAuth = false} = {}) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== null && typeof value !== 'undefined') {
            query.set(key, String(value));
        }
    }
    const token = roturToken();
    const search = query.toString();
    const url = `${ROTUR_API}${path}${search ? `?${search}` : ''}`;
    let response = await fetch(url, {headers: token ? {Authorization: `Bearer ${token}`} : {}});
    if (optionalAuth && token && response.status === 401) response = await fetch(url);
    let data = null;
    try {
        data = await response.json();
    } catch (e) {
        data = null;
    }
    if (!response.ok || (data && data.error)) throw roturError(response, data);
    return data;
};

const CACHE_TTL = 30000;
const CACHE_MAX_ENTRIES = 200;
const cache = new Map();
const cacheKey = (path, params) => `${path}|${JSON.stringify(params)}|${roturToken() || ''}`;

const mutate = async (path, {method = 'POST', params = {}, body, scopes = [], actingAs = null} = {}) => {
    if (scopes.length && !(await ensureScopes(scopes, {prompt: true}))) {
        throw new Error(formatCommunityMessage('MistWarp needs your permission on Rotur to do this.'));
    }
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value !== null && typeof value !== 'undefined') query.set(key, String(value));
    });
    const token = roturToken();
    if (!token) throw new Error(formatCommunityMessage('Sign in to continue'));
    if (actingAs !== null) {
        const session = readSession();
        const {status, user} = getState();
        const expected = (actingAs || '').toLowerCase();
        if (!expected || status !== 'ready' || !user || user.username.toLowerCase() !== expected ||
            (session && (session.accessToken !== token || session.username?.toLowerCase() !== expected))) {
            throw new Error(formatCommunityMessage('Your Rotur account changed. Reload the profile and try again.'));
        }
    }
    const response = await fetch(`${ROTUR_API}${path}${query.toString() ? `?${query}` : ''}`, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            ...(typeof body === 'undefined' ? {} : {'Content-Type': 'application/json'})
        },
        ...(typeof body === 'undefined' ? {} : {body: JSON.stringify(body)})
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || (data && data.error)) throw roturError(response, data);
    cache.clear();
    return data;
};

const pruneCache = () => {
    const now = Date.now();
    for (const [key, entry] of cache) {
        if (!entry.promise && now - entry.time >= CACHE_TTL) cache.delete(key);
    }
    while (cache.size > CACHE_MAX_ENTRIES) {
        const oldestResolved = Array.from(cache).find(([, entry]) => !entry.promise);
        if (!oldestResolved) break;
        cache.delete(oldestResolved[0]);
    }
};

const cachedGet = (path, params = {}) => {
    const key = cacheKey(path, params);
    const hit = cache.get(key);
    if (hit) {
        cache.delete(key);
        cache.set(key, hit);
        if (hit.promise) return hit.promise;
        if (Date.now() - hit.time < CACHE_TTL) return Promise.resolve(hit.data);
    }
    pruneCache();
    const promise = get(path, params).then(data => {
        if (data === null || typeof data === 'undefined') cache.delete(key);
        else cache.set(key, {time: Date.now(), data});
        pruneCache();
        return data;
    }, err => {
        cache.delete(key);
        throw err;
    });
    cache.set(key, {promise});
    return promise;
};

const getProfile = (username, {includePosts = false} = {}) => {
    const canonicalUsername = String(username || '').trim().toLowerCase();
    if (canonicalUsername.includes('~')) return Promise.reject(roturError({status: 404}, null));
    const path = `/profile/${encodeURIComponent(canonicalUsername)}`;
    const params = {include_posts: includePosts ? '1' : '0', app: ROTUR_APP_ID};
    const plainKey = includePosts && cacheKey(path, {...params, include_posts: '0'});
    return cachedGet(path, params).then(data => {
        if (plainKey && data) {
            cache.set(plainKey, {time: Date.now(), data});
            pruneCache();
        }
        return data;
    });
};

const avatar = (username, size = 128, radius = 0) => avatarUrl(username || '', size, radius);

const banner = username => bannerUrl(username || '');

const getStatus = username => (String(username).includes('~') ?
    Promise.resolve(null) : cachedGet('/status/get', {name: username, app: ROTUR_APP_ID}));

const followerLeaderboard = async (max = 15) => {
    const users = await cachedGet('/stats/followers', {max});
    return Promise.all(users.map(async user => {
        try {
            const profile = await getProfile(user.username);
            return {...user, index: profile.index, status: profile.status || null};
        } catch (e) {
            return user;
        }
    }));
};

const authenticatedAction = async (scopes, action) => {
    await ensureScopes(scopes);
    if (!isLoggedIn()) throw new Error(formatCommunityMessage('Sign in to continue'));
    const client = await loadRotur();
    if (!client.loggedIn) throw new Error(formatCommunityMessage('Sign in to continue'));
    const result = await action(client);
    cache.clear();
    return result;
};

const clickAction = async (scopes, action) => {
    if (!roturToken()) throw new Error(formatCommunityMessage('Sign in to continue'));
    if (!(await ensureScopes(scopes, {prompt: true}))) {
        throw new Error(formatCommunityMessage('MistWarp needs your permission on Rotur to do this.'));
    }
    return authenticatedAction([], action);
};

const postBody = (content, options, madeWith) => {
    const body = {content, os: 'MistWarp'};
    if (madeWith) body.made_with = madeWith;
    if (options.attachment) body.attachment = options.attachment;
    if (options.attachments) body.attachments = options.attachments.join(',');
    if (options.profileOnly) body.profile_only = '1';
    if (options.poll) body.poll = options.poll;
    if (options.scheduledFor) body.scheduled_for = options.scheduledFor;
    if (options.quoteOf) body.quote_of = options.quoteOf;
    return body;
};

const missingEndpoints = new Set();

const routeMissing = error => Boolean(error) && (
    ((error.status === 404 || error.status === 405) && (!error.code || error.code === 'not_found')) ||
    error.status === 501 || error.code === 'not_available'
);

const optionalEndpoint = async (name, request) => {
    if (missingEndpoints.has(name)) return null;
    try {
        return await request();
    } catch (error) {
        if (routeMissing(error)) {
            missingEndpoints.add(name);
            return null;
        }
        throw error;
    }
};

const asPage = data => (data && Array.isArray(data.items) ? {
    ...data,
    items: data.items.filter(item => item && item.id),
    next_cursor: typeof data.next_cursor === 'string' && data.next_cursor ? data.next_cursor : null
} : null);

const asList = data => (Array.isArray(data) ? data : ((data && Array.isArray(data.items)) ? data.items : []));

const postPath = (id, rest = '') => `/v2/posts/${encodeURIComponent(id)}${rest}`;

const forYou = ({cursor, limit = 20} = {}) => optionalEndpoint('for-you', async () => {
    const page = asPage(await get('/v2/feed/for-you', {cursor: cursor || null, limit: cursor ? null : limit}, {
        optionalAuth: true
    }));
    if (!page) {
        missingEndpoints.add('for-you');
        return null;
    }
    return {...page, personalised: Boolean(page.personalised)};
});

const thread = (id, {sort = 'relevant', limit = 20} = {}) => optionalEndpoint('thread', async () => {
    const data = await get(postPath(id, '/thread'), {sort, limit}, {optionalAuth: true});
    if (!data || !data.post || !data.post.id) {
        missingEndpoints.add('thread');
        return null;
    }
    return {
        ancestors: Array.isArray(data.ancestors) ? data.ancestors.filter(item => item && item.id) : [],
        post: data.post,
        replies: asPage(data.replies) || {items: [], next_cursor: null},
        sort: data.sort || sort
    };
});

const threadReplies = (id, {sort = 'relevant', cursor, limit = 20} = {}) => get(postPath(id, '/replies'), {
    sort, cursor: cursor || '', limit
}, {optionalAuth: true}).then(data => asPage(data) || {items: [], next_cursor: null});

const FEED_PAGE = 20;
const emptyPage = () => ({items: [], next_cursor: null});

const feedPage = (path, {cursor, limit = FEED_PAGE} = {}, {optionalAuth = true} = {}) => get(path, {
    shape: 'v2', limit, cursor: cursor || null
}, {optionalAuth}).then(data => asPage(data) || emptyPage());

const viewerFeed = async (path, {prompt = false, ...options} = {}) => {
    if (!(await ensureScopes(['posts:view'], {prompt}))) {
        throw new Error(formatCommunityMessage('MistWarp needs your permission on Rotur to do this.'));
    }
    return feedPage(path, options, {optionalAuth: false});
};

const userPath = (username, rest) => `/v2/users/${encodeURIComponent(username)}${rest}`;

const userPosts = async (username, options) => {
    const page = await feedPage(userPath(username, '/posts'), options);
    return {...page, pinned: Array.isArray(page.pinned) ? page.pinned.filter(item => item && item.id) : []};
};

const forYouChoice = (path, on) => mutate(path, {method: on ? 'PUT' : 'DELETE', scopes: ['posts:like']});

const pounceAllowance = () => (roturToken() ? optionalEndpoint('pounces', async () => {
    const data = await get('/v2/me/pounces');
    return data && typeof data.left === 'number' ? data : null;
}) : Promise.resolve(null));

const setPounce = (id, pounced) => mutate(postPath(id, '/pounce'), {
    method: pounced ? 'PUT' : 'DELETE',
    scopes: ['posts:like']
});

const reportImpressions = async (impressions, {keepalive = false} = {}) => {
    const token = roturToken();
    if (!token || missingEndpoints.has('impressions')) return null;
    const response = await fetch(`${ROTUR_API}/v2/impressions`, {
        method: 'POST',
        keepalive,
        headers: {'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json'},
        body: JSON.stringify({impressions})
    });
    const data = await response.json().catch(() => null);
    if (response.ok) return data;
    const error = roturError(response, data);
    if (routeMissing(error) || error.status === 403) missingEndpoints.add('impressions');
    throw error;
};

const sameUser = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
const namesIn = list => (Array.isArray(list) ? list : []).map(entry => (
    entry && typeof entry === 'object' ? entry.username || entry.name : entry
));

const friendState = async (username, {prompt = false} = {}) => {
    if (!roturToken()) return null;
    if (!(await ensureScopes(['friends:view'], {prompt}))) return null;
    if (!isLoggedIn()) return null;
    const client = await loadRotur();
    if (!client.loggedIn) return null;
    const [list, incoming, outgoing] = await Promise.all([
        client.friends.list(),
        client.friends.requests(),
        client.friends.outgoing()
    ]);
    if (namesIn(list && list.friends).some(name => sameUser(name, username))) return 'friends';
    if (namesIn(incoming).some(name => sameUser(name, username))) return 'incoming';
    if (namesIn(outgoing).some(name => sameUser(name, username))) return 'outgoing';
    return 'none';
};

const rotur = {
    avatar,
    banner,
    profile: getProfile,
    profileComments: (username, cursor) => get(`/v2/users/${encodeURIComponent(username)}/comments`, {cursor}),
    commentPermission: prompt => ensureScopes(['profile:comments'], {prompt}),
    postProfileComment: (actingAs, username, text, parent) =>
        mutate(`/v2/users/${encodeURIComponent(username)}/comments`, {actingAs, body: {text, parent}}),
    editProfileComment: (actingAs, id, text) =>
        mutate(`/v2/profile-comments/${encodeURIComponent(id)}`, {actingAs, method: 'PUT', body: {text}}),
    deleteProfileComment: (actingAs, id) =>
        mutate(`/v2/profile-comments/${encodeURIComponent(id)}`, {actingAs, method: 'DELETE'}),
    reportProfileComment: (actingAs, id, reason) => mutate('/v2/reports', {
        actingAs,
        scopes: ['reports:create'],
        body: {target_type: 'profile_comment', target_id: id, reason}
    }),
    follow: username => {
        cache.clear();
        return get('/follow', {username}).then(data => {
            cache.clear();
            return data;
        });
    },
    unfollow: username => {
        cache.clear();
        return get('/unfollow', {username}).then(data => {
            cache.clear();
            return data;
        });
    },
    // The only follow list Rotur gives out: the signed-in account's own following.
    myFollowing: () => cachedGet('/v2/me/following'),
    badgePreferences: () => authenticatedAction(
        ['account:view'],
        () => get('/v2/me/badges/preferences', {app: ROTUR_APP_ID})
    ),
    updateBadgePreferences: preferences => authenticatedAction(
        ['account:profile'],
        () => mutate('/v2/me/badges/preferences', {method: 'PUT', params: {app: ROTUR_APP_ID}, body: preferences})
    ),
    createProfilePost: content => authenticatedAction(
        ['posts:create'],
        client => client.posts.create(content, {profileOnly: true, os: 'MistWarp'})
    ),
    createPost: (content, {madeWith, ...options} = {}) => (madeWith || options.quoteOf ?
        mutate('/v2/posts', {method: 'POST', body: postBody(content, options, madeWith), scopes: ['posts:create']}) :
        authenticatedAction(['posts:create'], client => client.posts.create(content, {...options, os: 'MistWarp'}))),
    post: id => get(postPath(id), {}, {optionalAuth: true}),
    forYou,
    followingPosts: options => viewerFeed('/v2/feed/following', options),
    latestPosts: options => feedPage('/v2/posts', options),
    savedPosts: options => viewerFeed('/v2/me/bookmarks', options),
    userPosts,
    userReplies: (username, options) => feedPage(userPath(username, '/replies'), options),
    thread,
    threadReplies,
    pounceAllowance,
    pounce: id => setPounce(id, true),
    unpounce: id => setPounce(id, false),
    reportImpressions,
    viewPost: id => authenticatedAction([], client => client.posts.view(id)),
    likePost: id => mutate(`/v2/posts/${encodeURIComponent(id)}/like`, {
        method: 'PUT',
        params: {rating: 1},
        scopes: ['posts:like']
    }),
    unlikePost: id => mutate(`/v2/posts/${encodeURIComponent(id)}/like`, {
        method: 'DELETE',
        params: {rating: 0},
        scopes: ['posts:like']
    }),
    dislikePost: id => mutate(postPath(id, '/dislike'), {method: 'PUT', scopes: ['posts:like']}),
    undislikePost: id => mutate(postPath(id, '/dislike'), {method: 'DELETE', scopes: ['posts:like']}),
    replyToPost: (id, content, {madeWith, ...options} = {}) => mutate(postPath(id, '/replies'), {
        body: postBody(content, options, madeWith),
        scopes: ['posts:reply']
    }),
    repost: id => mutate(postPath(id, '/repost'), {scopes: ['posts:repost']}),
    unrepost: id => mutate(postPath(id, '/repost'), {method: 'DELETE', scopes: ['posts:repost']}),
    setNotInterested: (id, on) => forYouChoice(`/v2/me/claw/not-interested/${encodeURIComponent(id)}`, on),
    setShowFewer: (username, on) => forYouChoice(`/v2/me/claw/show-fewer/${encodeURIComponent(username)}`, on),
    editPost: (id, content) => authenticatedAction(
        ['posts:manage'],
        client => client.posts.edit(id, content)
    ),
    pinPost: id => authenticatedAction(['posts:manage'], client => client.posts.pin(id)),
    unpinPost: id => authenticatedAction(['posts:manage'], client => client.posts.unpin(id)),
    bookmarkPost: id => clickAction(['posts:bookmark'], client => client.posts.bookmark(id)),
    unbookmarkPost: id => clickAction(['posts:bookmark'], client => client.posts.unbookmark(id)),
    bookmarks: () => authenticatedAction([], client => client.posts.bookmarks()),
    scheduledPosts: () => authenticatedAction([], client => client.posts.scheduled()),
    topPosts: (limit = 50, hours = 24) => get('/v2/posts/top', {limit, time_period: hours}, {
        optionalAuth: true
    }).then(asList),
    searchPosts: (query, limit = 20) => get('/v2/posts/search', {q: query, limit}, {optionalAuth: true}).then(asList),
    votePost: (id, option) => clickAction(['posts:vote'], client => client.posts.vote(id, option)),
    reportPost: (type, id, reason) => clickAction(
        ['reports:create'],
        client => client.reports.submit(type, id, reason)
    ),
    blockedUsers: () => authenticatedAction(['blocked:view'], client => client.me.blocked()),
    blockUser: username => authenticatedAction(
        ['blocked:manage'],
        client => client.me.block(username)
    ),
    unblockUser: username => authenticatedAction(
        ['blocked:manage'],
        client => client.me.unblock(username)
    ),
    deletePost: id => authenticatedAction(['posts:delete'], client => client.posts.delete(id)),
    status: getStatus,
    followerLeaderboard,
    friendState,
    requestFriend: username => clickAction(['friends:request'], client => client.friends.request(username)),
    acceptFriend: username => clickAction(['friends:accept'], client => client.friends.accept(username)),
    declineFriend: username => clickAction(['friends:accept'], client => client.friends.reject(username)),
    cancelFriendRequest: username => clickAction(['friends:cancel'], client => client.friends.cancel(username)),
    removeFriend: username => clickAction(['friends:remove'], client => client.friends.remove(username))
};

export default rotur;
