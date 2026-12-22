import {isPlainRepost, postMedia} from './claw-posts.js';
import {timestampMs} from './following-feed.js';

const MISTWARP_ACCOUNT = 'MistWarp';
const HOME_POSTS = 3;

const showable = post => Boolean(post && post.id) && !post.deleted && !post.unavailable && !post.reply_to &&
    !isPlainRepost(post);

const homePosts = (page, limit = HOME_POSTS) => {
    const seen = new Set();
    const pinned = (page && Array.isArray(page.pinned) ? page.pinned : []).map(post => ({...post, pinned: true}));
    const latest = (page && Array.isArray(page.items) ? page.items : [])
        .slice()
        .sort((left, right) => timestampMs(right.timestamp) - timestampMs(left.timestamp));
    return [...pinned, ...latest]
        .filter(post => showable(post) && !seen.has(post.id) && Boolean(seen.add(post.id)))
        .slice(0, limit);
};

const postSummary = post => ({
    text: String(post.content || '').replace(/\s+/g, ' ')
        .trim(),
    poll: Boolean(post.poll),
    media: postMedia(post).length > 0
});

export {MISTWARP_ACCOUNT, postSummary, homePosts};
