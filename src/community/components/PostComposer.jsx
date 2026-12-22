import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {Clock, Image, ListChecks, ListPlus, Megaphone, Plus, Send, UserRound, X} from 'lucide-react';
import api from '../api';
import rotur from '../rotur.js';
import {attachmentLimit, postLimit, useClawPostLength} from '../claw-limits.js';
import {madeWithProject} from '../claw-links.js';
import {formatDateTime} from '../format';
import {postAudienceUrl} from '../claw-posts.js';
import {
    clearDraftNonce, draftNonce, readSessionDraft, readThreadDraft, writeSessionDraft, writeThreadDraft
} from '../session-draft.js';
import {ATTACHMENT_TYPES, uploadPostAttachment} from '../post-upload.js';
import Button from './ui/Button.jsx';
import Notice from './ui/Notice.jsx';
import GifPicker from './GifPicker.jsx';
import PostAttachment from './PostAttachment.jsx';
import PostProjectCard from './PostProjectCard.jsx';
import QuotedPost from './QuotedPost.jsx';
import styles from './PostComposer.module.css';

const localDateTimeValue = time => {
    const date = new Date(time);
    date.setSeconds(0, 0);
    return new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().slice(0, 16);
};

const THREAD_MAX = 25;
const emptyPart = (content = '') => ({content: content || '', attachments: [], poll: null});
const freshThread = content => ({parts: [emptyPart(content)], active: 0});
const savedPart = part => ({
    content: String((part && part.content) || ''),
    attachments: part && Array.isArray(part.attachments) ? part.attachments.map(String) : [],
    poll: part && Array.isArray(part.poll) ? part.poll.map(String) : null
});
const loadDraft = (key, initialContent) => {
    const saved = readThreadDraft(key);
    if (!saved) return {thread: freshThread(readSessionDraft(key) || initialContent), sent: null};
    return {
        thread: {parts: saved.parts.slice(0, THREAD_MAX).map(savedPart), active: 0},
        sent: saved.sent && saved.sent.lastId ? saved.sent : null
    };
};
const storeDraft = (key, parts, sent) => {
    const [first] = parts;
    const simple = parts.length === 1 && !sent && !first.attachments.length && !first.poll;
    writeSessionDraft(key, simple ? first.content : '');
    writeThreadDraft(key, simple ? null : {parts, sent});
};
const pollReady = poll => !poll || poll.filter(value => value.trim()).length >= 2;
const partReady = (part, maxLength) => Boolean(part.content.trim() || part.attachments.length || part.poll) &&
    part.content.length <= maxLength && pollReady(part.poll);
const partOptions = part => {
    const options = {};
    if (part.attachments.length === 1) options.attachment = part.attachments[0];
    else if (part.attachments.length > 1) options.attachments = part.attachments;
    if (part.poll) options.poll = part.poll.map(value => value.trim()).filter(Boolean);
    return options;
};

