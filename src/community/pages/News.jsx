import {getCommunityLocale} from '../locale.js';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import React, {useEffect, useRef, useState, useCallback} from 'react';
import PropTypes from 'prop-types';
import {Archive, ArchiveRestore, Eye, Heart, Megaphone, Pencil} from 'lucide-react';
import {Link} from 'react-router-dom';
import api from '../api';
import {MISTWARP_ACCOUNT} from '../mistwarp-posts.js';
import {useUser} from '../UserContext.jsx';
import {formatDate} from '../format.js';
import Avatar from '../components/Avatar.jsx';
import NewsFeed from '../components/NewsFeed.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import IconButton from '../components/ui/IconButton.jsx';
import Notice from '../components/ui/Notice.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import Markdown from '../components/Markdown.jsx';
import UserLink from '../components/UserLink.jsx';
import useLatest from '../use-latest.js';
import styles from './News.module.css';
import SelectMenu from '../../components/dropdown/select-menu.jsx';

const newsPollReady = (category, options) =>
    category !== 'poll' || options.filter(option => option.trim()).length >= 2;

const newsLinkReady = (label, url) => {
    const trimmedLabel = label.trim();
    const trimmedUrl = url.trim();
    if (!trimmedLabel && !trimmedUrl) return true;
    return Boolean(trimmedLabel) && (/^https:\/\/\S+$/i.test(trimmedUrl) || /^\/(?!\/)/.test(trimmedUrl));
};

