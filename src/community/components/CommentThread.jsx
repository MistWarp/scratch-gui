import {getCommunityLocale} from '../locale.js';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import React, {useEffect, useState, useCallback, useMemo, useRef} from 'react';
import {Link} from 'react-router-dom';
import {
    Reply, Search, MoreHorizontal, MessageSquare, Pencil, Flag, Trash2, Coins, Pin, Trophy, CircleDot, CircleCheck,
    CircleSlash, RotateCcw
} from 'lucide-react';
import {useUser} from '../UserContext.jsx';
import useAfterLogin from '../use-after-login.js';
import Avatar from './Avatar.jsx';
import ReactionButtons from './ReactionButtons.jsx';
import ReportModal from './ReportModal.jsx';
import Button from './ui/Button.jsx';
import ConfirmModal from './ui/ConfirmModal.jsx';
import EmptyState from './ui/EmptyState.jsx';
import Notice from './ui/Notice.jsx';
import StatusMessage from './ui/StatusMessage.jsx';
import SelectMenu from '../../components/dropdown/select-menu.jsx';
import RichText from './RichText.jsx';
import Dropdown, {DropdownItem} from '../../components/dropdown/dropdown.jsx';
import {collapseBlankLines, timeAgo, sameUser, formatPlaytime} from '../format';
import {payWithRotur} from '../../lib/rotur/payment-window.js';
import useLatest from '../use-latest.js';
import withStableHandlers from '../with-stable-handlers.jsx';
import {readSessionDraft, writeSessionDraft} from '../session-draft.js';
import {commentIssueNumber, commentIssueState, mergeCommentUpdate} from '../comment-issues.js';
import styles from './CommentThread.module.css';

const commentKindOptions = text => [
    {value: 'comment', label: text('Comment')},
    {value: 'bug', label: text('Bug report')},
    {value: 'suggestion', label: text('Suggestion')},
    {value: 'question', label: text('Question')}
];
const ROOT_PAGE = 20;
const donationAmount = comment => {
    const amount = Number(comment && comment.donationAmount);
    return Number.isFinite(amount) && amount > 0 ? amount : 0;
};
export const commentDonationTier = value => {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) return '';
    if (amount >= 1000) return 'gold';
    if (amount >= 100) return 'purple';
    if (amount >= 10) return 'blue';
    return 'green';
};
export const parseCommentDonation = value => {
    if (String(value || '').trim() === '') return 0;
    const amount = Math.round(Number(value) * 100) / 100;
    return Number.isFinite(amount) && amount >= 0.01 && amount <= 100000 ? amount : null;
};
// The donation is paid on Rotur, then the comment is posted with its key.
export const postCommentDonation = async ({source, text, kind, amount}) => {
    const {result} = await payWithRotur({
        start: returnUrl => source.donationIntent(amount, returnUrl),
        confirm: ({key}) => source.add(text, null, kind, {key})
    });
    return result;
};
export const addCreatedComment = (comments, comment) => {
    const previous = (comments || []).find(item => sameUser(item.author, comment.author));
    const created = previous && Number.isFinite(previous.playtimeMs) ?
        {...comment, playtimeMs: previous.playtimeMs} : comment;
    return [created, ...(comments || []).filter(item => item.id !== created.id)];
};
const isPinned = comment => Boolean(comment && comment.pinned);
const compareRootOrder = (a, b) => {
    const pinned = Number(isPinned(b)) - Number(isPinned(a));
    if (pinned) return pinned;
    if (isPinned(a) && isPinned(b)) return (b.pinnedAt || 0) - (a.pinnedAt || 0);
    return (b.created || 0) - (a.created || 0);
};
export const mergeCommentPages = (current, incoming) => {
    const byId = new Map((current || []).map(comment => [comment.id, comment]));
    for (const comment of incoming || []) byId.set(comment.id, comment);
    return Array.from(byId.values()).sort(compareRootOrder);
};
// Reactions toggle: picking the active one clears it, picking the other one switches.
export const applyCommentReaction = (comment, type) => {
    const counts = {...(comment.reactionCounts || {})};
    const previous = comment.myReaction || '';
    if (previous) counts[previous] = Math.max(0, (counts[previous] || 0) - 1);
    const next = previous === type ? '' : type;
    if (next) counts[next] = (counts[next] || 0) + 1;
    return {...comment, reactionCounts: counts, myReaction: next};
};
const kindLabel = (kind, text) => commentKindOptions(text).find(item => item.value === kind)?.label || text('Comment');

