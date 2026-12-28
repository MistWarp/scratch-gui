/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ArrowLeft, CheckCircle, Clock, FileCode2, History, Pencil, Puzzle, RefreshCw, Save, Undo2, XCircle} from 'lucide-react';
import {Link, useNavigate} from 'react-router-dom';
import api from '../../api';
import {formatDateTime} from '../../format.js';
import {useCommunityIntl} from '../../i18n.jsx';
import {useUser} from '../../UserContext.jsx';
import Button from '../ui/Button.jsx';
import Modal from '../ui/Modal.jsx';
import Notice from '../ui/Notice.jsx';
import SectionHeading from '../ui/SectionHeading.jsx';
import StatusMessage from '../ui/StatusMessage.jsx';
import ExtensionBanner from './ExtensionBanner.jsx';
import ExtensionOwnerMenu from './ExtensionOwnerMenu.jsx';
import RemoveVersionButton from './RemoveVersionButton.jsx';
import formStyles from './ExtensionForm.module.css';
import styles from './ExtensionReviews.module.css';

const pending = entry => ['queued', 'reviewing'].includes(entry.status);
const released = entry => ['published', 'retired'].includes(entry.status);

const Notes = ({entry, id, onClose, onSaved}) => {
    const {text: communityText} = useCommunityIntl();
    const [notes, setNotes] = useState(entry.notes || '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const save = async () => {
        setBusy(true);
        try {
            const result = await api.updateVersionNotes(id, entry.submission, notes);
            onSaved(result.notes);
        } catch (failure) {
            setError(failure.message);
            setBusy(false);
        }
    };
    return (
        <Modal
            title={communityText('Release notes for {version}', {version: entry.version})}
            dismissDisabled={busy}
            onClose={onClose}
            actions={(
                <>
                    <Button disabled={busy} onClick={onClose}>{communityText('Cancel')}</Button>
                    <Button variant="primary" busy={busy} onClick={save}>
                        <Save size={16} aria-hidden="true" />
                        {communityText('Save')}
                    </Button>
                </>
            )}
        >
            <div className={formStyles.form}>
                <label>
                    {communityText('What changed')}
                    <textarea maxLength="2000" value={notes} onChange={event => setNotes(event.target.value)} />
                </label>
                {error ? <Notice variant="error">{error}</Notice> : null}
            </div>
        </Modal>
    );
};

Notes.propTypes = {
    entry: PropTypes.object.isRequired,
    id: PropTypes.string.isRequired,
    onClose: PropTypes.func.isRequired,
    onSaved: PropTypes.func.isRequired
};

