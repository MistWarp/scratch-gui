import PropTypes from 'prop-types';
import React from 'react';
import {Link, useInRouterContext} from 'react-router-dom';
import {ListChecks} from 'lucide-react';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import {postMedia} from '../claw-posts.js';
import {postUrl, timestampMs} from '../following-feed.js';
import {timeAgo} from '../format.js';
import Avatar from './Avatar.jsx';
import PostAttachment from './PostAttachment.jsx';
import RichText from './RichText.jsx';
import UserLink from './UserLink.jsx';
import styles from './QuotedPost.module.css';

const QuotedPost = ({post, compact = false, onLayoutChange}) => {
    const {text} = useCommunityText();
    const inRouter = useInRouterContext();
    if (!post || !post.id || !post.user || post.deleted || post.unavailable) {
        return <p className={styles.missing}>{text('This post is not available.')}</p>;
    }
    const when = timestampMs(post.timestamp);
    const content = String(post.content || '').trim();
    const media = compact ? [] : postMedia(post);
    const time = when ? <time dateTime={new Date(when).toISOString()}>{timeAgo(when)}</time> : null;
    return (
        <blockquote className={styles.quote}>
            <header>
                <Avatar username={post.user} size={20} />
                <UserLink className={styles.name} username={post.user}>{post.user}</UserLink>
                {inRouter && !compact ? (
                    <Link className={styles.open} to={postUrl(post.id)}>{time || text('Open post')}</Link>
                ) : <span className={styles.open}>{time}</span>}
            </header>
            {content ? <div className={styles.content}><RichText text={content} /></div> : null}
            {media.length ? (
                <div className={styles.media} data-count={media.length}>
                    {media.map(url => <PostAttachment key={url} url={url} onPreviewChange={onLayoutChange} />)}
                </div>
            ) : null}
            {post.poll ? (
                <p className={styles.poll}>
                    <ListChecks size={14} aria-hidden="true" />
                    {(post.poll.options || []).map(option => option.text).join(', ')}
                </p>
            ) : null}
        </blockquote>
    );
};

QuotedPost.propTypes = {
    post: PropTypes.object,
    compact: PropTypes.bool,
    onLayoutChange: PropTypes.func
};

export default QuotedPost;