export const CommentRow = ({
    comment, onReply, onDelete, onEdit, onSaveEdit, onCancelEdit, onReact, onPin, onReport, canReply, canDelete,
    canEdit, canPin, canReport, deleting, editing, editText, editBusy, onEditTextChange, reacting, pinning,
    isReply, id, authorBadge, canIssue, canTrackIssue, onIssue, issueBusy, issueLink, maxLength = 500
}) => {
    const {text: communityText} = useCommunityText();
    const issueState = commentIssueState(comment);
    const issueNumber = commentIssueNumber(comment);
    const showIssueActions = Boolean(canIssue && (issueState || canTrackIssue));
    const hasMenu = canEdit || canPin || canReport || canDelete || showIssueActions;
    const issueLabel = issueState === 'done' ?
        communityText('Done #{value1}', {value1: issueNumber}) :
        communityText('Issue #{value1}', {value1: issueNumber});
    const issueBadge = issueState ? (
        <React.Fragment>
            {issueState === 'done' ?
                <CircleCheck size={11} aria-hidden="true" /> :
                <CircleDot size={11} aria-hidden="true" />}
            {issueLabel}
        </React.Fragment>
    ) : null;
    const issueClass = `${styles.issue} ${issueState === 'done' ? styles.issueDone : ''}`;
    const donationTier = commentDonationTier(donationAmount(comment));
    return (
        <div
            id={id}
            className={isReply ? styles.replyRow : styles.row}
            data-donation-tier={donationTier || null}
            data-author-badge={authorBadge ? 'winner' : null}
        >
            <Link to={`/users/${comment.author}`}>
                <Avatar
                    username={comment.author}
                    size={isReply ? 28 : 36}
                />
            </Link>
            <div className={styles.bubble}>
                <div className={styles.bubbleHead}>
                    <Link
                        to={`/users/${comment.author}`}
                        className={styles.author}
                    >{comment.author}</Link>
                    {authorBadge ? (
                        <span className={styles.authorBadge}>
                            <Trophy size={11} aria-hidden="true" />
                            {authorBadge}
                        </span>
                    ) : null}
                    {!isReply && comment.kind && comment.kind !== 'comment' ? (
                        <span className={`${styles.kind} ${styles[`kind-${comment.kind}`] || ''}`}>
                            {kindLabel(comment.kind, communityText)}
                        </span>
                    ) : null}
                    {Number.isFinite(comment.playtimeMs) && comment.playtimeMs > 0 ? (
                        <span className={styles.playtime}>{formatPlaytime(comment.playtimeMs)}</span>
                    ) : null}
                    {donationAmount(comment) > 0 ? (
                        <span className={styles.donation} title={communityText('Donation attached to this comment')}>
                            <Coins size={11} />
                            {communityText('{value1} credits', {
                                value1: donationAmount(comment).toLocaleString(getCommunityLocale())
                            })}
                        </span>
                    ) : null}
                    {comment.created ? (
                        <span className={styles.time}>{timeAgo(comment.created)}</span>
                    ) : null}
                    {comment.edited ? (
                        <span className={styles.edited} title={communityText('Edited')}>
                            <Pencil size={12} aria-hidden="true" />
                            {communityText('Edited')}
                        </span>
                    ) : null}
                    {issueState && issueLink ? (
                        <Link className={issueClass} to={issueLink}>{issueBadge}</Link>
                    ) : issueState ? <span className={issueClass}>{issueBadge}</span> : null}
                    {comment.pinned ? (
                        <span className={styles.pinned} title={communityText('Pinned comment')}>
                            <Pin size={11} />
                            {communityText('Pinned')}
                        </span>
                    ) : null}
                    <span className={styles.headSpacer} />
                    {canReply ? (
                        <button
                            type="button"
                            className={styles.iconAction}
                            aria-label={communityText('Reply')}
                            title={communityText('Reply')}
                            onClick={onReply}
                        >
                            <Reply size={14} />
                        </button>
                    ) : null}
                    {hasMenu ? (
                        <Dropdown
                            renderTrigger={({toggle}) => (
                                <button
                                    type="button"
                                    className={styles.iconAction}
                                    aria-label={communityText('Comment actions')}
                                    title={communityText('Comment actions')}
                                    onClick={toggle}
                                >
                                    <MoreHorizontal size={15} />
                                </button>
                            )}
                        >
                            {({close}) => (
                                <>
                                    {canEdit ? <DropdownItem
                                        onClick={() => {
                                            close(); onEdit();
                                        }}
                                    ><Pencil size={14} />{communityText('Edit comment')}</DropdownItem> : null}
                                    {canPin ? <DropdownItem
                                        disabled={pinning}
                                        onClick={() => {
                                            close(); onPin();
                                        }}
                                    >
                                        <Pin size={14} />
                                        {comment.pinned ? communityText('Unpin') : communityText('Pin to top')}
                                    </DropdownItem> : null}
                                    {showIssueActions && canTrackIssue && !issueState ? <DropdownItem
                                        disabled={issueBusy}
                                        onClick={() => {
                                            close(); onIssue('open');
                                        }}
                                    ><CircleDot size={14} />{communityText('Track as issue')}</DropdownItem> : null}
                                    {showIssueActions && canTrackIssue && issueState === 'open' ? <DropdownItem
                                        disabled={issueBusy}
                                        onClick={() => {
                                            close(); onIssue('done');
                                        }}
                                    ><CircleCheck size={14} />{communityText('Mark as done')}</DropdownItem> : null}
                                    {showIssueActions && canTrackIssue && issueState === 'done' ? <DropdownItem
                                        disabled={issueBusy}
                                        onClick={() => {
                                            close(); onIssue('open');
                                        }}
                                    ><RotateCcw size={14} />{communityText('Reopen issue')}</DropdownItem> : null}
                                    {showIssueActions && issueState ? <DropdownItem
                                        disabled={issueBusy}
                                        onClick={() => {
                                            close(); onIssue('none');
                                        }}
                                    >
                                        <CircleSlash size={14} />
                                        {communityText('Stop tracking as issue')}
                                    </DropdownItem> : null}
                                    {canReport ? <DropdownItem
                                        onClick={() => {
                                            close(); onReport();
                                        }}
                                    ><Flag size={14} />{communityText('Report comment')}</DropdownItem> : null}
                                    {canDelete ? <DropdownItem
                                        danger disabled={deleting} onClick={() => {
                                            close(); onDelete();
                                        }}
                                    ><Trash2 size={14} />{communityText('Delete comment')}</DropdownItem> : null}
                                </>
                            )}
                        </Dropdown>
                    ) : null}
                </div>
                {editing ? (
                    <div className={styles.editComposer}>
                        <textarea
                            className={styles.input}
                            value={editText}
                            maxLength={maxLength}
                            disabled={editBusy}
                            aria-label={communityText('Edit comment')}
                            onChange={event => onEditTextChange(event.target.value)}
                        />
                        <div className={styles.composerButtons}>
                            <Button disabled={editBusy} onClick={onCancelEdit}>{communityText('Cancel')}</Button>
                            <Button
                                variant="primary"
                                busy={editBusy}
                                busyLabel={communityText('Saving…')}
                                disabled={!editText.trim()}
                                onClick={onSaveEdit}
                            >
                                {communityText('Save')}
                            </Button>
                        </div>
                    </div>
                ) : <p className={styles.text}><RichText text={collapseBlankLines(comment.content)} /></p>}
                {onReact ? (
                    <div className={styles.reactions}>
                        <ReactionButtons
                            small
                            counts={comment.reactionCounts}
                            activeReaction={comment.myReaction || ''}
                            onReact={onReact}
                            disabled={reacting}
                            disabledTitle={communityText('Saving…')}
                        />
                    </div>
                ) : null}
            </div>
        </div>
    );
};