const News = ({manager = false}) => {
    const {text: communityText} = useCommunityText();
    const {user} = useUser();
    const viewerName = (user && user.username) || '';
    const [items, setItems] = useState(null);
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [category, setCategory] = useState('update');
    const [linkLabel, setLinkLabel] = useState('');
    const [linkUrl, setLinkUrl] = useState('');
    const [pollOptions, setPollOptions] = useState(['', '']);
    const [editingId, setEditingId] = useState('');
    const [preview, setPreview] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [showArchived, setShowArchived] = useState(false);
    const [composing, setComposing] = useState(false);
    const beginLoad = useLatest();
    const submitInFlight = useRef(false);
    const releaseSubmit = () => {
        submitInFlight.current = false;
    };
    const resetComposer = () => {
        setTitle('');
        setBody('');
        setCategory('update');
        setLinkLabel('');
        setLinkUrl('');
        setPollOptions(['', '']);
        setEditingId('');
        setComposing(false);
        setPreview(false);
        setError(null);
    };
    const edit = item => {
        setTitle(item.title || '');
        setBody(item.body || '');
        setCategory(item.category || 'update');
        setLinkLabel(item.link?.label || '');
        setLinkUrl(item.link?.url || '');
        setPollOptions(item.poll?.options?.map(option => option.text) || ['', '']);
        setEditingId(item.id);
        setComposing(true);
        setPreview(false);
        setError(null);
        window.scrollTo({top: 0, behavior: 'smooth'});
    };
    const load = useCallback((reset = true) => {
        const fresh = beginLoad();
        if (reset) setItems(null);
        setLoadFailed(false);
        api.news()
            .then(fresh(data => setItems(data.news || [])))
            .catch(fresh(() => setLoadFailed(true)));
    }, [beginLoad, viewerName]);

    const archive = async item => {
        setError(null);
        try {
            await api.updateNews(item.id, {
                title: item.title,
                body: item.body,
                category: item.category || 'update',
                linkLabel: item.link?.label || '',
                linkUrl: item.link?.url || '',
                options: item.poll?.options?.map(option => option.text) || [],
                archived: !item.archived
            });
            load(false);
        } catch (cause) {
            setError(cause.message || 'Could not update this post.');
        }
    };

    useEffect(load, [load]);

    const submit = async event => {
        event.preventDefault();
        const options = pollOptions.map(option => option.trim()).filter(Boolean);
        if (!editingId || !title.trim() || !body.trim() || submitInFlight.current) return;
        if (!newsPollReady(category, pollOptions)) {
            setError(communityText('Add at least two poll options.'));
            return;
        }
        if (!newsLinkReady(linkLabel, linkUrl)) {
            setError(communityText('Add both a button label and a valid https:// or internal / link.'));
            return;
        }
        submitInFlight.current = true;
        setBusy(true);
        setError(null);
        try {
            const payload = {
                title: title.trim(),
                body: body.trim(),
                category,
                linkLabel: linkLabel.trim(),
                linkUrl: linkUrl.trim(),
                options
            };
            await api.updateNews(editingId, payload);
            resetComposer();
            load(false);
        } catch (e) {
            setError(e.message || communityText('Could not save update.'));
        } finally {
            releaseSubmit();
            setBusy(false);
        }
    };

    const visibleItems = (items || []).filter(item => (
        manager ? showArchived || !item.archived : !item.archived
    ));

    if (manager && (!user || !user.isAdmin)) {
        return (
            <main className={styles.page}>
                <StatusMessage error>{communityText('You do not have access to news management.')}</StatusMessage>
            </main>
        );
    }

    return (
        <main className={`${styles.page} ${manager ? styles.manager : styles.blog}`}>
            <PageHeader
                icon={manager ? Megaphone : null}
                title={manager ? communityText('Manage news') : communityText('News')}
                lead={manager ? communityText('Review and archive older MistWarp news posts.') :
                    communityText('Archived product updates, releases, and notes from MistWarp.')}
                actions={manager && user && user.isAdmin ? (
                    <Button as={Link} to="/news">
                        {communityText('View archive')}
                    </Button>
                ) : null}
            />

            <Notice
                variant="info"
                className={styles.archiveNotice}
                action={(
                    <Button as={Link} to={manager ? '/' : `/users/${MISTWARP_ACCOUNT}`}>
                        {manager ?
                            communityText('Go to Home') :
                            communityText('View {value1}', {value1: `@${MISTWARP_ACCOUNT}`})}
                    </Button>
                )}
            >
                {manager ?
                    communityText(
                        // eslint-disable-next-line max-len
                        'News posts are being phased out. Post new announcements as {value1} from Home so they go to everyone\'s inbox.',
                        {value1: `@${MISTWARP_ACCOUNT}`}
                    ) :
                    communityText(
                        // eslint-disable-next-line max-len
                        'News posts are being phased out. Announcements from {value1} now appear on Home and in your notifications.',
                        {value1: `@${MISTWARP_ACCOUNT}`}
                    )}
            </Notice>

            {manager && composing && editingId ? (
                <form
                    className={styles.composer}
                    onSubmit={submit}
                >
                    <div className={styles.composerHead}>
                        <strong>{editingId ? communityText('Edit blog post') : communityText('New blog post')}</strong>
                        <div>
                            <button
                                type="button"
                                className={!preview ? styles.modeActive : ''}
                                onClick={() => setPreview(false)}
                            >{communityText('Write')}</button>
                            <button
                                type="button"
                                className={preview ? styles.modeActive : ''}
                                onClick={() => setPreview(true)}
                            >{communityText('Preview')}</button>
                        </div>
                    </div>
                    <input
                        className={styles.titleInput}
                        placeholder={communityText('Update title')}
                        value={title}
                        disabled={busy}
                        maxLength={120}
                        onChange={e => setTitle(e.target.value)}
                    />
                    {preview ? (
                        <Markdown className={styles.preview}>
                            {body || communityText('*Nothing to preview yet.*')}
                        </Markdown>
                    ) : (
                        <textarea
                            className={styles.bodyInput}
                            placeholder={communityText('Write in Markdown…')}
                            value={body}
                            disabled={busy}
                            maxLength={20000}
                            onChange={e => setBody(e.target.value)}
                        />
                    )}
                    <div className={styles.composerRow}>
                        <label>
                            <span>{communityText('Post type')}</span>
                            <SelectMenu
                                disabled={busy}
                                options={[
                                    {value: 'update', label: communityText('Update')},
                                    {value: 'release', label: communityText('Release')},
                                    {value: 'event', label: communityText('Event')},
                                    {value: 'poll', label: communityText('Poll')},
                                    {value: 'general', label: communityText('General')}
                                ]}
                                value={category}
                                onChange={setCategory}
                            />
                        </label>
                        <label>
                            <span>{communityText('Button label')}</span>
                            <input
                                value={linkLabel}
                                disabled={busy}
                                maxLength={60}
                                placeholder={communityText('Read more')}
                                onChange={event => setLinkLabel(event.target.value)}
                            />
                        </label>
                        <label>
                            <span>{communityText('Button link')}</span>
                            <input
                                value={linkUrl}
                                disabled={busy}
                                maxLength={500}
                                placeholder={communityText('https:// or /project/...')}
                                onChange={event => setLinkUrl(event.target.value)}
                            />
                        </label>
                    </div>
                    {category === 'poll' ? (
                        <fieldset className={styles.pollEditor} disabled={busy}>
                            <legend>{communityText('Poll options')}</legend>
                            {pollOptions.map((option, index) => (
                                <div key={index}>
                                    <input
                                        value={option}
                                        maxLength={120}
                                        placeholder={communityText('Option {value1}', {value1: index + 1})}
                                        onChange={event => setPollOptions(current => current.map(
                                            (value, optionIndex) => (optionIndex === index ? event.target.value : value)
                                        ))}
                                    />
                                    {pollOptions.length > 2 ? (
                                        <button
                                            type="button"
                                            onClick={() => setPollOptions(current => current.filter(
                                                (value, optionIndex) => optionIndex !== index
                                            ))}
                                        >{communityText('Remove')}</button>
                                    ) : null}
                                </div>
                            ))}
                            {pollOptions.length < 6 ? (
                                <button
                                    type="button"
                                    onClick={() => setPollOptions(current => [...current, ''])}
                                >{communityText('Add option')}</button>
                            ) : null}
                        </fieldset>
                    ) : null}
                    {error ? <Notice variant="error">{error}</Notice> : null}
                    <div className={styles.composerActions}>
                        <Button type="button" onClick={resetComposer} disabled={busy}>{communityText('Cancel')}</Button>
                        <Button
                            variant="primary"
                            type="submit"
                            disabled={busy || !title.trim() || !body.trim()}
                            busy={busy}
                            busyLabel={editingId ? communityText('Saving…') : communityText('Posting…')}
                        >{editingId ? communityText('Save changes') : communityText('Publish post')}</Button>
                    </div>
                </form>
            ) : null}

            {!manager ? (
                <NewsFeed
                    items={items}
                    failed={loadFailed}
                    onRetry={() => load(true)}
                />
            ) : loadFailed ? (
                <StatusMessage error onRetry={() => load(true)}>{communityText("Couldn't load news.")}</StatusMessage>
            ) : items === null ? (
                <StatusMessage />
            ) : visibleItems.length ? (
                <>
                    <label className={styles.archiveToggle}>
                        <input
                            type="checkbox"
                            checked={showArchived}
                            onChange={event => setShowArchived(event.target.checked)}
                        />{communityText('Show archived posts')}</label>
                    <div className={styles.managerTable} role="table" aria-label={communityText('News posts')}>
                        <div className={styles.managerTableHead} role="row">
                            <span>{communityText('Post')}</span>
                            <span>{communityText('Published')}</span>
                            <span>{communityText('Performance')}</span>
                            <span>{communityText('Actions')}</span>
                        </div>
                        {visibleItems.map(item => (
                            <div className={styles.managerRow} role="row" key={item.id}>
                                <div className={styles.managerPost} role="cell">
                                    <Link to={`/news/${item.id}`}>{item.title}</Link>
                                    <UserLink username={item.author}>
                                        <Avatar username={item.author} size={21} /> {item.author}
                                    </UserLink>
                                    {item.archived ? (
                                        <span className={styles.archivedBadge}>{communityText('Archived')}</span>
                                    ) : null}
                                </div>
                                <span className={styles.managerDate} role="cell">
                                    {formatDate(item.created)}
                                </span>
                                <div className={styles.managerPerformance} role="cell">
                                    <span>
                                        <Eye size={14} />
                                        {(item.views || 0).toLocaleString(getCommunityLocale())}
                                    </span>
                                    <span>
                                        <Heart size={14} />
                                        {(item.reactionCounts?.heart || 0).toLocaleString(getCommunityLocale())}
                                    </span>
                                </div>
                                <div className={styles.managerActions} role="cell">
                                    <IconButton
                                        label={communityText('Edit {value1}', {value1: item.title})}
                                        onClick={() => edit(item)}
                                    >
                                        <Pencil size={15} />
                                    </IconButton>
                                    <IconButton
                                        label={item.archived ?
                                            communityText('Restore {value1}', {value1: item.title}) :
                                            communityText('Archive {value1}', {value1: item.title})}
                                        onClick={() => archive(item)}
                                    >
                                        {item.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                                    </IconButton>
                                </div>
                            </div>
                        ))}
                    </div>
                </>
            ) : (
                <EmptyState icon={Megaphone} title={communityText('No updates yet')}>
                    {communityText('Posts from MistWarp will show up here.')}
                </EmptyState>
            )}
        </main>
    );
};

News.propTypes = {
    manager: PropTypes.bool
};

export {newsPollReady, newsLinkReady};
export default News;
