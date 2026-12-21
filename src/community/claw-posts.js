const POUNCE_ORIGIN = 'https://pounce.rotur.dev';
const postAudienceUrl = 'https://rotur.dev/account/profile/privacy#visibility';

const lower = value => String(value || '').toLowerCase();
const finite = value => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : null);
const viewerOf = post => (post && post.viewer && typeof post.viewer === 'object' ? post.viewer : null);

const authorName = post => String((post && (post.user || (post.author && post.author.username))) || '');

const isObject = value => Boolean(value) && typeof value === 'object';

const normalizePost = post => {
    if (!isObject(post)) return post;
    const quoted = isObject(post.quote_of) ? post.quote_of : null;
    const original = quoted || (isObject(post.original_post) ? post.original_post : null);
    const user = authorName(post);
    const next = {};
    if (user && post.user !== user) next.user = user;
    if ((quoted || post.quote_unavailable) && !post.is_repost) next.is_repost = true;
    if (original) {
        const normalized = normalizePost(original);
        if (post.original_post !== normalized) next.original_post = normalized;
        if (quoted) next.quote_of = null;
    }
    return Object.keys(next).length ? {...post, ...next} : post;
};

const postMedia = post => {
    if (Array.isArray(post.attachments) && post.attachments.length) return post.attachments;
    return post.attachment ? [post.attachment] : [];
};

const isPlainRepost = post => Boolean(post && post.is_repost) && !String(post.content || '').trim() &&
    !postMedia(post).length && !post.poll;

const postStats = (post, username) => {
    const likes = Array.isArray(post.likes) ? post.likes : null;
    const replies = Array.isArray(post.replies) ? post.replies : null;
    const viewer = viewerOf(post);
    const me = lower(username);
    const likedFromList = Boolean(me && likes && likes.some(name => lower(name) === me));
    const likeCount = finite(post.like_count) ?? (likes ? likes.length : 0);
    const dislikeCount = finite(post.dislike_count) || 0;
    return {
        likeCount,
        liked: viewer && typeof viewer.liked === 'boolean' ? viewer.liked : likedFromList,
        dislikeCount,
        disliked: viewer && typeof viewer.disliked === 'boolean' ? viewer.disliked : Boolean(post.disliked),
        score: likeCount - dislikeCount,
        replyCount: finite(post.reply_count) ?? (replies ? replies.length : 0),
        repostCount: finite(post.repost_count) || 0,
        reposted: Boolean(viewer && viewer.reposted),
        bookmarked: viewer && typeof viewer.bookmarked === 'boolean' ? viewer.bookmarked : null,
        pounceCount: finite(post.pounce_count),
        pounced: Boolean(viewer && viewer.pounced),
        views: Math.max(finite(post.view_count) || 0, Number(post.views) || 0)
    };
};

const withViewer = (post, changes) => ({...post, viewer: {...(viewerOf(post) || {}), ...changes}});

const setLiked = (post, liked, username) => {
    if (postStats(post, username).liked === liked) return post;
    const next = {...post};
    const me = lower(username);
    if (Array.isArray(post.likes) || finite(post.like_count) === null) {
        const others = (Array.isArray(post.likes) ? post.likes : []).filter(name => lower(name) !== me);
        next.likes = liked ? [...others, username] : others;
    }
    if (finite(post.like_count) !== null) next.like_count = Math.max(0, post.like_count + (liked ? 1 : -1));
    return viewerOf(post) || !next.likes ? withViewer(next, {liked}) : next;
};

const setDisliked = (post, disliked) => {
    const before = postStats(post);
    if (before.disliked === disliked) return post;
    const next = {...post, disliked, dislike_count: Math.max(0, before.dislikeCount + (disliked ? 1 : -1))};
    if (viewerOf(post)) next.viewer = {...post.viewer, disliked};
    return next;
};

const withLike = (post, liked, username) => (
    setLiked(liked ? setDisliked(post, false) : post, liked, username)
);

const withDislike = (post, disliked, username) => (
    setDisliked(disliked ? setLiked(post, false, username) : post, disliked)
);

const withRatingState = (post, {liked, disliked}, username) => (
    setLiked(setDisliked(post, disliked), liked, username)
);

const withRating = (post, result) => {
    if (!isObject(result)) return post;
    const next = {...post};
    if (Array.isArray(result.likes)) {
        if (Array.isArray(post.likes)) next.likes = result.likes;
        if (finite(post.like_count) !== null) next.like_count = result.likes.length;
    }
    if (finite(result.dislike_count) !== null) next.dislike_count = result.dislike_count;
    return next;
};

const withRepost = (post, reposted) => {
    const before = postStats(post);
    if (before.reposted === reposted) return post;
    return {
        ...withViewer(post, {reposted}),
        repost_count: Math.max(0, before.repostCount + (reposted ? 1 : -1))
    };
};

const withBookmark = (post, bookmarked) => withViewer(post, {bookmarked});