const MemoCommentRow = withStableHandlers(CommentRow);

export const InlineComposer = ({
    user, value, onChange, onSubmit, onCancel, placeholder, ariaLabel, busy, error, small, kind, onKindChange,
    composerAction, donation, onDonationChange, donationRecipient, maxLength = 500
}) => {
    const {text: communityText} = useCommunityText();
    const previewTier = !small ? commentDonationTier(parseCommentDonation(donation)) : '';
    const [engaged, setEngaged] = useState(false);
    const expanded = small || engaged || Boolean(value);
    const signedInLabel = small ? communityText('Reply') : communityText('Post');
    const submitLabel = user ? signedInLabel : communityText('Sign in to post');
    return (
        <div className={small ? styles.inlineComposerSmall : styles.inlineComposer}>
            {user ? (
                <Avatar
                    username={user.username}
                    size={small ? 28 : 36}
                />
            ) : null}
            <div className={styles.composerBody}>
                <textarea
                    className={expanded ? styles.input : `${styles.input} ${styles.inputIdle}`}
                    data-donation-tier={previewTier || null}
                    placeholder={placeholder}
                    aria-label={ariaLabel}
                    value={value}
                    maxLength={maxLength}
                    disabled={busy}
                    onFocus={() => setEngaged(true)}
                    onChange={e => onChange(e.target.value)}
                />
                {error ? <Notice variant="error" className={styles.message}>{error}</Notice> : null}
                {expanded ? <div className={styles.composerFooter}>
                    {!small && onKindChange ? (
                        <SelectMenu
                            compact
                            className={styles.kindMenu}
                            plain
                            options={commentKindOptions(communityText)}
                            value={kind}
                            disabled={busy}
                            onChange={onKindChange}
                            ariaLabel={communityText('Comment type')}
                            width={180}
                        />
                    ) : null}
                    {composerAction ? <div className={styles.composerAction}>{composerAction}</div> : null}
                    {!small && onDonationChange ? (
                        <label
                            className={styles.donationField}
                            title={communityText('Donate credits to {value1}', {value1: donationRecipient})}
                        >
                            <Coins size={14} />
                            <input
                                type="number"
                                min="0.01"
                                max="100000"
                                step="0.01"
                                value={donation}
                                disabled={busy}
                                placeholder={communityText('Donation')}
                                aria-label={communityText('Donation to {value1} in credits', {
                                    value1: donationRecipient
                                })}
                                onChange={event => onDonationChange(event.target.value)}
                            />
                        </label>
                    ) : null}
                    <div className={styles.composerButtons}>
                        {onCancel ? (
                            <Button disabled={busy} onClick={onCancel}>{communityText('Cancel')}</Button>
                        ) : null}
                        <Button variant="primary" busy={busy} disabled={!value.trim()} onClick={onSubmit}>
                            {submitLabel}
                        </Button>
                    </div>
                </div> : null}
            </div>
        </div>
    );
};

export const groupComments = comments => {
    const map = new Map();
    for (const c of comments) {
        if (!c.parent) continue;
        if (!map.has(c.parent)) map.set(c.parent, []);
        map.get(c.parent).push(c);
    }
    for (const list of map.values()) {
        list.sort((a, b) => (a.created || 0) - (b.created || 0));
    }
    return {roots: comments.filter(c => !c.parent), replyMap: map};
};

