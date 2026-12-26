import PropTypes from 'prop-types';
import React, {useEffect, useState} from 'react';
import {MessageSquare, Trash2} from 'lucide-react';
import {useUser} from '../UserContext.jsx';
import {useCommunityIntl} from '../i18n.jsx';
import rotur from '../rotur';
import {CommentRow, InlineComposer, groupComments} from './CommentThread.jsx';
import ReportModal from './ReportModal.jsx';
import ConfirmModal from './ui/ConfirmModal.jsx';
import EmptyState from './ui/EmptyState.jsx';
import Button from './ui/Button.jsx';
import Notice from './ui/Notice.jsx';
import styles from './CommentThread.module.css';

const ProfileComments = ({username}) => {
    const {user, login, loading} = useUser();
    const {text} = useCommunityIntl();
    const [thread, setThread] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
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
        if (busy) return;
        setBusy(true);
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

    const cancel = () => {
        setAction(null);
        setError('');
    };
    const begin = (kind, row, value = '') => {
        setError('');
        setInput(value);
        setAction({kind, row});
    };
    const submit = () => run(async () => {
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
            cancel();
        }
        await load();
    });

    const {roots, replyMap} = groupComments(thread ? thread.comments : []);
    const renderRow = row => (
        <CommentRow
            key={row.id}
            id={`comment-id-${row.id}`}
            isReply={Boolean(row.parent)}
            comment={{
                author: row.username,
                content: row.text,
                created: row.created,
                edited: row.edited,
                pinned: row.pinned
            }}
            maxLength={1000}
            canReply={user && thread.can_comment && !action && !busy}
            canEdit={user && thread.can_comment && row.mine && !action && !busy}
            canDelete={user && (row.mine || thread.owner) && !action && !busy}
            canReport={user && !row.mine && !action && !busy}
            onReply={() => begin('reply', row, row.parent ? `@${row.username} ` : '')}
            onDelete={() => begin('delete', row)}
            onReport={() => begin('report', row)}
            onEdit={() => begin('edit', row, row.text)}
            editing={action && action.kind === 'edit' && action.row.id === row.id}
            editText={input}
            editBusy={busy}
            onEditTextChange={setInput}
            onSaveEdit={submit}
            onCancelEdit={cancel}
        />
    );
    const deleting = action && action.kind === 'delete';
    const replyingTo = action && action.kind === 'reply' && (action.row.parent || action.row.id);

    return (
        <div className={styles.thread}>
            {error && !deleting ? <Notice variant="error">{error}</Notice> : null}
            {!thread && !busy && error ? <Button onClick={() => run(() => load())}>{text('Retry')}</Button> : null}
            {thread && !thread.enabled ? <Notice variant="info">{text('Comments are turned off.')}</Notice> : null}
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
                <InlineComposer
                    user={user}
                    value={draft}
                    maxLength={1000}
                    onChange={setDraft}
                    onSubmit={submit}
                    placeholder={text('Add a comment')}
                    ariaLabel={text('Add a comment')}
                    busy={busy}
                    composerAction={<span>{text('Posting as @{value1} across Rotur', {value1: user.username})}</span>}
                />
            ) : null}
            {roots.map(root => (
                <div key={root.id} className={styles.commentGroup}>
                    {renderRow(root)}
                    <div className={styles.replies}>
                        {(replyMap.get(root.id) || []).map(renderRow)}
                        {replyingTo === root.id ? (
                            <InlineComposer
                                small
                                user={user}
                                value={input}
                                maxLength={1000}
                                onChange={setInput}
                                onSubmit={submit}
                                onCancel={cancel}
                                placeholder={text('Reply to {value1}', {value1: root.username})}
                                ariaLabel={text('Write a reply')}
                                busy={busy}
                            />
                        ) : null}
                    </div>
                </div>
            ))}
            {thread && thread.can_comment && !roots.length ? (
                <EmptyState compact icon={MessageSquare} title={text('No comments yet')}>
                    {text('Be the first to leave a comment.')}
                </EmptyState>
            ) : null}
            {thread && thread.next_cursor ? (
                <button
                    type="button"
                    className={`${styles.showMore} ${styles.rootMore}`}
                    disabled={busy || Boolean(action)}
                    onClick={() => run(() => load(thread.next_cursor))}
                >{text('More comments')}</button>
            ) : null}
            {action && action.kind === 'report' ? (
                <ReportModal
                    type="comment"
                    target={action.row.id}
                    onReport={reason => rotur.reportProfileComment(user.username, action.row.id, reason)}
                    onClose={cancel}
                />
            ) : null}
            {deleting ? (
                <ConfirmModal
                    destructive
                    icon={Trash2}
                    title={text('Delete comment?')}
                    confirmLabel={text('Delete comment')}
                    busy={busy}
                    busyLabel={text('Deleting…')}
                    error={error}
                    onConfirm={submit}
                    onCancel={cancel}
                >
                    <p className={styles.modalText}>{action.row.parent ?
                        text('This comment will be deleted permanently.') :
                        text('This comment and its replies will be deleted permanently.')}</p>
                    <p className={styles.commentPreview}>{action.row.text}</p>
                </ConfirmModal>
            ) : null}
        </div>
    );
};

ProfileComments.propTypes = {username: PropTypes.string.isRequired};

export default ProfileComments;
