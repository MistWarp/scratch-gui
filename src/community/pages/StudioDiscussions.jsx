import React, {useEffect, useMemo, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {ArrowLeft, MessageCircle, MessageSquarePlus, Pin, Send} from 'lucide-react';
import useLatest from '../use-latest.js';
import {useCommunityIntl} from '../i18n.jsx';
import {timeAgoText} from '../format.js';
import Avatar from '../components/Avatar.jsx';
import CommentThread from '../components/CommentThread.jsx';
import Button from '../components/ui/Button.jsx';
import Notice from '../components/ui/Notice.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import styles from './Studio.module.css';

export const topicsByActivity = comments => {
    const topics = new Map();
    for (const post of comments) {
        if (!post.parent) topics.set(post.id, {...post, last: post.created, replies: 0});
    }
    for (const post of comments) {
        const topic = topics.get(post.parent);
        if (topic) {
            topic.replies++;
            topic.last = Math.max(topic.last, post.created);
        }
    }
    return Array.from(topics.values()).sort((a, b) =>
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.last - a.last);
};

const NewTopic = ({source, path, cancel}) => {
    const {text} = useCommunityIntl();
    const navigate = useNavigate();
    const beginPost = useLatest();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const submit = async event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const title = fields.get('subject').trim();
        const body = fields.get('message').trim();
        if (!title || !body) return setError(text('Add a title and a message.'));
        const posted = beginPost();
        setBusy(true);
        try {
            const {comment} = await source.add(`${title}\n\n${body}`, null);
            posted(() => {
                cancel();
                navigate(`${path}&topic=${comment.id}`);
            })();
        } catch (e) {
            setError(e.message || text('Could not start this discussion.'));
            setBusy(false);
        }
    };
    return (
        <form className={styles.form} onSubmit={submit}>
            <label>{text('Discussion title')}<input autoFocus required name="subject" maxLength={100} /></label>
            <label>{text('Message')}<textarea required name="message" rows={5} maxLength={398} /></label>
            {error ? <Notice variant="error">{error}</Notice> : null}
            <div className={styles.actions}>
                <Button type="submit" variant="primary" busy={busy}><Send size={16} />{text('Post discussion')}</Button>
                <Button disabled={busy} onClick={cancel}>{text('Cancel')}</Button>
            </div>
        </form>
    );
};

const TopicList = ({source, path, home}) => {
    const {text} = useCommunityIntl();
    const [topics, setTopics] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const [query, setQuery] = useState('');
    useEffect(() => {
        let active = true;
        setTopics(null);
        source.list({all: true}).then(data => {
            if (active) setTopics(topicsByActivity(data.comments || []));
        }).catch(() => {
            if (active) setTopics(false);
        });
        return () => {
            active = false;
        };
    }, [source, attempt]);
    if (topics === false) {
        return (
            <StatusMessage error onRetry={() => setAttempt(attempt + 1)}>
                {text('Could not load discussions.')}
            </StatusMessage>
        );
    }
    if (!topics) return <StatusMessage compact>{text('Loading discussions…')}</StatusMessage>;
    if (!topics.length) {
        return <p className={styles.hint}>{text('No discussions yet. Start by introducing yourself.')}</p>;
    }
    const shown = home ? topics.slice(0, 4) :
        topics.filter(post => `${post.author} ${post.content}`.toLowerCase().includes(query.trim().toLowerCase()));
    return (
        <>
            {!home && topics.length > 4 ? (
                <input
                    className={styles.search}
                    type="search"
                    placeholder={text('Search discussions')}
                    aria-label={text('Search discussions')}
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                />
            ) : null}
            {!shown.length ? <p className={styles.hint}>{text('No discussions match your search.')}</p> : null}
            {shown.map(post => (
                <Link className={styles.row} key={post.id} to={`${path}&topic=${post.id}`}>
                    <Avatar username={post.author} size={36} />
                    <span className={styles.details}>
                        <strong>
                            {post.pinned ? <Pin size={14} aria-label={text('Pinned')} /> : null}
                            {post.content.split('\n')[0]}
                        </strong>
                        <small>{post.author} · {timeAgoText(post.last)}</small>
                    </span>
                    <small><MessageCircle size={14} />{post.replies}</small>
                </Link>
            ))}
        </>
    );
};

const StudioDiscussions = ({space, source, home, topic, disabledReason}) => {
    const {text} = useCommunityIntl();
    const [writing, setWriting] = useState(false);
    const path = `/spaces/${space._id}?tab=discussions`;
    const focused = useMemo(() => ({
        ...source,
        list: async () => {
            const {comments} = await source.list({all: true});
            const target = comments.find(post => post.id === topic);
            const id = target?.parent || topic;
            return {comments: comments.filter(post => post.id === id || post.parent === id)};
        }
    }), [source, topic]);
    if (topic) {
        return (
            <section>
                <Button as={Link} to={path}><ArrowLeft size={16} />{text('All discussions')}</Button>
                <CommentThread
                    key={topic}
                    source={focused}
                    repliesOnly
                    blocked={space.membershipBlocked && !space.canManage}
                    disabled={Boolean(disabledReason)}
                    disabledReason={disabledReason}
                    canModerate={Boolean(space.canManage)}
                    canPin={Boolean(space.canManage)}
                    reportContext={`studio ${space.title}`}
                    draftKey={`space:${space._id}:${topic}`}
                />
            </section>
        );
    }
    return (
        <section>
            <SectionHeading
                icon={MessageCircle}
                title={home ? text('Recent discussions') : text('Discussions')}
                link={home ? path : null}
                actions={!home && !writing && !disabledReason ? (
                    <Button variant="primary" onClick={() => setWriting(true)}>
                        <MessageSquarePlus size={16} />{text('New discussion')}
                    </Button>
                ) : null}
            />
            {!home && disabledReason ? <Notice>{disabledReason}</Notice> : null}
            {writing && !disabledReason ? (
                <NewTopic source={source} path={path} cancel={() => setWriting(false)} />
            ) : null}
            <TopicList source={source} path={path} home={home} />
        </section>
    );
};

export default StudioDiscussions;