const CommentThread = ({
    source, canModerate, canPin = false, disabled, disabledReason, reportContext, projectComments = false,
    composerAction, onCountChange = null, donationRecipient = '', draftKey = '', authorBadges = null, issues = null,
    firstRoots = ROOT_PAGE, locationHash = '', repliesOnly = false, blocked = false
}) => {
    const {text: communityText} = useCommunityText();
    const {user} = useUser();
    const viewerName = (user && user.username) || '';
    const [comments, setComments] = useState([]);
    const [content, setContent] = useState('');
    const [kind, setKind] = useState('comment');
    const [kindFilter, setKindFilter] = useState('all');
    const [search, setSearch] = useState('');
    const [sortOrder, setSortOrder] = useState('newest');
    const [donation, setDonation] = useState('');
    const [replyTo, setReplyTo] = useState(null);
    const [replyText, setReplyText] = useState('');
    const [busy, setBusy] = useState(false);
    const [errorState, setErrorState] = useState(null);
    const setError = useCallback((message, target = 'general') => {
        setErrorState(message ? {text: message, target} : null);
    }, []);
    const errorFor = target => (errorState && errorState.target === target ? errorState.text : null);
    const [loadingComments, setLoadingComments] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [reportId, setReportId] = useState(null);
    const [replyLimits, setReplyLimits] = useState({});
    const [removingId, setRemovingId] = useState(null);
    const [deleteId, setDeleteId] = useState(null);
    const [editingId, setEditingId] = useState(null);
    const [editText, setEditText] = useState('');
    const [editBusy, setEditBusy] = useState(false);
    const [reactingIds, setReactingIds] = useState({});
    const [pinningIds, setPinningIds] = useState({});
    const [issueIds, setIssueIds] = useState({});
    const [rootLimit, setRootLimit] = useState(firstRoots);
    const [totalRoots, setTotalRoots] = useState(0);
    const [nextOffset, setNextOffset] = useState(0);
    const [loadingMore, setLoadingMore] = useState(false);
    const [moreFailed, setMoreFailed] = useState(false);
    const failedFullLoad = useRef('');
    const [allCommentsLoaded, setAllCommentsLoaded] = useState(false);
    const sourceRef = useRef(source);
    const viewerRef = useRef(viewerName);
    const actionLocks = useRef(new Map());
    // The top-level draft is stored per thread; the key is fixed when the source changes.
    const currentDraftKey = draftKey || `${window.location.pathname}\n${reportContext || ''}`;
    const draftKeyRef = useRef(currentDraftKey);
    sourceRef.current = source;
    viewerRef.current = viewerName;

    const beginAction = (actionSource, actionViewer, name) => {
        let locks = actionLocks.current.get(actionSource);
        if (!locks) {
            locks = new Set();
            actionLocks.current.set(actionSource, locks);
        }
        const key = `${actionViewer}\u0000${name}`;
        if (locks.has(key)) return null;
        locks.add(key);
        return () => {
            locks.delete(key);
            if (!locks.size) actionLocks.current.delete(actionSource);
        };
    };

    const markPending = (setter, id, pending) => setter(current => {
        const next = {...current};
        if (pending) next[id] = true;
        else delete next[id];
        return next;
    });

    const beginLoad = useLatest();
    const beginExtraLoad = useLatest();

    const INITIAL_LIMIT = 3;
    const REPLY_PAGE = 5;

    const showMoreReplies = useCallback(id => {
        setReplyLimits(prev => ({
            ...prev,
            [id]: (prev[id] ?? INITIAL_LIMIT) + REPLY_PAGE
        }));
    }, []);

    const hideReplies = useCallback(id => {
        setReplyLimits(prev => {
            const next = {...prev};
            delete next[id];
            return next;
        });
    }, []);

    const requestedAnchor = useRef('');
    const load = useCallback(() => {
        const fresh = beginLoad();
        setLoadingComments(true);
        setLoadFailed(false);
        Promise.resolve()
            .then(() => {
                const anchorMatch = window.location.hash.match(/^#comment-id-(.+)$/);
                requestedAnchor.current = anchorMatch ? anchorMatch[1] : '';
                return source.list({
                    offset: 0,
                    limit: ROOT_PAGE,
                    anchor: anchorMatch ? anchorMatch[1] : '',
                    sort: sortOrder
                });
            })
            .then(fresh(d => {
                const loaded = (d.comments || []).sort(compareRootOrder);
                const loadedRoots = loaded.filter(comment => !comment.parent).length;
                const hasPaging = Number.isFinite(d.totalRoots) && Number.isFinite(d.nextOffset);
                setComments(loaded);
                setTotalRoots(hasPaging ? d.totalRoots : loadedRoots);
                setNextOffset(hasPaging ? d.nextOffset : loadedRoots);
                setAllCommentsLoaded(!hasPaging || d.nextOffset >= d.totalRoots);
                setLoadingComments(false);
            }))
            .catch(fresh(() => {
                setLoadFailed(true);
                setLoadingComments(false);
            }));
    }, [source, beginLoad, viewerName, sortOrder]);

    // Drafts and filters belong to one thread, so only a new source clears them.
    useEffect(() => {
        draftKeyRef.current = currentDraftKey;
        setContent(readSessionDraft(`comment:${currentDraftKey}`));
        setKind('comment');
        setKindFilter('all');
        setSearch('');
        setDonation('');
        setReplyTo(null);
        setReplyText('');
        setReportId(null);
        setReplyLimits({});
    }, [source]);

    // Actions started by another viewer or for another source never settle here, so drop their state.
    useEffect(() => {
        setBusy(false);
        setError(null);
        setRemovingId(null);
        setDeleteId(null);
        setEditingId(null);
        setEditText('');
        setEditBusy(false);
        setReactingIds({});
        setPinningIds({});
    }, [source, viewerName]);

    // A new sort order or viewer only reloads the list.
    useEffect(() => {
        setComments([]);
        setRootLimit(firstRoots);
        setTotalRoots(0);
        setNextOffset(0);
        setLoadingMore(false);
        setMoreFailed(false);
        setAllCommentsLoaded(false);
        setLoadingComments(true);
        setLoadFailed(false);
        beginExtraLoad();
        load();
    }, [beginExtraLoad, load]);

    const latestComments = useRef(comments);
    latestComments.current = comments;
    const commentChanges = useRef(null);
    commentChanges.current = {
        created: comment => {
            if (latestComments.current.some(item => item.id === comment.id)) return;
            latestComments.current = addCreatedComment(latestComments.current, comment);
            setComments(current => (current.some(item => item.id === comment.id) ?
                current :
                addCreatedComment(current, comment)));
            if (!comment.parent) {
                setTotalRoots(total => total + 1);
                setNextOffset(offset => offset + 1);
            }
            if (onCountChange) onCountChange(1);
        },
        removed: commentId => {
            const gone = item => item.id === commentId || item.parent === commentId;
            const removed = latestComments.current.filter(gone);
            if (!removed.length) return;
            latestComments.current = latestComments.current.filter(item => !gone(item));
            setComments(current => current.filter(item => !gone(item)));
            if (removed.some(item => !item.parent)) {
                setTotalRoots(total => Math.max(0, total - 1));
                setNextOffset(offset => Math.max(0, offset - 1));
            }
            if (onCountChange) onCountChange(-removed.length);
        }
    };

    useEffect(() => {
        if (!source.subscribe) return;
        return source.subscribe(event => {
            if (event.type === 'comment_created' && event.comment) {
                commentChanges.current.created(event.comment);
                return;
            }
            if (event.type === 'comment_deleted' && event.commentId) {
                commentChanges.current.removed(event.commentId);
                return;
            }
            if (event.type === 'comment_edited' && event.comment) {
                setComments(current => current.map(comment => (
                    comment.id === event.comment.id ? mergeCommentUpdate(comment, event.comment) : comment
                )));
                return;
            }
            if (event.type === 'comment_reaction' && event.commentId) {
                setComments(current => current.map(comment => {
                    if (comment.id !== event.commentId) return comment;
                    const next = {...comment, reactionCounts: event.reactionCounts || {}};
                    if (sameUser(event.actor, viewerRef.current)) next.myReaction = event.reaction || '';
                    return next;
                }));
            }
        });
    }, [source]);

    const loadMore = async () => {
        if (loadingMore || nextOffset >= totalRoots) return;
        const actionSource = source;
        const actionViewer = viewerName;
        setLoadingMore(true);
        setMoreFailed(false);
        try {
            const data = await actionSource.list({offset: nextOffset, limit: ROOT_PAGE, sort: sortOrder});
            if (sourceRef.current !== actionSource || viewerRef.current !== actionViewer) return;
            setComments(current => mergeCommentPages(current, data.comments));
            const next = Number.isFinite(data.nextOffset) ? data.nextOffset : nextOffset + ROOT_PAGE;
            const total = Number.isFinite(data.totalRoots) ? data.totalRoots : totalRoots;
            setNextOffset(next);
            setTotalRoots(total);
            setAllCommentsLoaded(next >= total);
            setRootLimit(limit => limit + ROOT_PAGE);
        } catch (e) {
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) setMoreFailed(true);
        } finally {
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) setLoadingMore(false);
        }
    };

    useEffect(() => {
        if (!projectComments || allCommentsLoaded || loadingComments || loadingMore) return;
        if (!search.trim() && kindFilter === 'all') return;
        const loadKey = `${search.trim()}\u0000${kindFilter}\u0000${sortOrder}`;
        if (failedFullLoad.current === loadKey) return;
        const actionSource = source;
        const actionViewer = viewerName;
        const fresh = beginExtraLoad();
        const timer = window.setTimeout(() => {
            setLoadingMore(true);
            setMoreFailed(false);
            actionSource.list({all: true, sort: sortOrder})
                .then(fresh(data => {
                    if (sourceRef.current !== actionSource || viewerRef.current !== actionViewer) return;
                    const loaded = (data.comments || []).sort(compareRootOrder);
                    const rootCount = Number.isFinite(data.totalRoots) ?
                        data.totalRoots : loaded.filter(comment => !comment.parent).length;
                    setComments(loaded);
                    setTotalRoots(rootCount);
                    setNextOffset(rootCount);
                    setAllCommentsLoaded(true);
                    setLoadingMore(false);
                }))
                .catch(fresh(() => {
                    failedFullLoad.current = loadKey;
                    setMoreFailed(true);
                    setLoadingMore(false);
                }));
        }, 250);
        return () => window.clearTimeout(timer);
    }, [allCommentsLoaded, beginExtraLoad, kindFilter, loadingComments, loadingMore, projectComments,
        search, sortOrder, source, viewerName]);

    // If the page was opened deep-linking to a reply (e.g. from a notification),
    // expand that reply's thread so the anchor can be found and scrolled to.
    useEffect(() => {
        if (!comments.length) return;
        const match = window.location.hash.match(/^#comment-id-(.+)$/);
        if (!match) return;
        const target = comments.find(c => String(c.id) === match[1]);
        if (!target && requestedAnchor.current !== match[1]) {
            load();
            return;
        }
        const rootId = target && (target.parent || target.id);
        const rootIndex = comments.filter(c => !c.parent).findIndex(c => c.id === rootId);
        if (rootIndex >= 0) setRootLimit(limit => Math.max(limit, rootIndex + 1));
        if (target && target.parent) {
            const replyCount = comments.filter(c => c.parent === target.parent).length;
            setReplyLimits(prev => ({...prev, [target.parent]: replyCount}));
        }
    }, [comments, locationHash]);

    const submit = async (text, parent, commentKind = 'comment') => {
        if (!text.trim()) return;
        const attachedDonation = parent ? 0 : parseCommentDonation(donation);
        if (attachedDonation === null) {
            setError(communityText('Enter a donation between 0.01 and 100000 credits.'), 'root');
            return;
        }
        const actionSource = source;
        const actionViewer = viewerName;
        const actionDraftKey = draftKeyRef.current;
        const releaseAction = beginAction(actionSource, actionViewer, 'submit');
        if (!releaseAction) return;
        setBusy(true);
        setError(null);
        try {
            const data = attachedDonation > 0 ? await postCommentDonation({
                source: actionSource,
                text: text.trim(),
                kind: commentKind,
                amount: attachedDonation
            }) : await actionSource.add(text.trim(), parent, commentKind);
            if (!parent) writeSessionDraft(`comment:${actionDraftKey}`, '');
            if (sourceRef.current !== actionSource || viewerRef.current !== actionViewer) return;
            if (data && data.comment) commentChanges.current.created(data.comment);
            if (parent) {
                setReplyText('');
                setReplyTo(null);
            } else {
                setContent('');
                setKind('comment');
                setDonation('');
            }
        } catch (e) {
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) {
                setError(e.cancelled ?
                    communityText('Payment cancelled.') :
                    (e.message || communityText('Could not post comment.')), parent || 'root');
            }
        } finally {
            releaseAction();
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) setBusy(false);
        }
    };
    const submitAfterLogin = useAfterLogin(async (text, parent, commentKind) => {
        await submit(text, parent, commentKind);
        load();
    }, 'comment');

    const remove = async commentId => {
        const actionSource = source;
        const actionViewer = viewerName;
        const releaseAction = beginAction(actionSource, actionViewer, `remove:${commentId}`);
        if (!releaseAction) return;
        setRemovingId(commentId);
        try {
            await actionSource.remove(commentId);
            if (sourceRef.current !== actionSource || viewerRef.current !== actionViewer) return;
            commentChanges.current.removed(commentId);
            setDeleteId(null);
        } catch (e) {
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) {
                setError(e.message || communityText('Could not delete comment.'), 'delete');
            }
        } finally {
            releaseAction();
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) setRemovingId(null);
        }
    };

    const saveEdit = async commentId => {
        if (!source.edit || !editText.trim()) return;
        const actionSource = source;
        const actionViewer = viewerName;
        const releaseAction = beginAction(actionSource, actionViewer, 'edit');
        if (!releaseAction) return;
        setEditBusy(true);
        setError(null);
        try {
            const data = await actionSource.edit(commentId, editText.trim());
            if (sourceRef.current !== actionSource || viewerRef.current !== actionViewer) return;
            if (data && data.comment) {
                setComments(cs => cs.map(comment => (
                    comment.id === commentId ? {...comment, ...data.comment} : comment
                )));
            }
            setEditingId(null);
            setEditText('');
        } catch (e) {
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) {
                setError(e.message || communityText('Could not edit comment.'));
            }
        } finally {
            releaseAction();
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) setEditBusy(false);
        }
    };

    const react = async (commentId, type) => {
        if (!source.react || !user) return;
        const actionSource = source;
        const actionViewer = viewerName;
        const previous = comments.find(c => c.id === commentId);
        if (!previous) return;
        const releaseAction = beginAction(actionSource, actionViewer, `react:${commentId}`);
        if (!releaseAction) return;
        const restore = c => (c.id === commentId ?
            {...c, reactionCounts: previous.reactionCounts, myReaction: previous.myReaction || ''} :
            c);
        markPending(setReactingIds, commentId, true);
        setComments(cs => cs.map(c => (c.id === commentId ? applyCommentReaction(c, type) : c)));
        try {
            const result = await actionSource.react(commentId, type);
            if (sourceRef.current !== actionSource || viewerRef.current !== actionViewer) return;
            setComments(cs => cs.map(c => (c.id === commentId ?
                {...c, reactionCounts: result.reactionCounts, myReaction: result.myReaction || ''} :
                c)));
        } catch (e) {
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) {
                setComments(cs => cs.map(restore));
                setError(e.message || communityText('Could not react.'));
            }
        } finally {
            releaseAction();
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) {
                markPending(setReactingIds, commentId, false);
            }
        }
    };

    const pin = async (commentId, pinned) => {
        if (!source.pin || !user) return;
        const actionSource = source;
        const actionViewer = viewerName;
        const releaseAction = beginAction(actionSource, actionViewer, `pin:${commentId}`);
        if (!releaseAction) return;
        markPending(setPinningIds, commentId, true);
        setError(null);
        try {
            const result = await actionSource.pin(commentId, pinned);
            if (sourceRef.current !== actionSource || viewerRef.current !== actionViewer) return;
            const updated = result && result.comment ? result.comment : {id: commentId, pinned};
            setComments(cs => cs.map(c => (c.id === commentId ? {...c, ...updated} : c)));
        } catch (e) {
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) {
                setError(e.message || communityText('Could not pin comment.'));
            }
        } finally {
            releaseAction();
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) {
                markPending(setPinningIds, commentId, false);
            }
        }
    };

    const setIssue = async (commentId, state) => {
        if (!source.issue || !user) return;
        const actionSource = source;
        const actionViewer = viewerName;
        const releaseAction = beginAction(actionSource, actionViewer, `issue:${commentId}`);
        if (!releaseAction) return;
        markPending(setIssueIds, commentId, true);
        setError(null);
        try {
            const result = await actionSource.issue(commentId, state);
            if (sourceRef.current !== actionSource || viewerRef.current !== actionViewer) return;
            if (result && result.comment) {
                setComments(cs => cs.map(c => (c.id === commentId ? mergeCommentUpdate(c, result.comment) : c)));
            }
        } catch (e) {
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) {
                setError(e.message || communityText('Could not update the issue.'));
            }
        } finally {
            releaseAction();
            if (sourceRef.current === actionSource && viewerRef.current === actionViewer) {
                markPending(setIssueIds, commentId, false);
            }
        }
    };

    const openReply = (rootId, prefill = '') => {
        setReplyTo(rootId);
        setReplyText(prefill);
        setError(null);
    };

    const canDelete = comment => Boolean(user) &&
        (canModerate || user.isAdmin || sameUser(comment.author, user.username));
    const canEdit = comment => !blocked && Boolean(source.edit && user) && sameUser(comment.author, user.username);
    const canPinComment = comment => Boolean(canPin && source.pin && user) && !comment.parent;
    const canIssueComment = comment => Boolean(issues && source.issue && user) && !comment.parent &&
        (Boolean(issues.canTriage) || sameUser(comment.author, user.username));
    const canReport = comment => Boolean(user) && !sameUser(comment.author, user.username);
    const authorBadgeFor = author => (authorBadges && author ? authorBadges[String(author).toLowerCase()] || '' : '');
    const canReply = Boolean(user) && !disabled;

    const {roots, replyMap} = useMemo(() => groupComments(comments), [comments]);
    const repliesOf = parentId => replyMap.get(parentId) || [];
    const deleteComment = comments.find(comment => comment.id === deleteId);
    const filteredRoots = useMemo(() => {
        const query = search.trim().toLowerCase();
        const filtered = roots.filter(comment => {
            const commentKind = comment.kind || 'comment';
            if (projectComments && kindFilter !== 'all' && commentKind !== kindFilter) return false;
            if (!projectComments || !query) return true;
            const matches = item => `${item.author || ''}\n${item.content || ''}`.toLowerCase().includes(query);
            return matches(comment) || (replyMap.get(comment.id) || []).some(matches);
        });
        filtered.sort((a, b) => {
            const pinOrder = Number(isPinned(b)) - Number(isPinned(a));
            if (pinOrder) return pinOrder;
            if (isPinned(a)) return (b.pinnedAt || 0) - (a.pinnedAt || 0);
            if (sortOrder === 'donations') {
                return donationAmount(b) - donationAmount(a) || (b.created || 0) - (a.created || 0);
            }
            return (b.created || 0) - (a.created || 0);
        });
        return filtered;
    }, [roots, replyMap, kindFilter, search, projectComments, sortOrder]);
    const visibleRoots = filteredRoots.slice(0, rootLimit);

    return (
        <div className={styles.thread}>
            {(repliesOnly || disabled) && errorFor('general') ? (
                <Notice variant="error">{errorFor('general')}</Notice>
            ) : null}
            {repliesOnly && !disabled ? null : disabled ? (
                <>
                    {composerAction ? (
                        <div className={styles.disabledComposerAction}>{composerAction}</div>
                    ) : null}
                    <Notice variant="info">{disabledReason || communityText('Comments are turned off.')}</Notice>
                </>
            ) : (
                <InlineComposer
                    user={user}
                    value={content}
                    onChange={value => {
                        setContent(value);
                        writeSessionDraft(`comment:${draftKeyRef.current}`, value);
                    }}
                    onSubmit={() => (user ? submit(content, null, kind) : submitAfterLogin(content, null, kind))}
                    placeholder={communityText('Add a comment')}
                    ariaLabel={communityText('Add a comment')}
                    busy={busy}
                    error={errorFor('root') || (replyTo === null ? errorFor('general') : null)}
                    kind={projectComments ? kind : null}
                    onKindChange={projectComments ? setKind : null}
                    composerAction={composerAction}
                    donation={donation}
                    onDonationChange={user && source.donationIntent && donationRecipient &&
                        !sameUser(donationRecipient, user.username) ? setDonation : null}
                    donationRecipient={donationRecipient}
                />
            )}

            {projectComments && comments.length > 7 ? (
                <div className={styles.commentTools}>
                    <label className={styles.searchField}>
                        <Search size={15} aria-hidden="true" />
                        <input
                            type="search"
                            value={search}
                            placeholder={communityText('Search comments')}
                            aria-label={communityText('Search comments')}
                            onChange={event => {
                                setSearch(event.target.value);
                                setRootLimit(ROOT_PAGE);
                            }}
                        />
                    </label>
                    <SelectMenu
                        compact
                        options={[
                            {value: 'all', label: communityText('All types')},
                            ...commentKindOptions(communityText)
                        ]}
                        value={kindFilter}
                        className={styles.filterMenu}
                        plain
                        ariaLabel={communityText('Filter comments by type')}
                        onChange={nextKind => {
                            setKindFilter(nextKind);
                            setRootLimit(ROOT_PAGE);
                        }}
                        width={180}
                    />
                    <SelectMenu
                        compact
                        options={[
                            {value: 'newest', label: communityText('Newest')},
                            {value: 'donations', label: communityText('Highest donations')}
                        ]}
                        value={sortOrder}
                        className={styles.sortMenu}
                        plain
                        ariaLabel={communityText('Sort comments')}
                        onChange={nextSort => {
                            setSortOrder(nextSort);
                            setRootLimit(ROOT_PAGE);
                        }}
                        width={180}
                    />
                </div>
            ) : null}

            {filteredRoots.length ? (
                <>
                    {visibleRoots.map(comment => (
                        <div
                            key={comment.id}
                            id={`comment-group-${comment.id}`}
                            className={`${styles.commentGroup} ${comment.pinned ? styles.commentGroupPinned : ''}`}
                        >
                            <MemoCommentRow
                                comment={comment}
                                id={`comment-id-${comment.id}`}
                                authorBadge={authorBadgeFor(comment.author)}
                                onReply={() => openReply(comment.id)}
                                onDelete={() => {
                                    setError(null);
                                    setDeleteId(comment.id);
                                }}
                                onEdit={() => {
                                    setError(null);
                                    setEditingId(comment.id);
                                    setEditText(comment.content || '');
                                }}
                                onSaveEdit={() => saveEdit(comment.id)}
                                onCancelEdit={() => setEditingId(null)}
                                editText={editingId === comment.id ? editText : ''}
                                onEditTextChange={setEditText}
                                onReact={type => react(comment.id, type)}
                                onPin={() => pin(comment.id, !comment.pinned)}
                                onReport={() => setReportId({id: comment.id, author: comment.author})}
                                canReply={canReply}
                                canDelete={canDelete(comment)}
                                canEdit={canEdit(comment)}
                                canPin={canPinComment(comment)}
                                canIssue={canIssueComment(comment)}
                                canTrackIssue={Boolean(issues && issues.enabled)}
                                onIssue={state => setIssue(comment.id, state)}
                                issueBusy={Boolean(issueIds[comment.id])}
                                issueLink={issues && issues.href && commentIssueState(comment) ?
                                    issues.href(commentIssueNumber(comment)) : null}
                                editing={editingId === comment.id}
                                editBusy={editBusy}
                                canReport={canReport(comment)}
                                deleting={removingId === comment.id}
                                reacting={blocked || Boolean(reactingIds[comment.id])}
                                pinning={Boolean(pinningIds[comment.id])}
                            />
                            <div className={styles.replies}>
                                {(() => {
                                    const all = repliesOf(comment.id);
                                    const limit = replyLimits[comment.id] ?? INITIAL_LIMIT;
                                    const visible = all.slice(0, limit);
                                    const hidden = all.length - visible.length;
                                    return (
                                        <>
                                            {visible.map(reply => (
                                                <MemoCommentRow
                                                    key={reply.id}
                                                    comment={reply}
                                                    id={`comment-id-${reply.id}`}
                                                    authorBadge={authorBadgeFor(reply.author)}
                                                    isReply
                                                    canReply={canReply}
                                                    canDelete={canDelete(reply)}
                                                    canEdit={canEdit(reply)}
                                                    editing={editingId === reply.id}
                                                    editBusy={editBusy}
                                                    canReport={canReport(reply)}
                                                    deleting={removingId === reply.id}
                                                    reacting={blocked || Boolean(reactingIds[reply.id])}
                                                    onReply={() => openReply(comment.id, `@${reply.author} `)}
                                                    onDelete={() => {
                                                        setError(null);
                                                        setDeleteId(reply.id);
                                                    }}
                                                    onEdit={() => {
                                                        setError(null);
                                                        setEditingId(reply.id);
                                                        setEditText(reply.content || '');
                                                    }}
                                                    onSaveEdit={() => saveEdit(reply.id)}
                                                    onCancelEdit={() => setEditingId(null)}
                                                    editText={editingId === reply.id ? editText : ''}
                                                    onEditTextChange={setEditText}
                                                    onReact={type => react(reply.id, type)}
                                                    onPin={() => pin(reply.id, !reply.pinned)}
                                                    onReport={() => setReportId({id: reply.id, author: reply.author})}
                                                />
                                            ))}
                                            {hidden > 0 ? (
                                                <button
                                                    type="button"
                                                    className={styles.showMore}
                                                    onClick={() => showMoreReplies(comment.id)}
                                                >
                                                    {hidden === 1 ?
                                                        communityText('Show 1 more reply') :
                                                        communityText('Show {value1} more replies', {value1: hidden})}
                                                </button>
                                            ) : all.length > INITIAL_LIMIT ? (
                                                <button
                                                    type="button"
                                                    className={styles.showMore}
                                                    onClick={() => hideReplies(comment.id)}
                                                >{communityText('Hide replies')}</button>
                                            ) : null}
                                        </>
                                    );
                                })()}
                                {replyTo === comment.id && user ? (
                                    <InlineComposer
                                        small
                                        user={user}
                                        value={replyText}
                                        onChange={setReplyText}
                                        onSubmit={() => submit(replyText, comment.id)}
                                        onCancel={() => setReplyTo(null)}
                                        placeholder={communityText('Reply to {value1}', {value1: comment.author})}
                                        ariaLabel={communityText('Write a reply')}
                                        busy={busy}
                                        error={errorFor(comment.id)}
                                    />
                                ) : null}
                            </div>
                        </div>
                    ))}
                    {visibleRoots.length < filteredRoots.length ? (
                        <button
                            type="button"
                            className={`${styles.showMore} ${styles.rootMore}`}
                            onClick={() => setRootLimit(limit => limit + ROOT_PAGE)}
                        >
                            {communityText('Show {value1} more comments', {
                                value1: Math.min(ROOT_PAGE, filteredRoots.length - visibleRoots.length)
                            })}
                        </button>
                    ) : nextOffset < totalRoots ? (
                        <button
                            type="button"
                            className={`${styles.showMore} ${styles.rootMore}`}
                            disabled={loadingMore}
                            onClick={loadMore}
                        >
                            {loadingMore ? communityText('Loading…') :
                                communityText('Show {value1} more comments', {
                                    value1: Math.min(ROOT_PAGE, totalRoots - nextOffset)
                                })}
                        </button>
                    ) : null}
                    {moreFailed ? (
                        <Notice variant="error" className={styles.message}>
                            {communityText('Could not load more comments. Try again.')}
                        </Notice>
                    ) : null}
                </>
            ) : (
                <React.Fragment>
                    {loadingComments ? (
                        <StatusMessage compact>{communityText('Loading comments…')}</StatusMessage>
                    ) : null}
                    {!loadingComments && loadFailed ? (
                        <StatusMessage compact error onRetry={load}>
                            {communityText('Comments could not be loaded right now.')}
                        </StatusMessage>
                    ) : null}
                    {!loadingComments && !loadFailed && comments.length ? (
                        <EmptyState compact icon={Search} title={communityText('No matching comments')}>
                            {communityText('No comments match those filters.')}
                        </EmptyState>
                    ) : null}
                    {repliesOnly && !loadingComments && !loadFailed && !comments.length ? (
                        <Notice>{communityText('This discussion is no longer available.')}</Notice>
                    ) : null}
                    {!repliesOnly && !disabled && !loadingComments && !loadFailed && !comments.length ? (
                        <EmptyState compact icon={MessageSquare} title={communityText('No comments yet')}>
                            {communityText('Be the first to leave a comment.')}
                        </EmptyState>
                    ) : null}
                </React.Fragment>
            )}
            {reportId ? (
                <ReportModal
                    type="comment"
                    target={reportId.id}
                    context={reportContext}
                    targetUser={reportId.author}
                    onClose={() => setReportId(null)}
                />
            ) : null}
            {deleteComment ? (
                <ConfirmModal
                    destructive
                    icon={Trash2}
                    title={communityText('Delete comment?')}
                    confirmLabel={communityText('Delete comment')}
                    busy={removingId !== null}
                    busyLabel={communityText('Deleting…')}
                    error={errorFor('delete')}
                    onConfirm={() => remove(deleteComment.id)}
                    onCancel={() => setDeleteId(null)}
                >
                    <p className={styles.modalText}>
                        {deleteComment.parent ?
                            communityText('This comment will be deleted permanently.') :
                            communityText('This comment and its replies will be deleted permanently.')}
                    </p>
                    <p className={styles.commentPreview}>{deleteComment.content}</p>
                </ConfirmModal>
            ) : null}
        </div>
    );
};

export default CommentThread;