const ExtensionReviews = ({id, sent, submission}) => {
    const {text: communityText} = useCommunityIntl();
    const {user} = useUser();
    const navigate = useNavigate();
    const [details, setDetails] = useState(null);
    const [error, setError] = useState('');
    const [editing, setEditing] = useState(null);
    const [loading, setLoading] = useState(true);
    const target = useRef(null);
    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            setDetails(await api.extension(id));
        } catch (failure) {
            setDetails(null);
            setError(failure.message);
        } finally {
            setLoading(false);
        }
    }, [id]);
    useEffect(() => {
        load();
    }, [load]);
    const own = details?.own && details.extension.author.toLowerCase() === user.username.toLowerCase();
    useEffect(() => {
        if (own && target.current) target.current.scrollIntoView?.({block: 'nearest'});
    }, [own, submission]);
    if (!details) {
        if (error) return <StatusMessage error onRetry={load}>{error}</StatusMessage>;
        return <StatusMessage>{communityText('Loading extension…')}</StatusMessage>;
    }
    if (!own) return <StatusMessage error>{communityText('Only the owner can manage this extension.')}</StatusMessage>;

    const {extension, versions} = details;
    const active = versions.some(pending);
    const editable = !['removed', 'withdrawn', 'deleted'].includes(extension.status);
    const change = changes => setDetails(current => ({
        ...current, extension: {...current.extension, ...changes}
    }));
    const saveNotes = notes => {
        setDetails(current => ({
            ...current,
            versions: current.versions.map(item => (item.submission === editing.submission ? {...item, notes} : item))
        }));
        setEditing(null);
    };
    const states = {
        queued: [Clock, communityText('Queued')],
        reviewing: [Clock, communityText('In review')],
        denied: [XCircle, communityText('Not published')],
        published: [CheckCircle, communityText('Published')],
        retired: [Undo2, communityText('Taken back')],
        withdrawn: [Undo2, communityText('Withdrawn')]
    };
    return (
        <div className={styles.hub}>
            <Link className={styles.back} to="/extensions?tab=mine">
                <ArrowLeft size={16} aria-hidden="true" />
                {communityText('Your extensions')}
            </Link>
            {sent === 'no-banner' ? <Notice variant="warning">{communityText('The banner did not upload.')}</Notice> :
                sent && active ? <Notice variant="success">{communityText('Sent for review.')}</Notice> : null}
            {error ? <Notice variant="error">{error}</Notice> : null}
            <section className={styles.listing}>
                <ExtensionBanner extension={extension} isAuthor={editable} onChange={change} onError={setError} />
                <div className={styles.details}>
                    <SectionHeading icon={Puzzle} title={extension.name} lead={extension.description} />
                    <span className={styles.meta}>
                        {communityText('Extension ID: {id}', {id: extension.blockId})}
                        {extension.status === 'unlisted' ? ['', communityText('Hidden from the store')].join(' · ') : null}
                    </span>
                    <div className={styles.actions}>
                        <Button as={Link} to={`/extensions/${encodeURIComponent(id)}`}>{communityText('View extension')}</Button>
                        {editable && !active ? (
                            <Button as={Link} to={`/extensions?tab=publish&update=${encodeURIComponent(id)}`}>
                                <FileCode2 size={16} aria-hidden="true" />
                                {communityText('New version')}
                            </Button>
                        ) : null}
                        {editable ? (
                            <ExtensionOwnerMenu
                                extension={extension}
                                onChange={change}
                                onDeleted={() => navigate('/extensions?tab=mine')}
                                onError={setError}
                            />
                        ) : null}
                    </div>
                </div>
            </section>
            <section>
                <SectionHeading
                    icon={History}
                    title={communityText('Review history')}
                    count={versions.length}
                    actions={(
                        <Button busy={loading} size="small" onClick={load}>
                            <RefreshCw size={14} aria-hidden="true" />
                            {communityText('Refresh')}
                        </Button>
                    )}
                />
                {submission && !versions.some(item => item.submission === submission) ? (
                    <Notice variant="warning">{communityText('This submission is no longer available.')}</Notice>
                ) : null}
                {active ? <p className={styles.meta}>{communityText('Withdraw the pending submission before sending another version.')}</p> : null}
                <ol className={styles.history} aria-live="polite">
                    {versions.map(entry => {
                        const [Icon, label] = states[entry.status] || [Clock, entry.status];
                        const selected = Boolean(submission && entry.submission === submission);
                        const dates = [
                            communityText('Submitted {date}', {date: formatDateTime(entry.created)}),
                            entry.started && communityText('Started {date}', {date: formatDateTime(entry.started)}),
                            entry.retryAt && communityText('Retry scheduled for {date}', {date: formatDateTime(entry.retryAt)}),
                            entry.decided && communityText('Finished {date}', {date: formatDateTime(entry.decided)})
                        ].filter(Boolean);
                        return (
                            <li
                                key={entry.submission || `${entry.version}-${entry.created}`}
                                ref={selected ? target : null}
                                aria-current={selected || null}
                            >
                                <div className={styles.actions}>
                                    <h3>{communityText('Version {version}', {version: entry.version})}</h3>
                                    <span className={styles.status} data-state={entry.status}>
                                        <Icon size={16} aria-hidden="true" />{label}
                                    </span>
                                </div>
                                <span className={styles.meta}>{dates.join(' · ')}</span>
                                {entry.reason || entry.summary ? (
                                    <p><strong>{communityText('Review feedback')}</strong>{'\n'}{entry.reason || entry.summary}</p>
                                ) : null}
                                {entry.notes ? <p><strong>{communityText('Release notes')}</strong>{'\n'}{entry.notes}</p> : null}
                                {editable && entry.submission ? (
                                    <div className={styles.actions}>
                                        {active ? null : (
                                            <Button
                                                as={Link}
                                                size="small"
                                                to={`/extensions?${new URLSearchParams({tab: 'publish', update: id, revision: entry.submission})}`}
                                            >
                                                <FileCode2 size={14} aria-hidden="true" />
                                                {released(entry) ? communityText('Edit as new version') : communityText('Revise and resubmit')}
                                            </Button>
                                        )}
                                        {released(entry) ? (
                                            <Button size="small" onClick={() => setEditing(entry)}>
                                                <Pencil size={14} aria-hidden="true" />
                                                {communityText('Edit release notes')}
                                            </Button>
                                        ) : null}
                                        {pending(entry) ? <RemoveVersionButton extensionId={id} version={entry} onRemoved={load} /> : null}
                                    </div>
                                ) : null}
                            </li>
                        );
                    })}
                </ol>
            </section>
            {editing ? <Notes entry={editing} id={id} onClose={() => setEditing(null)} onSaved={saveNotes} /> : null}
        </div>
    );
};

ExtensionReviews.propTypes = {
    id: PropTypes.string.isRequired,
    sent: PropTypes.string,
    submission: PropTypes.string
};

export default ExtensionReviews;