const withPounce = (post, pounced, count) => {
    const current = finite(post.pounce_count) || 0;
    const wasPounced = Boolean(viewerOf(post) && post.viewer.pounced);
    const fallback = wasPounced === pounced ? current : Math.max(0, current + (pounced ? 1 : -1));
    return {
        ...post,
        pounce_count: finite(count) ?? fallback,
        viewer: {...(viewerOf(post) || {}), pounced}
    };
};

const canPounce = post => Boolean(post) && finite(post.pounce_count) !== null && !isPlainRepost(post) &&
    !post.deleted && !post.unavailable;

const promotedBy = post => {
    if (!post) return '';
    if (typeof post.promoted_by === 'string' && post.promoted_by) return post.promoted_by;
    const reason = (Array.isArray(post.reasons) ? post.reasons : []).find(item => item && item.type === 'promoted');
    if (reason && typeof reason.by === 'string' && reason.by) return reason.by;
    return post.placement === 'promoted' ? '' : null;
};

const cleanName = value => (typeof value === 'string' ? value.trim().slice(0, 64) : '');
const positive = value => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);
const handles = names => names.map(name => `@${name}`).join(', ');

const reasonText = (reason, author, communityText) => {
    if (!reason || typeof reason.type !== 'string') return null;
    switch (reason.type) {
    case 'followed_author': return communityText('You follow {value1}', {value1: `@${author}`});
    case 'friend_author': return communityText('You and {value1} are friends', {value1: `@${author}`});
    case 'pounced_by': {
        const users = (Array.isArray(reason.users) ? reason.users : []).map(cleanName).filter(Boolean)
            .slice(0, 3);
        return users.length ?
            communityText('Pounced by {value1}', {value1: handles(users)}) :
            communityText('Pounced by people you follow');
    }
    case 'friend_replied': {
        const count = positive(reason.count);
        return count > 1 ?
            communityText('{value1} people you follow replied', {value1: count}) :
            communityText('Someone you follow replied');
    }
    case 'made_with': return cleanName(reason.app) ?
        communityText('Made with {value1}', {value1: cleanName(reason.app)}) : null;
    case 'app_match': return cleanName(reason.app) ?
        communityText('You use {value1}', {value1: cleanName(reason.app)}) : null;
    case 'group_match': return cleanName(reason.group) ?
        communityText('From {value1}, a group you are in', {value1: cleanName(reason.group)}) : null;
    case 'conversation': {
        const replies = positive(reason.replies);
        return replies ?
            communityText('{value1, plural, one {# reply so far} other {# replies so far}}', {value1: replies}) :
            communityText('People are replying');
    }
    case 'popular': return communityText('Popular right now');
    case 'new_voice': return communityText('New to claw');
    case 'fresh': return communityText('Posted recently');
    case 'recent': return communityText('From this week');
    case 'from_earlier': return communityText('From earlier on claw');
    case 'promoted': return cleanName(reason.by) ?
        communityText('Promoted by {value1}', {value1: `@${cleanName(reason.by)}`}) :
        communityText('Promoted');
    default: return null;
    }
};

const reasonLines = (reasons, author, communityText) => {
    const lines = [];
    for (const reason of Array.isArray(reasons) ? reasons : []) {
        const line = reasonText(reason, author, communityText);
        if (line && !lines.includes(line)) lines.push(line);
    }
    return lines;
};

const WHY_REASONS = new Set([
    'pounced_by', 'followed_author', 'friend_author', 'friend_replied', 'conversation', 'popular', 'made_with',
    'app_match', 'group_match', 'new_voice', 'promoted'
]);

const showsWhy = reasons => (Array.isArray(reasons) ? reasons : [])
    .some(reason => reason && WHY_REASONS.has(reason.type));

const replyContext = post => {
    if (!post || typeof post.reply_to !== 'string' || !post.reply_to) return null;
    const user = post.reply_to_user && typeof post.reply_to_user === 'object' ?
        cleanName(post.reply_to_user.username) : '';
    return {
        parentId: post.reply_to,
        rootId: typeof post.root_id === 'string' && post.root_id ? post.root_id : post.reply_to,
        user,
        selfThread: Boolean(post.self_thread)
    };
};

const pounceUrl = path => `${POUNCE_ORIGIN}${path}`;
const pouncePostLink = id => pounceUrl(`/p/${encodeURIComponent(id)}`);

const mayPromote = (post, username) => Boolean(post && username) && lower(authorName(post)) === lower(username) &&
    !post.is_repost && !post.profile_only && !replyContext(post) && !post.deleted;

export {
    POUNCE_ORIGIN,
    authorName,
    canPounce,
    isPlainRepost,
    mayPromote,
    normalizePost,
    postMedia,
    postStats,
    postAudienceUrl,
    pounceUrl,
    pouncePostLink,
    promotedBy,
    reasonLines,
    reasonText,
    replyContext,
    showsWhy,
    withBookmark,
    withDislike,
    withLike,
    withPounce,
    withRating,
    withRatingState,
    withRepost
};
