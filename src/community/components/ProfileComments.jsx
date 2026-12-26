import PropTypes from 'prop-types';
import React, {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {useUser} from '../UserContext.jsx';
import {useCommunityIntl} from '../i18n.jsx';
import {timeAgo} from '../format';
import rotur from '../rotur';
import Avatar from './Avatar.jsx';
import Button from './ui/Button.jsx';
import Notice from './ui/Notice.jsx';
import styles from './ProfileComments.module.css';

const ProfileComments = ({username}) => {
    const {user, login, loading} = useUser();
    const {text} = useCommunityIntl();
    const [thread, setThread] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [reported, setReported] = useState(false);
    const [permission, setPermission] = useState(false);
    const [action, setAction] = useState(null);
    const [draft, setDraft] = useState('');
    const [input, setInput] = useState('');

    const load = async cursor => {
        let next;
        try {
            next = await rotur.profileComments(username, cursor);
        } catch (err) {
            if (err.status !== 404 || cursor) throw err;
            if (user && await rotur.commentPermission(false)) throw err;
            setThread({comments: [], enabled: true, can_comment: false});
            setPermission(Boolean(user));
            return;
        }
        if (cursor) {
            const known = new Set(thread.comments.map(row => row.id));
            next.comments = [...thread.comments, ...next.comments.filter(row => !known.has(row.id))];
        }
        setThread(next);
        if (user && (next.enabled || user.username === username) && !next.can_comment) {
            setPermission(!await rotur.commentPermission(false));
        } else {
            setPermission(false);
        }
    };

    const run = async task => {
        setBusy(true);
        setReported(false);
        setError('');
        try {
            await task();
        } catch (err) {
            setError(err.message || text('Could not load or update profile comments.'));
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        if (!loading) run(() => load());
    }, [loading, username]);

    const submit = event => {
        event.preventDefault();
        if (busy) return;
        run(async () => {
            if (!action) {
                await rotur.postProfileComment(user.username, username, draft.trim());
                setDraft('');
            } else {
                const {kind, row} = action;
                if (kind === 'reply') {
                    await rotur.postProfileComment(user.username, username, input.trim(), row.parent || row.id);
                }
                if (kind === 'edit') await rotur.editProfileComment(user.username, row.id, input.trim());
                if (kind === 'delete') await rotur.deleteProfileComment(user.username, row.id);
                if (kind === 'report') {
                    await rotur.reportProfileComment(user.username, row.id, input.trim());
                    setReported(true);
                }
                setAction(null);
            }
            await load();
        });
    };

    const labels = {reply: text('Reply'), edit: text('Edit'), delete: text('Delete'), report: text('Report')};
    const option = (row, kind) => (
        <button
            type="button"
            disabled={busy || Boolean(action)}
            onClick={() => {
                setAction({row, kind});
                setInput(kind === 'edit' ? row.text : '');
                setError('');
                setReported(false);
            }}
        >{labels[kind]}</button>
    );

    const form = () => {
        const value = action ? input : draft;
        const removing = action && action.kind === 'delete';
        const reporting = action && action.kind === 'report';
        const label = reporting ? text('Why are you reporting this?') : text('Write a comment');
        return (
            <form className={styles.form} onSubmit={submit}>
                {removing ? <p>{text('Delete this comment and its replies?')}</p> : (
                    <textarea
                        aria-label={label}
                        placeholder={label}
                        maxLength={1000}
                        rows={3}
                        value={value}
                        disabled={busy}
                        onChange={event => (action ? setInput : setDraft)(event.target.value)}
                    />
                )}
                <div className={styles.controls}>
                    <Button
                        type="submit"
                        variant={removing ? 'danger' : 'primary'}
                        disabled={busy || (!removing && !value.trim())}
                    >
                        {action ? (action.kind === 'edit' ? text('Save') : labels[action.kind]) : text('Post comment')}
                    </Button>
                    {action ? (
                        <Button disabled={busy} onClick={() => setAction(null)}>{text('Cancel')}</Button>
                    ) : null}
                </div>
            </form>
        );
    };

    return (
        <div className={styles.thread}>
            {error ? <Notice variant="error">{error}</Notice> : null}
            {reported ? <Notice>{text('Report sent to Rotur.')}</Notice> : null}
            {!thread && !busy && error ? <Button onClick={() => run(() => load())}>{text('Retry')}</Button> : null}
            {thread && !thread.enabled ? <p>{text('Comments are turned off.')}</p> : null}
            {thread && thread.enabled && !user ? <Button onClick={login}>{text('Sign in to comment')}</Button> : null}
            {thread && user && permission ? (
                <Button
                    disabled={busy}
                    onClick={() => run(async () => {
                        if (await rotur.commentPermission(true)) await load();
                    })}
                >{text('Allow profile comments on Rotur')}</Button>
            ) : null}
            {thread && thread.can_comment && user && !action ? (
                <React.Fragment>
                    <span>{text('Posting as @{value1} across Rotur', {value1: user.username})}</span>
                    {form()}
                </React.Fragment>
            ) : null}
            {thread && thread.comments.map(row => (
                <article className={row.parent ? styles.reply : styles.comment} key={row.id}>
                    <Avatar username={row.username} size={row.parent ? 28 : 36} />
                    <div>
                        <div className={styles.controls}>
                            <Link to={`/users/${encodeURIComponent(row.username)}`}>@{row.username}</Link>
                            <span>{timeAgo(row.edited || row.created)}</span>
                            {row.pinned ? <span>{text('Pinned')}</span> : null}
                        </div>
                        <p>{row.text}</p>
                        {action && action.row.id === row.id ? form() : user && (
                            <div className={styles.actions}>
                                {thread.can_comment && option(row, 'reply')}
                                {thread.can_comment && row.mine && option(row, 'edit')}
                                {(row.mine || thread.owner) && option(row, 'delete')}
                                {!row.mine && option(row, 'report')}
                            </div>
                        )}
                    </div>
                </article>
            ))}
            {thread && thread.next_cursor ? (
                <Button disabled={busy} onClick={() => run(() => load(thread.next_cursor))}>
                    {text('More comments')}
                </Button>
            ) : null}
        </div>
    );
};

ProfileComments.propTypes = {username: PropTypes.string.isRequired};

export default ProfileComments;
