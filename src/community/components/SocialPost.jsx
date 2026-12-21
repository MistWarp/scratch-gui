import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import PropTypes from 'prop-types';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {
    Bookmark, Check, Copy, CornerDownRight, Edit3, Eye, EyeOff, Flag, Heart, Megaphone, MessageCircle,
    MoreHorizontal, PawPrint, PenSquare, Pin, Repeat2, ShieldOff, ThumbsDown, Trash2, UserMinus
} from 'lucide-react';
import api from '../api';
import rotur from '../rotur.js';
import {compactCount, formatDateTime, sameUser, timeAgo} from '../format.js';
import copyText from '../copy-text.js';
import {postUrl, timestampMs} from '../following-feed.js';
import {madeWithProject} from '../claw-links.js';
import {
    canPounce, isPlainRepost, mayPromote, normalizePost, postMedia, postStats, pouncePostLink, promotedBy,
    replyContext, withBookmark, withDislike, withLike, withRating, withRatingState, withRepost
} from '../claw-posts.js';
import {useImpression} from '../impressions.js';
import {useUser} from '../UserContext.jsx';
import Avatar from './Avatar.jsx';
import Button from './ui/Button.jsx';
import ConfirmModal from './ui/ConfirmModal.jsx';
import {Dropdown, DropdownItem} from './ui/Dropdown.jsx';
import EmptyState from './ui/EmptyState.jsx';
import IconButton from './ui/IconButton.jsx';
import Modal from './ui/Modal.jsx';
import Notice from './ui/Notice.jsx';
import PostAttachment from './PostAttachment.jsx';
import PostComposer from './PostComposer.jsx';
import PostProjectCard from './PostProjectCard.jsx';
import PostReasons from './PostReasons.jsx';
import PounceButton from './PounceButton.jsx';
import QuotedPost from './QuotedPost.jsx';
import RichText from './RichText.jsx';
import UserLink from './UserLink.jsx';
import styles from './SocialPost.module.css';

const Poll = ({poll, onVote}) => {
    const {text: communityText} = useCommunityText();
    const [busy, setBusy] = useState(false);
    const voted = Number.isInteger(poll.voted) ? poll.voted : null;
    const total = Number(poll.total) || 0;
    const vote = async option => {
        if (busy || voted !== null) return;
        setBusy(true);
        try {
            await onVote(option);
        } finally {
            setBusy(false);
        }
    };
    return (
        <div className={styles.poll}>
            {(poll.options || []).map((option, index) => {
                const percentage = total ? Math.round((Number(option.count) || 0) / total * 100) : 0;
                return voted !== null ? (
                    <div className={styles.pollResult} key={`${option.text}-${index}`}>
                        <span className={styles.pollBar} style={{width: `${percentage}%`}} />
                        <span>{voted === index ? <Check size={13} /> : null}{option.text}</span>
                        <strong>{percentage}%</strong>
                    </div>
                ) : (
                    <button type="button" key={`${option.text}-${index}`} disabled={busy} onClick={() => vote(index)}>
                        {option.text}
                    </button>
                );
            })}
            <small>{total === 1 ? communityText('1 vote') : communityText('{value1} votes', {value1: total})}</small>
        </div>
    );
};

Poll.propTypes = {
    poll: PropTypes.object.isRequired,
    onVote: PropTypes.func.isRequired
};

