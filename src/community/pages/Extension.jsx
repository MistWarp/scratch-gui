/* eslint-disable max-len */
import React, {useCallback, useEffect, useState} from 'react';
import {Blocks, Boxes, CalendarDays, ExternalLink, Heart, Plus, Upload} from 'lucide-react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import api, {editorUrl} from '../api';
import {PERMISSIONS, knownPermissions} from '../extension-permissions.js';
import {formatDate} from '../format.js';
import {useCommunityIntl} from '../i18n.jsx';
import setPageMeta from '../page-meta.js';
import {useUser} from '../UserContext.jsx';
import Avatar from '../components/Avatar.jsx';
import SectionNav from '../components/SectionNav.jsx';
import ExtensionBanner from '../components/extensions/ExtensionBanner.jsx';
import ExtensionOwnerMenu from '../components/extensions/ExtensionOwnerMenu.jsx';
import ExtensionProjects from '../components/extensions/ExtensionProjects.jsx';
import ExtensionVersions from '../components/extensions/ExtensionVersions.jsx';
import TryExtension from '../components/extensions/TryExtension.jsx';
import Button from '../components/ui/Button.jsx';
import Notice from '../components/ui/Notice.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import ExtensionModeration from './admin/ExtensionModeration.jsx';
import styles from './Extension.module.css';

const Extension = () => {
    const {id} = useParams();
    const {user} = useUser();
    return <ExtensionPage key={JSON.stringify([id, user?.username, user?.isAdmin])} />;
};