const partFingerprint = part => {
    let hash = 2166136261;
    for (const character of JSON.stringify([part.content.trim(), part.attachments, part.poll])) {
        hash ^= character.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
};

const ThreadPart = ({part, index, disabled, onEdit, onRemove}) => {
    const {text: communityText} = useCommunityText();
    const text = part.content.trim();
    return (
        <li className={styles.part}>
            <button type="button" disabled={disabled} onClick={onEdit} className={styles.partText}>
                {text || (part.poll ? communityText('Poll') : communityText('Media'))}
            </button>
            <button
                type="button"
                disabled={disabled}
                onClick={onRemove}
                aria-label={communityText('Remove post {value1} from the thread', {value1: index + 1})}
                title={communityText('Remove post {value1} from the thread', {value1: index + 1})}
            ><X size={14} /></button>
        </li>
    );
};

ThreadPart.propTypes = {
    part: PropTypes.shape({
        content: PropTypes.string.isRequired,
        attachments: PropTypes.arrayOf(PropTypes.string).isRequired,
        poll: PropTypes.arrayOf(PropTypes.string)
    }).isRequired,
    index: PropTypes.number.isRequired,
    disabled: PropTypes.bool,
    onEdit: PropTypes.func.isRequired,
    onRemove: PropTypes.func.isRequired
};

const PostComposer = ({
    user, onPosted, profileOnly = false, allowProfileOnly = true, initialContent = '', madeWith = null, bare = false,
    quote = null, replyTo = null, postAs = '', postAsTier = ''
}) => {
    const {text: communityText} = useCommunityText();
    const fileInput = useRef(null);
    const submitInFlight = useRef(false);
    let draftScope = profileOnly ? 'profile' : 'feed';
    if (postAs) draftScope = `as:${postAs.toLowerCase()}`;
    else if (madeWith) draftScope = `project:${madeWith.ref}`;
    else if (quote) draftScope = `quote:${quote.id}`;
    else if (replyTo) draftScope = `reply:${replyTo.id}`;
    const draftKey = `post:${user.username || ''}:${draftScope}`;
    const [initial] = useState(() => loadDraft(draftKey, initialContent));
    const sent = useRef(initial.sent);
    const [thread, setThread] = useState(initial.thread);
    const {parts, active} = thread;
    const [opened, setOpened] = useState(!replyTo);
    const {content, attachments, poll} = parts[active];
    const [onProfile, setOnProfile] = useState(profileOnly);
    const [project, setProject] = useState(madeWith);
    const [scheduledFor, setScheduledFor] = useState('');
    const [gifPickerOpen, setGifPickerOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [progress, setProgress] = useState(0);
    const [dragging, setDragging] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const draftKeyRef = useRef(draftKey);
    useEffect(() => {
        if (draftKeyRef.current === draftKey) return;
        draftKeyRef.current = draftKey;
        const draft = loadDraft(draftKey, initialContent);
        sent.current = draft.sent;
        setThread(draft.thread);
    }, [draftKey]);
    const setField = (field, value) => setThread(current => ({
        ...current,
        parts: current.parts.map((part, index) => (index === current.active ? {
            ...part, [field]: typeof value === 'function' ? value(part[field]) : value
        } : part))
    }));
    const setAttachments = value => setField('attachments', value);
    const setPoll = value => setField('poll', value);
    const storedThread = useRef(thread);
    useEffect(() => {
        if (storedThread.current === thread) return;
        storedThread.current = thread;
        storeDraft(draftKey, thread.parts, sent.current);
    }, [thread]);
    const releaseSubmit = () => {
        submitInFlight.current = false;
    };
    const tier = user.subscription || user.tier || '';
    const memberLength = useClawPostLength(user);
    const maxLength = postAs ? postLimit(postAsTier) : memberLength;
    const maxAttachments = attachmentLimit(postAs ? postAsTier : tier);
    const pollValid = pollReady(poll);
    const threaded = parts.length > 1;
    const canPost = !busy && !uploading && parts.every(part => partReady(part, maxLength));
    const canAddPart = canPost && !postAs && !scheduledFor && !onProfile && parts.length < THREAD_MAX;
    const addPart = () => {
        setThread({
            parts: [...parts.slice(0, active + 1), emptyPart(), ...parts.slice(active + 1)],
            active: active + 1
        });
        setGifPickerOpen(false);
    };
    const editPart = index => {
        if (content || attachments.length || poll) {
            setThread({parts, active: index});
            return;
        }
        setThread({
            parts: parts.filter((_, item) => item !== active),
            active: index > active ? index - 1 : index
        });
    };
    const removePart = index => {
        const next = parts.filter((_, item) => item !== index);
        setThread({parts: next, active: index < active ? active - 1 : Math.min(active, next.length - 1)});
    };
    const attachmentLimitMessage = () => (maxAttachments === 1 ?
        communityText('Your account can add one attachment.') :
        communityText('Your account can add up to {value1} attachments.', {value1: maxAttachments}));

    const addFiles = async filesValue => {
        const files = Array.from(filesValue || []).slice(0, Math.max(0, maxAttachments - attachments.length));
        if (!files.length) {
            if (attachments.length >= maxAttachments) setError(attachmentLimitMessage());
            return;
        }
        setUploading(true);
        setProgress(0);
        setError('');
        try {
            const uploaded = [];
            for (const file of files) uploaded.push(await uploadPostAttachment(file, setProgress));
            setAttachments(current => [...current, ...uploaded].slice(0, maxAttachments));
        } catch (cause) {
            setError(cause.message || communityText('Could not upload this attachment.'));
        } finally {
            setUploading(false);
        }
    };
    const chooseFiles = event => {
        addFiles(event.target.files);
        event.target.value = '';
    };
    const selectGif = url => {
        if (attachments.length >= maxAttachments) {
            setError(attachmentLimitMessage());
            return;
        }
        setAttachments(current => (current.includes(url) ? current : [...current, url]));
        setGifPickerOpen(false);
    };
    const send = (part, first) => {
        if (postAs) {
            return api.postAsMistWarp({
                content: part.content.trim(),
                attachments: part.attachments,
                poll: part.poll ? part.poll.map(value => value.trim()).filter(Boolean) : null
            }, {
                idempotencyKey: `${draftNonce(draftKey)}-${partFingerprint(part)}`
            }).then(data => ({...(data && data.post), user: postAs}));
        }
        const options = partOptions(part);
        const parent = sent.current ? sent.current.lastId : replyTo && replyTo.id;
        if (first && project) options.madeWith = project;
        if (parent) return rotur.replyToPost(parent, part.content.trim(), options);
        options.profileOnly = onProfile;
        if (quote) options.quoteOf = quote.id;
        if (scheduledFor) options.scheduledFor = new Date(scheduledFor).getTime();
        return rotur.createPost(part.content.trim(), options);
    };
    const reset = () => {
        sent.current = null;
        storeDraft(draftKey, [emptyPart()], null);
        clearDraftNonce(draftKey);
        setThread(freshThread());
        setScheduledFor('');
        setGifPickerOpen(false);
    };
    const submit = async event => {
        event.preventDefault();
        if (!canPost || submitInFlight.current) return;
        submitInFlight.current = true;
        setBusy(true);
        setError('');
        setNotice('');
        let posted = null;
        let left = parts;
        try {
            while (left.length) {
                const created = (await send(left[0], !sent.current)) || {};
                if (created.scheduled || scheduledFor) {
                    setNotice(communityText('Scheduled for {value1}', {
                        value1: formatDateTime(new Date(scheduledFor).getTime() || created.scheduledFor)
                    }));
                } else {
                    const post = {...created, user: created.user || user.username};
                    sent.current = {first: sent.current ? sent.current.first : post, lastId: created.id};
                }
                left = left.slice(1);
                if (left.length) storeDraft(draftKey, left, sent.current);
                if (left.length && !created.id) throw new Error(communityText('Could not publish this post.'));
            }
            posted = sent.current && sent.current.first;
            reset();
        } catch (cause) {
            if (left.length < parts.length) {
                setThread({parts: left, active: 0});
            }
            const reason = cause.message || communityText('Could not publish this post.');
            setError(sent.current ?
                communityText('Part of the thread is up. The rest is still here to try again. {value1}', {
                    value1: reason
                }) : reason);
        } finally {
            releaseSubmit();
            setBusy(false);
        }
        if (posted) onPosted(posted);
    };
    const handlePaste = event => {
        const files = Array.from(event.clipboardData?.items || [])
            .filter(item => item.kind === 'file')
            .map(item => item.getAsFile())
            .filter(Boolean);
        if (!files.length) return;
        event.preventDefault();
        addFiles(files);
    };
    let placeholder = onProfile ? communityText('Post something to your profile') : communityText('Post something');
    if (postAs) placeholder = communityText('Post something as {value1}', {value1: `@${postAs}`});
    if (replyTo) placeholder = communityText('Post your reply');
    else if (quote) placeholder = communityText('Add a comment');
    if (active > 0 || sent.current) placeholder = communityText('Add another post');
    let submitLabel = replyTo ? communityText('Reply') : communityText('Post');
    if (threaded) submitLabel = communityText('Post all {value1}', {value1: parts.length});
    const renderPart = (part, index) => (
        <ThreadPart
            key={index}
            part={part}
            index={index}
            disabled={busy || uploading}
            onEdit={() => editPart(index)}
            onRemove={() => removePart(index)}
        />
    );
    const defaultSchedule = () => localDateTimeValue(Date.now() + 3600000);

    return (
        <form
            className={classNames(styles.composer, {
                [styles.bare]: bare, [styles.dragging]: dragging, [styles.reply]: replyTo
            })}
            onSubmit={submit}
            onFocus={() => setOpened(true)}
            onDragOver={event => {
                event.preventDefault();
                setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => {
                event.preventDefault();
                setDragging(false);
                addFiles(event.dataTransfer.files);
            }}
        >
            {active > 0 ? (
                <ol className={styles.parts}>{parts.slice(0, active).map(renderPart)}</ol>
            ) : null}
            <textarea
                value={content}
                maxLength={maxLength}
                disabled={busy}
                placeholder={placeholder}
                aria-label={replyTo ? communityText('Post your reply') : communityText('Post content')}
                onPaste={handlePaste}
                onChange={event => {
                    setField('content', event.target.value);
                }}
            />
            <input
                hidden
                ref={fileInput}
                type="file"
                multiple={maxAttachments > 1}
                accept={ATTACHMENT_TYPES.join(',')}
                onChange={chooseFiles}
            />
            {project && madeWithProject({made_with: project}) ? (
                <div className={styles.project}>
                    <PostProjectCard project={madeWithProject({made_with: project})} compact />
                    <button
                        type="button"
                        onClick={() => setProject(null)}
                        aria-label={communityText('Remove the project card')}
                        title={communityText('Remove the project card')}
                    ><X size={14} /></button>
                </div>
            ) : null}
            {uploading ? (
                <div className={styles.upload}>
                    <span style={{width: `${progress}%`}} />
                    <small>{communityText('Uploading… {value1}%', {value1: progress})}</small>
                </div>
            ) : null}
            {attachments.length ? (
                <div className={styles.attachments} data-count={attachments.length}>
                    {attachments.map((url, index) => (
                        <div className={styles.attachment} key={url}>
                            <PostAttachment url={url} />
                            <button
                                type="button"
                                onClick={() => setAttachments(current => current.filter((_, item) => item !== index))}
                                aria-label={communityText('Remove attachment')}
                            ><X size={14} /></button>
                        </div>
                    ))}
                </div>
            ) : null}
            {poll ? (
                <div className={styles.pollEditor}>
                    {poll.map((option, index) => (
                        <div key={index}>
                            <input
                                value={option}
                                maxLength={80}
                                placeholder={communityText('Option {value1}', {value1: index + 1})}
                                aria-label={communityText('Option {value1}', {value1: index + 1})}
                                onChange={event => {
                                    const nextValue = event.target.value;
                                    setPoll(current => current.map((value, item) => (
                                        item === index ? nextValue : value
                                    )));
                                }}
                            />
                            {poll.length > 2 ? (
                                <button
                                    type="button"
                                    onClick={() => setPoll(current => current.filter((_, item) => item !== index))}
                                    aria-label={communityText('Remove option {value1}', {value1: index + 1})}
                                ><X size={14} /></button>
                            ) : null}
                        </div>
                    ))}
                    {pollValid ? null : (
                        <small className={styles.pollHint}>{communityText('Add at least 2 options')}</small>
                    )}
                    {poll.length < 6 ? (
                        <button type="button" onClick={() => setPoll(current => [...current, ''])}>
                            <Plus size={14} />
                            {communityText('Add option')}
                        </button>
                    ) : null}
                </div>
            ) : null}
            {scheduledFor ? (
                <label className={styles.schedule}>
                    <Clock size={14} />
                    {communityText('Publish at')}
                    <input
                        type="datetime-local"
                        value={scheduledFor}
                        min={localDateTimeValue(Date.now())}
                        onChange={event => setScheduledFor(event.target.value)}
                    />
                </label>
            ) : null}
            {quote && active === 0 && !sent.current ? <QuotedPost post={quote} compact /> : null}
            {active < parts.length - 1 ? (
                <ol className={styles.parts} start={active + 2}>
                    {parts.slice(active + 1).map((part, index) => renderPart(part, active + 1 + index))}
                </ol>
            ) : null}
            {gifPickerOpen ? <GifPicker onSelect={selectGif} onClose={() => setGifPickerOpen(false)} /> : null}
            <div className={styles.foot} hidden={!opened && !content}>
                <div className={styles.tools}>
                    <button
                        type="button"
                        disabled={uploading || attachments.length >= maxAttachments}
                        onClick={() => fileInput.current.click()}
                        title={communityText('Attach images or video')}
                    ><Image size={16} /><span>{communityText('Media')}</span></button>
                    <button
                        type="button"
                        className={gifPickerOpen ? styles.active : ''}
                        disabled={uploading || attachments.length >= maxAttachments}
                        onClick={() => setGifPickerOpen(value => !value)}
                        aria-expanded={gifPickerOpen}
                    ><strong>{communityText('GIF')}</strong></button>
                    <button
                        type="button"
                        className={poll ? styles.active : ''}
                        onClick={() => setPoll(current => (current ? null : ['', '']))}
                        title={communityText('Add a poll')}
                    ><ListChecks size={16} /><span>{communityText('Poll')}</span></button>
                    {replyTo || postAs ? null : (
                        <button
                            type="button"
                            className={scheduledFor ? styles.active : ''}
                            disabled={threaded || Boolean(sent.current)}
                            onClick={() => setScheduledFor(current => (current ? '' : defaultSchedule()))}
                            title={communityText('Schedule post')}
                        ><Clock size={16} /><span>{communityText('Schedule')}</span></button>
                    )}
                    {postAs ? null : (
                        <button
                            type="button"
                            disabled={!canAddPart}
                            onClick={addPart}
                            title={communityText('Add to thread')}
                        ><ListPlus size={16} /><span>{communityText('Thread')}</span></button>
                    )}
                    {allowProfileOnly && !replyTo && !postAs ? (
                        <button
                            type="button"
                            className={onProfile ? styles.active : ''}
                            aria-pressed={onProfile}
                            disabled={threaded || Boolean(sent.current)}
                            onClick={() => setOnProfile(value => !value)}
                            title={communityText('Only show this post on your profile')}
                        ><UserRound size={16} /><span>{communityText('Profile only')}</span></button>
                    ) : null}
                </div>
                <span className={styles.meta}>
                    {onProfile && !replyTo ? (
                        <span className={styles.destination}>
                            <UserRound size={13} aria-hidden="true" />
                            {communityText('Posts to your profile only')}
                        </span>
                    ) : null}
                    {postAs ? (
                        <span className={styles.destination}>
                            <Megaphone size={13} aria-hidden="true" />
                            {communityText('Posts as {value1}', {value1: `@${postAs}`})}
                        </span>
                    ) : null}
                    {onProfile || replyTo || postAs ? null : (
                        <a
                            className={styles.destination}
                            href={postAudienceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                        >{communityText('Who can see my posts?')}</a>
                    )}
                    <span className={content.length >= maxLength ? styles.over : ''}>{content.length}/{maxLength}</span>
                </span>
                <Button type="submit" variant="primary" busy={busy} disabled={!canPost}>
                    <Send size={15} />
                    {submitLabel}
                </Button>
            </div>
            {error ? <Notice variant="error" className={styles.message}>{error}</Notice> : null}
            {notice ? (
                <Notice variant="success" className={styles.message} onDismiss={() => setNotice('')}>
                    {notice}
                </Notice>
            ) : null}
        </form>
    );
};

PostComposer.propTypes = {
    user: PropTypes.object.isRequired,
    onPosted: PropTypes.func.isRequired,
    profileOnly: PropTypes.bool,
    allowProfileOnly: PropTypes.bool,
    initialContent: PropTypes.string,
    madeWith: PropTypes.shape({
        app: PropTypes.string,
        kind: PropTypes.string,
        ref: PropTypes.string,
        url: PropTypes.string,
        title: PropTypes.string,
        image: PropTypes.string
    }),
    bare: PropTypes.bool,
    quote: PropTypes.object,
    replyTo: PropTypes.shape({id: PropTypes.string.isRequired}),
    postAs: PropTypes.string,
    postAsTier: PropTypes.string
};

export {attachmentLimit, localDateTimeValue, postLimit};
export default PostComposer;