const PostCard = ({
    initialPost, repost, detail = false, hideReplies = false, showReplyContext = true, onProfile = false, onChange,
    onDelete, onLayoutChange, onRepostPin
}) => {
    const {text: communityText} = useCommunityText();
    const {user, login} = useUser();
    const navigate = useNavigate();
    const [post, setPost] = useState(initialPost);
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [reply, setReply] = useState('');
    const [editing, setEditing] = useState(false);
    const [editText, setEditText] = useState(initialPost.content || '');
    const [savedElsewhere, setSavedElsewhere] = useState(false);
    const [quoting, setQuoting] = useState(false);
    const [dismissed, setDismissed] = useState('');
    const [blocked, setBlocked] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [reportTarget, setReportTarget] = useState(null);
    const [reportReason, setReportReason] = useState('');
    const deleteInFlight = useRef(false);
    const articleRef = useRef(null);
    const mine = Boolean(user && sameUser(String(user.username), String(post.user)));
    const myRepost = Boolean(repost && user && sameUser(String(user.username), String(repost.user)));
    const stats = postStats(post, user && user.username);
    const {liked, disliked} = stats;
    const reposted = stats.reposted || myRepost;
    const saved = stats.bookmarked === null ? savedElsewhere : stats.bookmarked;
    const replies = Array.isArray(post.replies) ? post.replies : [];
    const context = showReplyContext ? replyContext(post) : null;
    const pouncedBy = (Array.isArray(post.pounced_by) ? post.pounced_by : [])
        .filter(name => typeof name === 'string' && name).slice(0, 3);
    const media = postMedia(post);

    const latest = useRef(post);
    const update = change => {
        latest.current = change(latest.current);
        setPost(latest.current);
        if (onChange) onChange(latest.current);
    };
    const run = async (name, action) => {
        if (!user) {
            login();
            return null;
        }
        setBusy(name);
        setError('');
        setNotice('');
        try {
            return await action();
        } catch (cause) {
            setError(cause.message || communityText('Could not update this post.'));
            return null;
        } finally {
            setBusy('');
        }
    };

    useEffect(() => {
        latest.current = initialPost;
        setPost(initialPost);
        setEditText(initialPost.content || '');
    }, [initialPost]);

    const laidOut = useRef(false);
    useEffect(() => {
        if (!laidOut.current) {
            laidOut.current = true;
            return;
        }
        if (onLayoutChange) onLayoutChange();
    }, [editing, notice, error, post.content, post.poll, post.pinned, post.edited_at, pouncedBy.length, dismissed]);

    useImpression(articleRef, post.impression);

    useEffect(() => {
        if (!user || !detail) return;
        let active = true;
        const savedKnown = postStats(post).bookmarked !== null;
        Promise.allSettled([
            savedKnown ? null : rotur.bookmarks(), rotur.blockedUsers()
        ]).then(([bookmarks, blocks]) => {
            if (!active) return;
            if (!savedKnown && bookmarks.status === 'fulfilled') {
                setSavedElsewhere((bookmarks.value || []).some(item => item.id === post.id));
            }
            if (blocks.status === 'fulfilled') {
                const blockedNames = Array.isArray(blocks.value) ?
                    blocks.value :
                    (blocks.value && blocks.value.blocked) || [];
                setBlocked(blockedNames.some(name => (
                    String(name).toLowerCase() === String(post.user).toLowerCase()
                )));
            }
        });
        return () => {
            active = false;
        };
    }, [detail, post.id, post.user, user && user.username]);

    const rate = (change, send) => run('like', async () => {
        update(change);
        try {
            const result = await send();
            update(current => withRating(current, result));
        } catch (cause) {
            update(current => withRatingState(current, {liked, disliked}, user.username));
            throw cause;
        }
    });
    const toggleLike = () => rate(current => withLike(current, !liked, user.username), async () => {
        const result = liked ? await rotur.unlikePost(post.id) : await rotur.likePost(post.id);
        api.checkPostMilestones(post.id).catch(() => {});
        return result;
    });
    const toggleDislike = () => rate(current => withDislike(current, !disliked, user.username), () => (
        disliked ? rotur.undislikePost(post.id) : rotur.dislikePost(post.id)
    ));
    const toggleRepost = () => run('repost', async () => {
        if (reposted) {
            try {
                await rotur.unrepost(post.id);
            } catch (cause) {
                if (cause.code !== 'repost_not_found') throw cause;
            }
            update(current => withRepost(current, false));
            if (myRepost && onDelete) onDelete(repost.id);
            else setNotice(communityText('Repost removed.'));
            return;
        }
        try {
            await rotur.repost(post.id);
        } catch (cause) {
            if (cause.code !== 'already_reposted') throw cause;
        }
        update(current => withRepost(current, true));
        setNotice(communityText('Reposted to your profile.'));
    });
    const hide = kind => run('hide', async () => {
        if (kind === 'post') await rotur.setNotInterested(post.id, true);
        else await rotur.setShowFewer(post.user, true);
        setDismissed(kind);
    });
    const undoHide = () => run('hide', async () => {
        if (dismissed === 'post') await rotur.setNotInterested(post.id, false);
        else await rotur.setShowFewer(post.user, false);
        setDismissed('');
    });
    const sendReply = event => {
        event.preventDefault();
        const content = reply.trim();
        if (!content) return;
        run('reply', async () => {
            const created = await rotur.replyToPost(post.id, content);
            update(current => ({
                ...current,
                replies: [...(current.replies || []), {...created, user: created.user || user.username}],
                reply_count: postStats(current).replyCount + 1
            }));
            setReply('');
        });
    };
    const saveEdit = event => {
        event.preventDefault();
        const content = editText.trim();
        if (!content) return;
        run('edit', async () => {
            const result = await rotur.editPost(post.id, content);
            update(current => ({...current, content, edited_at: result.edited_at || Date.now()}));
            setEditing(false);
        });
    };
    const toggleSaved = () => run('save', async () => {
        if (saved) await rotur.unbookmarkPost(post.id);
        else await rotur.bookmarkPost(post.id);
        setSavedElsewhere(!saved);
        update(current => withBookmark(current, !saved));
        setNotice(saved ? communityText('Removed from saved posts.') : communityText('Post saved.'));
    });
    const copyLink = async () => {
        try {
            await copyText(`${window.location.origin}${postUrl(post.id)}`);
            setNotice(communityText('Link copied.'));
        } catch (_) {
            setError(communityText('Could not copy the link.'));
        }
    };
    const deletePost = () => {
        if (deleteInFlight.current) return null;
        deleteInFlight.current = true;
        return run('delete', async () => {
            await rotur.deletePost(post.id);
            setConfirmDelete(false);
            if (onDelete) onDelete(post.id);
            else navigate(`/users/${encodeURIComponent(post.user)}`);
        }).finally(() => {
            deleteInFlight.current = false;
        });
    };
    const pinTarget = myRepost ? repost : post;
    const canPin = myRepost ? Boolean(onRepostPin) : mine;
    const togglePin = () => run('pin', async () => {
        if (pinTarget.pinned) await rotur.unpinPost(pinTarget.id);
        else await rotur.pinPost(pinTarget.id);
        if (myRepost) onRepostPin(!pinTarget.pinned);
        else update(current => ({...current, pinned: !post.pinned}));
        setNotice(pinTarget.pinned ? communityText('Unpinned.') : communityText('Pinned to your profile.'));
    });
    const reportingReply = Boolean(reportTarget && reportTarget.type === 'reply');
    const when = timestampMs(post.timestamp);
    const project = post.is_repost ? null : madeWithProject(post);
    const views = stats.views;
    const promotable = mayPromote(post, user && user.username);
    const viewsText = views === 1 ? communityText('1 view') : communityText('{value1} views', {value1: views});
    const promoter = detail ? null : promotedBy(post);
    const pinnedHere = Boolean(onProfile && !detail && (repost ? repost.pinned : post.pinned));
    const forYouPost = Boolean(user && !mine && !detail && Array.isArray(post.reasons) && post.reasons.length);
    const from = typeof post.from === 'string' ? post.from : '';
    const text = String(post.content || '').trim();
    const toggleBlock = () => run('block', async () => {
        if (blocked) await rotur.unblockUser(post.user);
        else await rotur.blockUser(post.user);
        setBlocked(!blocked);
        setNotice(blocked ?
            communityText('Unblocked {value1}.', {value1: post.user}) :
            communityText('Blocked {value1}.', {value1: post.user}));
    });

    if (dismissed) {
        return (
            <article className={styles.dismissed} ref={articleRef} role="status">
                <span>
                    {dismissed === 'post' ?
                        communityText('You won\'t see this post in For You.') :
                        communityText('You\'ll see fewer posts from {value1}.', {value1: `@${post.user}`})}
                </span>
                <Button autoFocus busy={busy === 'hide'} onClick={undoHide}>{communityText('Undo')}</Button>
                {error ? <Notice variant="error" className={styles.message}>{error}</Notice> : null}
            </article>
        );
    }

    return (
        <article className={detail ? styles.detail : styles.card} ref={articleRef}>
            {quoting && user ? (
                <Modal
                    icon={PenSquare}
                    title={communityText('Quote post')}
                    onClose={() => setQuoting(false)}
                >
                    <PostComposer
                        bare
                        user={user}
                        quote={post}
                        onPosted={() => {
                            setQuoting(false);
                            setNotice(communityText('Quote posted.'));
                        }}
                    />
                </Modal>
            ) : null}
            {confirmDelete ? (
                <ConfirmModal
                    destructive
                    icon={Trash2}
                    title={communityText('Delete post?')}
                    confirmLabel={communityText('Delete post')}
                    busy={busy === 'delete'}
                    onConfirm={deletePost}
                    onCancel={() => setConfirmDelete(false)}
                >
                    {communityText('This permanently deletes the post.')}
                </ConfirmModal>
            ) : null}
            {reportTarget ? (
                <Modal
                    icon={Flag}
                    title={reportingReply ? communityText('Report reply') : communityText('Report post')}
                    onClose={() => setReportTarget(null)}
                    actions={<>
                        <Button onClick={() => setReportTarget(null)}>{communityText('Cancel')}</Button>
                        <Button
                            variant="danger" disabled={!reportReason.trim()} busy={busy === 'report'} onClick={() => (
                                run('report', async () => {
                                    await rotur.reportPost(
                                        reportTarget.type,
                                        reportTarget.id,
                                        reportReason.trim()
                                    );
                                    setReportTarget(null);
                                    setReportReason('');
                                    setNotice(communityText('Report submitted.'));
                                })
                            )}
                        >{communityText('Submit report')}</Button>
                    </>}
                >
                    <textarea
                        className={styles.reportInput}
                        value={reportReason}
                        maxLength={1000}
                        placeholder={reportingReply ?
                            communityText('What is wrong with this reply?') :
                            communityText('What is wrong with this post?')}
                        onChange={event => setReportReason(event.target.value)}
                    />
                </Modal>
            ) : null}
            {promoter === null ? null : (
                <p className={styles.social}>
                    <Megaphone size={13} aria-hidden="true" />
                    <span>
                        {promoter ?
                            communityText('Promoted by {value1}', {value1: `@${promoter}`}) :
                            communityText('Promoted')}
                    </span>
                </p>
            )}
            {pinnedHere ? (
                <p className={styles.social}>
                    <Pin size={13} aria-hidden="true" />
                    <span>{communityText('Pinned')}</span>
                </p>
            ) : null}
            {repost ? (
                <p className={styles.social}>
                    <Repeat2 size={13} aria-hidden="true" />
                    <span>
                        <UserLink username={repost.user}>
                            {myRepost ?
                                communityText('You reposted') :
                                communityText('{value1} reposted', {value1: repost.user})}
                        </UserLink>
                    </span>
                </p>
            ) : null}
            {pouncedBy.length ? (
                <p className={styles.social}>
                    <PawPrint size={13} aria-hidden="true" />
                    <span>
                        {communityText('Pounced by {value1}', {value1: pouncedBy.map(name => `@${name}`).join(', ')})}
                    </span>
                </p>
            ) : null}
            <UserLink className={styles.avatar} username={post.user}>
                <Avatar username={post.user} size={40} />
            </UserLink>
            <div className={styles.body}>
                <header>
                    <div className={styles.who}>
                        <UserLink className={styles.name} username={post.user}>{post.user}</UserLink>
                        {when && !detail ? (
                            <React.Fragment>
                                <span className={styles.dot} aria-hidden="true">·</span>
                                <Link className={styles.timeLink} to={postUrl(post.id)}>
                                    <time dateTime={new Date(when).toISOString()}>{timeAgo(when)}</time>
                                </Link>
                            </React.Fragment>
                        ) : null}
                        {post.edited_at ? <span className={styles.edited}>{communityText('edited')}</span> : null}
                    </div>
                    {detail ? null : <PostReasons post={post} />}
                    <Dropdown
                        portal
                        className={styles.more}
                        renderTrigger={({open, toggle}) => (
                            <IconButton
                                label={communityText('Post actions')}
                                aria-expanded={open}
                                aria-haspopup="menu"
                                onClick={toggle}
                            >
                                <MoreHorizontal size={17} />
                            </IconButton>
                        )}
                    >
                        {({close}) => (
                            <React.Fragment>
                                <DropdownItem
                                    onClick={() => {
                                        close();
                                        copyLink();
                                    }}
                                ><Copy size={15} />{communityText('Copy link')}</DropdownItem>
                                <DropdownItem
                                    onClick={() => {
                                        close();
                                        toggleSaved();
                                    }}
                                >
                                    <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />
                                    {saved ? communityText('Remove from saved posts') : communityText('Save post')}
                                </DropdownItem>
                                {forYouPost ? (
                                    <DropdownItem
                                        onClick={() => {
                                            close();
                                            hide('post');
                                        }}
                                    ><EyeOff size={15} />{communityText('Not interested in this post')}</DropdownItem>
                                ) : null}
                                {forYouPost && promoter === null ? (
                                    <DropdownItem
                                        onClick={() => {
                                            close();
                                            hide('author');
                                        }}
                                    >
                                        <UserMinus size={15} />
                                        {communityText('Show fewer from {value1}', {value1: `@${post.user}`})}
                                    </DropdownItem>
                                ) : null}
                                {mine ? (
                                    <DropdownItem
                                        onClick={() => {
                                            close();
                                            setEditing(true);
                                        }}
                                    ><Edit3 size={15} />{communityText('Edit')}</DropdownItem>
                                ) : null}
                                {canPin ? (
                                    <DropdownItem
                                        onClick={() => {
                                            close();
                                            togglePin();
                                        }}
                                    >
                                        <Pin size={15} />
                                        {pinTarget.pinned ? communityText('Unpin') : communityText('Pin')}
                                    </DropdownItem>
                                ) : null}
                                {promotable ? (
                                    <DropdownItem
                                        onClick={() => {
                                            close();
                                            window.open(pouncePostLink(post.id), '_blank', 'noopener');
                                        }}
                                    ><Megaphone size={15} />{communityText('Promote on pounce')}</DropdownItem>
                                ) : null}
                                {!mine && user ? (
                                    <DropdownItem
                                        onClick={() => {
                                            close();
                                            setReportTarget({type: 'post', id: post.id});
                                        }}
                                    ><Flag size={15} />{communityText('Report')}</DropdownItem>
                                ) : null}
                                {!mine && user && detail ? (
                                    <DropdownItem
                                        danger={!blocked}
                                        onClick={() => {
                                            close();
                                            toggleBlock();
                                        }}
                                    >
                                        <ShieldOff size={15} />
                                        {blocked ?
                                            communityText('Unblock {value1}', {value1: post.user}) :
                                            communityText('Block {value1}', {value1: post.user})}
                                    </DropdownItem>
                                ) : null}
                                {mine ? (
                                    <DropdownItem
                                        danger
                                        aria-label={communityText('Delete post')}
                                        onClick={() => {
                                            close();
                                            setConfirmDelete(true);
                                        }}
                                    ><Trash2 size={15} />{communityText('Delete')}</DropdownItem>
                                ) : null}
                            </React.Fragment>
                        )}
                    </Dropdown>
                </header>
                {from ? (
                    <p className={styles.context}>
                        <UserLink username={from}>{communityText('Posted by {value1}', {value1: `@${from}`})}</UserLink>
                    </p>
                ) : null}
                {context ? (
                    <p className={styles.context}>
                        <CornerDownRight size={13} aria-hidden="true" />
                        <Link to={postUrl(context.parentId)}>
                            {context.user ?
                                communityText('Replying to {value1}', {value1: `@${context.user}`}) :
                                communityText('Replying to a post')}
                        </Link>
                        {context.selfThread && context.rootId ? (
                            <Link to={postUrl(context.rootId)}>{communityText('Show this thread')}</Link>
                        ) : null}
                    </p>
                ) : null}
                {editing ? (
                    <form className={styles.editForm} onSubmit={saveEdit}>
                        <textarea
                            value={editText}
                            maxLength={2000}
                            onChange={event => setEditText(event.target.value)}
                        />
                        <div>
                            <Button onClick={() => setEditing(false)}>{communityText('Cancel')}</Button>
                            <Button type="submit" variant="primary" busy={busy === 'edit'}>
                                {communityText('Save')}
                            </Button>
                        </div>
                    </form>
                ) : null}
                {!editing && text ? <div className={styles.content}><RichText text={text} /></div> : null}
                {media.length ? (
                    <div className={styles.media} data-count={media.length}>
                        {media.map(url => (
                            <PostAttachment key={url} url={url} onPreviewChange={onLayoutChange} />
                        ))}
                    </div>
                ) : null}
                {post.poll ? (
                    <Poll
                        poll={post.poll}
                        onVote={option => run('vote', async () => {
                            const result = await rotur.votePost(post.id, option);
                            if (result && result.poll) update(current => ({...current, poll: result.poll}));
                        })}
                    />
                ) : null}
                {project ? <PostProjectCard project={project} onLayoutChange={onLayoutChange} /> : null}
                {post.is_repost ? (
                    <QuotedPost post={post.original_post} onLayoutChange={onLayoutChange} />
                ) : null}
                {detail ? (
                    <p className={styles.stamp}>
                        {when ? <time dateTime={new Date(when).toISOString()}>{formatDateTime(when)}</time> : null}
                        {post.os ? <span>{communityText('Posted from {value1}', {value1: post.os})}</span> : null}
                        {views ? <span>{viewsText}</span> : null}
                    </p>
                ) : null}
                <div className={styles.actions}>
                    <Button
                        onClick={() => (detail ? null : navigate(postUrl(post.id)))}
                        aria-label={communityText('{value1, plural, one {Reply, # reply} other {Reply, # replies}}', {
                            value1: stats.replyCount
                        })}
                        title={communityText('Reply')}
                    >
                        <MessageCircle size={17} aria-hidden="true" />
                        {stats.replyCount ? <span>{compactCount(stats.replyCount)}</span> : null}
                    </Button>
                    {post.profile_only ? null : (
                        <Dropdown
                            portal
                            align="left"
                            className={styles.repost}
                            renderTrigger={({open, toggle}) => (
                                <Button
                                    disabled={Boolean(busy)}
                                    aria-label={communityText(
                                        'Repost or quote, {value1, plural, one {# repost} other {# reposts}}',
                                        {value1: stats.repostCount}
                                    )}
                                    title={communityText('Repost or quote')}
                                    aria-expanded={open}
                                    aria-haspopup="menu"
                                    data-active={reposted ? 'true' : null}
                                    onClick={user ? toggle : login}
                                >
                                    <Repeat2 size={17} aria-hidden="true" />
                                    {stats.repostCount ? <span>{compactCount(stats.repostCount)}</span> : null}
                                </Button>
                            )}
                        >
                            {({close}) => (
                                <React.Fragment>
                                    <DropdownItem
                                        onClick={() => {
                                            close();
                                            toggleRepost();
                                        }}
                                    >
                                        <Repeat2 size={15} />
                                        {reposted ? communityText('Undo repost') : communityText('Repost')}
                                    </DropdownItem>
                                    <DropdownItem
                                        onClick={() => {
                                            close(false);
                                            setQuoting(true);
                                        }}
                                    ><PenSquare size={15} />{communityText('Quote')}</DropdownItem>
                                </React.Fragment>
                            )}
                        </Dropdown>
                    )}
                    <div className={styles.rating}>
                        <Button
                            className={styles.like}
                            onClick={toggleLike}
                            disabled={Boolean(busy)}
                            aria-pressed={liked}
                            aria-label={liked ? communityText('Unlike post') : communityText('Like post')}
                            title={communityText(
                                '{value1, plural, one {# like} other {# likes}}, ' +
                                '{value2, plural, one {# dislike} other {# dislikes}}',
                                {value1: stats.likeCount, value2: stats.dislikeCount}
                            )}
                        >
                            <Heart size={17} fill={liked ? 'currentColor' : 'none'} aria-hidden="true" />
                            {stats.likeCount || stats.dislikeCount ? <span>{compactCount(stats.score)}</span> : null}
                        </Button>
                        <Button
                            onClick={toggleDislike}
                            disabled={Boolean(busy)}
                            aria-pressed={disliked}
                            aria-label={disliked ? communityText('Undo dislike') : communityText('Dislike post')}
                            title={disliked ? communityText('Undo dislike') : communityText('Dislike post')}
                        >
                            <ThumbsDown size={16} fill={disliked ? 'currentColor' : 'none'} aria-hidden="true" />
                        </Button>
                    </div>
                    {canPounce(post) ? (
                        <PounceButton
                            post={post}
                            mine={mine}
                            onChange={update}
                            onNotice={message => {
                                setError('');
                                setNotice(message);
                            }}
                            onError={message => {
                                setNotice('');
                                setError(message);
                            }}
                        />
                    ) : null}
                    {views && !detail ? (
                        <span className={styles.views} title={viewsText}>
                            <Eye size={16} aria-hidden="true" />
                            <span aria-hidden="true">{compactCount(views)}</span>
                            <span className={styles.hidden}>{viewsText}</span>
                        </span>
                    ) : null}
                </div>
                {error ? <Notice variant="error" className={styles.message}>{error}</Notice> : null}
                {notice ? <Notice variant="success" className={styles.message}>{notice}</Notice> : null}
                {detail && !hideReplies ? (
                    <div className={styles.replies}>
                        {user ? (
                            <form onSubmit={sendReply}>
                                <Avatar username={user.username} size={32} />
                                <input
                                    value={reply}
                                    maxLength={1000}
                                    placeholder={communityText('Post your reply')}
                                    onChange={event => setReply(event.target.value)}
                                />
                                <Button
                                    type="submit"
                                    variant="primary"
                                    busy={busy === 'reply'}
                                    disabled={!reply.trim()}
                                >{communityText('Reply')}</Button>
                            </form>
                        ) : <Button onClick={login}>{communityText('Sign in to reply')}</Button>}
                        {replies.map(item => (
                            <div className={styles.reply} key={item.id}>
                                <UserLink username={item.user}>
                                    <Avatar username={item.user} size={32} />
                                </UserLink>
                                <div>
                                    <header>
                                        <UserLink username={item.user}><strong>{item.user}</strong></UserLink>
                                        <time>{timeAgo(item.timestamp)}</time>
                                    </header>
                                    <div className={styles.replyText}>
                                        <RichText text={String(item.content || '').trim()} />
                                    </div>
                                </div>
                                {user && item.user.toLowerCase() !== user.username.toLowerCase() ? (
                                    <button
                                        type="button"
                                        aria-label={communityText('Report reply')}
                                        onClick={() => setReportTarget({type: 'reply', id: item.id})}
                                    ><Flag size={14} /></button>
                                ) : null}
                            </div>
                        ))}
                        {!replies.length ? (
                            <EmptyState compact icon={MessageCircle} title={communityText('No replies yet')}>
                                {communityText('Be the first to reply.')}
                            </EmptyState>
                        ) : null}
                    </div>
                ) : null}
            </div>
        </article>
    );
};