const ExtensionPage = () => {
    const {rich: communityRich, text: communityText} = useCommunityIntl();
    const {id} = useParams();
    const navigate = useNavigate();
    const {user, login} = useUser();
    const [details, setDetails] = useState(null);
    const [error, setError] = useState('');
    const [voting, setVoting] = useState(false);
    const [actionError, setActionError] = useState('');
    const [trying, setTrying] = useState('');
    const [notice, setNotice] = useState('');

    const load = useCallback(() => {
        setError('');
        return api.extension(id).then(setDetails, loadError => setError(loadError.message));
    }, [id]);
    useEffect(() => {
        load();
    }, [load]);

    const extension = details && details.extension;
    useEffect(() => {
        if (!extension) return;
        setPageMeta({
            title: extension.name,
            description: extension.description,
            image: extension.image
        });
    }, [extension]);

    const vote = async () => {
        if (!user) {
            login();
            return;
        }
        setVoting(true);
        setActionError('');
        try {
            const {votes, voted} = await api.voteExtension(id, !extension.voted);
            setDetails(current => ({...current, extension: {...current.extension, votes, voted}}));
        } catch (requestError) {
            setActionError(requestError.message);
        }
        setVoting(false);
    };

    if (error || !extension) {
        return (
            <main className={styles.page}>
                <SectionNav active="extensions" />
                {error ?
                    <StatusMessage error onRetry={load}>{error}</StatusMessage> :
                    <StatusMessage>{communityText('Loading extension…')}</StatusMessage>}
            </main>
        );
    }

    if (extension.status === 'deleted') {
        return (
            <main className={styles.page}>
                <SectionNav active="extensions" />
                <StatusMessage>
                    {communityText('{name} was deleted by its author. Projects that use it keep working.', {name: extension.name})}
                </StatusMessage>
            </main>
        );
    }

    const removed = extension.status === 'removed';
    const isAuthor = Boolean(!removed && user && user.username.toLowerCase() === extension.author.toLowerCase());
    const permissions = knownPermissions(extension.permissions);
    const published = details.versions.filter(({status}) => status === 'published');
    const version = published.some(entry => entry.version === trying) ? trying : published[0] && published[0].version;
    const change = changes => setDetails(current => ({...current, extension: {...current.extension, ...changes}}));
    const tryVersion = chosen => {
        setTrying(chosen);
        document.getElementById('try').scrollIntoView({behavior: 'smooth', block: 'start'});
    };
    return (
        <main className={styles.page}>
            <SectionNav active="extensions" />
            <PageHeader
                compact
                backTo="/extensions"
                backLabel={communityText('All extensions')}
                details={(
                    <ul className={styles.stats}>
                        <li>
                            <Avatar size={24} username={extension.author} />
                            <Link className={styles.author} to={`/users/${encodeURIComponent(extension.author)}`}>
                                {extension.author}
                            </Link>
                        </li>
                        <li>
                            <Heart aria-hidden="true" size={16} />
                            {communityText('{count, plural, one {# vote} other {# votes}}', {count: extension.votes})}
                        </li>
                        <li>
                            <Boxes aria-hidden="true" size={16} />
                            {communityText('{count, plural, one {Used by # project} other {Used by # projects}}', {count: extension.projects})}
                        </li>
                        {extension.updated ? (
                            <li>
                                <CalendarDays aria-hidden="true" size={16} />
                                {communityText('Updated {date}', {date: formatDate(extension.updated)})}
                            </li>
                        ) : null}
                    </ul>
                )}
                lead={extension.description}
                media={(
                    <ExtensionBanner
                        extension={extension}
                        isAuthor={isAuthor}
                        onChange={change}
                        onError={setActionError}
                    />
                )}
                title={extension.name}
                actions={(
                    <>
                        {user?.isAdmin ? (
                            <ExtensionModeration
                                key={JSON.stringify([user.username, id, extension.author, extension.status])}
                                canEdit={!isAuthor && extension.status === 'published'}
                                extension={extension}
                                onDone={message => {
                                    setNotice(message);
                                    setActionError('');
                                    load();
                                }}
                            />
                        ) : null}
                        {removed ? null : isAuthor ? (
                            <>
                                <ExtensionOwnerMenu
                                    extension={extension}
                                    onChange={change}
                                    onDeleted={() => navigate('/extensions?tab=mine')}
                                    onError={setActionError}
                                />
                                <Button as={Link} to={`/extensions?tab=mine&review=${encodeURIComponent(id)}`}>
                                    {communityText('Reviews')}
                                </Button>
                                {details.versions.some(entry => ['queued', 'reviewing'].includes(entry.status)) ? null : (
                                    <Button as={Link} to={`/extensions?tab=publish&update=${encodeURIComponent(id)}`}>
                                        <Upload aria-hidden="true" size={16} />
                                        {communityText('New version')}
                                    </Button>
                                )}
                            </>
                        ) : (
                            <Button
                                aria-pressed={extension.voted}
                                className={extension.voted ? styles.voted : null}
                                disabled={voting}
                                onClick={vote}
                            >
                                <Heart aria-hidden="true" fill={extension.voted ? 'currentColor' : 'none'} size={16} />
                                {extension.voted ? communityText('Voted') : communityText('Vote')}
                            </Button>
                        )}
                        {!removed && extension.url ? (
                            <Button as="a" href={editorUrl({extension: extension.url})} variant="primary">
                                <Plus aria-hidden="true" size={16} />
                                {communityText('Use in a new project')}
                            </Button>
                        ) : null}
                    </>
                )}
            />
            {notice ? <Notice variant="success" onDismiss={() => setNotice('')}>{notice}</Notice> : null}
            {removed ? (
                <Notice variant="warning">{communityText('This extension was removed from MistWarp. Its code is unavailable.')}</Notice>
            ) : null}
            {isAuthor && extension.status === 'unlisted' ? (
                <Notice variant="info">
                    {communityText('Hidden from the store. Projects that use it keep working.')}
                </Notice>
            ) : null}
            {actionError ? <Notice variant="error">{actionError}</Notice> : null}
            {!removed ? <div className={styles.sections}>
                {version ? (
                    <TryExtension
                        name={extension.name}
                        version={version}
                        versions={published}
                        onVersionChange={setTrying}
                    />
                ) : null}
                <div className={styles.layout}>
                    <div className={styles.main}>
                        {extension.summary && extension.summary !== extension.description ? (
                            <section>
                                <SectionHeading title={communityText('What it does')} />
                                <p className={styles.summary}>{extension.summary}</p>
                            </section>
                        ) : null}
                        <ExtensionVersions
                            current={extension.version}
                            trying={version}
                            extensionId={id}
                            versions={isAuthor ? details.versions : published}
                            onRemoved={isAuthor ? load : null}
                            onTry={tryVersion}
                        />
                    </div>
                    <aside className={styles.side}>
                        <ul className={styles.facts}>
                            <li>
                                <Blocks aria-hidden="true" size={16} />
                                <span>{communityRich('Extension ID {id}', {id: <code>{extension.blockId}</code>})}</span>
                            </li>
                            {extension.homepage ? (
                                <li>
                                    <ExternalLink aria-hidden="true" size={16} />
                                    <a href={extension.homepage} rel="noreferrer nofollow" target="_blank">
                                        {communityText('Source')}
                                    </a>
                                </li>
                            ) : null}
                        </ul>
                        {permissions.length ? (
                            <section>
                                <SectionHeading as="h3" title={communityText('What it can use')} />
                                <ul className={styles.facts}>
                                    {permissions.map(name => {
                                        const {icon: Icon, label} = PERMISSIONS[name];
                                        return (
                                            <li key={name}>
                                                <Icon aria-hidden="true" size={16} />
                                                {communityText(label)}
                                            </li>
                                        );
                                    })}
                                </ul>
                            </section>
                        ) : null}
                        {extension.tags.length ? (
                            <p className={styles.tags}>
                                {extension.tags.map(tag => (
                                    <Link key={tag} to={`/extensions?q=${encodeURIComponent(tag)}`}>{`#${tag}`}</Link>
                                ))}
                            </p>
                        ) : null}
                    </aside>
                </div>
                <ExtensionProjects id={id} />
            </div> : null}
        </main>
    );
};

export default Extension;
