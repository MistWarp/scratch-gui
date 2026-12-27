/* eslint-disable max-len */
import React, {useCallback, useEffect, useState} from 'react';
import {
    AppWindow, Blocks, Boxes, Camera, Clipboard, Code2, ExternalLink, FileCode2, Heart, MapPin, MessageSquare,
    MonitorUp, Plus, Save, ScanSearch, Upload, Usb, Wifi
} from 'lucide-react';
import {Link, useParams} from 'react-router-dom';
import api, {editorUrl} from '../api';
import {formatBytes, formatDate} from '../format.js';
import {useCommunityIntl} from '../i18n.jsx';
import setPageMeta from '../page-meta.js';
import {useUser} from '../UserContext.jsx';
import Avatar from '../components/Avatar.jsx';
import SectionNav from '../components/SectionNav.jsx';
import {ExtensionImage} from '../components/extensions/ExtensionCard.jsx';
import Button from '../components/ui/Button.jsx';
import Notice from '../components/ui/Notice.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import styles from './Extension.module.css';

const PERMISSIONS = {
    'network': {icon: Wifi, label: 'Connects to other websites'},
    'runs-code': {icon: Code2, label: 'Runs code it creates while the project plays'},
    'browser-storage': {icon: Save, label: 'Saves data in your browser'},
    'page': {icon: AppWindow, label: 'Changes the page around the project'},
    'clipboard': {icon: Clipboard, label: 'Uses the clipboard'},
    'location': {icon: MapPin, label: 'Asks where you are'},
    'camera-or-microphone': {icon: Camera, label: 'Asks for the camera or microphone'},
    'screen': {icon: MonitorUp, label: 'Asks to record the screen'},
    'devices': {icon: Usb, label: 'Connects to devices'},
    'editor-internals': {icon: Blocks, label: 'Works directly with the editor and project'},
    'messaging': {icon: MessageSquare, label: 'Sends messages to other windows'},
    'hidden-global-access': {icon: ScanSearch, label: 'Looks up browser features by name while it runs'}
};

const VERSION_STATES = {
    queued: 'Waiting to be checked',
    reviewing: 'Being checked',
    denied: 'Not published',
    withdrawn: 'Withdrawn'
};

const Extension = () => {
    const {text: communityText} = useCommunityIntl();
    const {id} = useParams();
    const {user, login} = useUser();
    const [details, setDetails] = useState(null);
    const [error, setError] = useState('');
    const [voting, setVoting] = useState(false);
    const [voteError, setVoteError] = useState('');

    const load = useCallback(() => {
        setError('');
        return api.extension(id).then(setDetails, loadError => setError(loadError.message));
    }, [id]);
    useEffect(() => {
        setDetails(null);
        load();
    }, [load, user && user.username]);

    const extension = details && details.extension;
    useEffect(() => {
        if (extension) setPageMeta({title: extension.name, description: extension.description});
    }, [extension]);

    const vote = async () => {
        if (!user) {
            login();
            return;
        }
        setVoting(true);
        setVoteError('');
        try {
            const {votes, voted} = await api.voteExtension(id, !extension.voted);
            setDetails(current => ({...current, extension: {...current.extension, votes, voted}}));
        } catch (requestError) {
            setVoteError(requestError.message);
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

    const isAuthor = Boolean(user && user.username.toLowerCase() === extension.author.toLowerCase());
    const permissions = extension.permissions.filter(name => PERMISSIONS[name]);
    return (
        <main className={styles.page}>
            <SectionNav active="extensions" />
            <PageHeader
                compact
                backTo="/extensions"
                backLabel={communityText('All extensions')}
                title={extension.name}
                actions={(
                    <>
                        {isAuthor ? (
                            <Button as={Link} to={`/extensions?tab=publish&update=${encodeURIComponent(id)}`}>
                                <Upload aria-hidden="true" size={16} />
                                {communityText('New version')}
                            </Button>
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
                        {extension.url ? (
                            <Button as="a" href={editorUrl({extension: extension.url})} variant="primary">
                                <Plus aria-hidden="true" size={16} />
                                {communityText('Use in a new project')}
                            </Button>
                        ) : null}
                    </>
                )}
            />
            {voteError ? <Notice variant="error">{voteError}</Notice> : null}
            <div className={styles.layout}>
                <div className={styles.main}>
                    <div className={styles.image}><ExtensionImage extension={extension} /></div>
                    <p className={styles.description}>{extension.description}</p>
                    {extension.summary && extension.summary !== extension.description ? (
                        <section>
                            <SectionHeading title={communityText('What it does')} />
                            <p className={styles.summary}>{extension.summary}</p>
                        </section>
                    ) : null}
                    <section>
                        <SectionHeading count={details.versions.length} title={communityText('Versions')} />
                        <ol className={styles.versions}>
                            {details.versions.map(version => (
                                <li key={`${version.version}-${version.created}`}>
                                    <div className={styles.versionLine}>
                                        <strong>{version.version}</strong>
                                        <span>{formatDate(version.decided || version.created)}</span>
                                        {VERSION_STATES[version.status] ?
                                            <span>{communityText(VERSION_STATES[version.status])}</span> : null}
                                        {version.url ? (
                                            <a href={version.url} rel="noreferrer" target="_blank">
                                                <FileCode2 aria-hidden="true" size={14} />
                                                {communityText('Code ({size})', {size: formatBytes(version.bytes)})}
                                            </a>
                                        ) : null}
                                    </div>
                                    {version.reason ? <p className={styles.reason}>{version.reason}</p> : null}
                                    {version.notes ? <p>{version.notes}</p> : null}
                                </li>
                            ))}
                        </ol>
                    </section>
                </div>
                <aside className={styles.side}>
                    <Link className={styles.author} to={`/users/${encodeURIComponent(extension.author)}`}>
                        <Avatar size={32} username={extension.author} />
                        <span>{extension.author}</span>
                    </Link>
                    <ul className={styles.facts}>
                        <li>
                            <Heart aria-hidden="true" size={16} />
                            {communityText('{count, plural, one {# vote} other {# votes}}', {count: extension.votes})}
                        </li>
                        <li>
                            <Boxes aria-hidden="true" size={16} />
                            {communityText('{count, plural, one {Used by # project} other {Used by # projects}}', {count: extension.projects})}
                        </li>
                        <li>
                            <Blocks aria-hidden="true" size={16} />
                            <code>{extension.blockId}</code>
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
        </main>
    );
};

export default Extension;