PostCard.propTypes = {
    initialPost: PropTypes.object.isRequired,
    repost: PropTypes.object,
    detail: PropTypes.bool,
    hideReplies: PropTypes.bool,
    showReplyContext: PropTypes.bool,
    onProfile: PropTypes.bool,
    onChange: PropTypes.func,
    onDelete: PropTypes.func,
    onLayoutChange: PropTypes.func,
    onRepostPin: PropTypes.func
};

const SocialPost = ({initialPost, onChange, onDelete, ...props}) => {
    const post = useMemo(() => normalizePost(initialPost), [initialPost]);
    const original = isPlainRepost(post) && post.original_post && post.original_post.user ? post.original_post : null;
    const shown = useMemo(() => (original && Array.isArray(post.reasons) ? {
        ...original,
        reasons: post.reasons,
        placement: post.placement,
        promoted_by: post.promoted_by
    } : original), [original, post]);
    if (!original) return <PostCard {...props} initialPost={post} onChange={onChange} onDelete={onDelete} />;
    return (
        <PostCard
            {...props}
            initialPost={shown}
            repost={post}
            onChange={onChange ? next => onChange({...post, original_post: next}) : null}
            onDelete={onDelete ? () => onDelete(post.id) : null}
            onRepostPin={onChange ? pinned => onChange({...post, pinned}) : null}
        />
    );
};

SocialPost.propTypes = {
    initialPost: PropTypes.object.isRequired,
    onChange: PropTypes.func,
    onDelete: PropTypes.func
};

export default SocialPost;
