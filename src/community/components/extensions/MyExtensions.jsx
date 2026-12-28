/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useState} from 'react';
import {History, Plus, Puzzle, Upload} from 'lucide-react';
import {Link} from 'react-router-dom';
import api from '../../api';
import {useCommunityIntl} from '../../i18n.jsx';
import ListSkeleton from '../ListSkeleton.jsx';
import Button from '../ui/Button.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import Notice from '../ui/Notice.jsx';
import StatusMessage from '../ui/StatusMessage.jsx';
import {ExtensionImage} from './ExtensionCard.jsx';
import ExtensionOwnerMenu from './ExtensionOwnerMenu.jsx';
import styles from './MyExtensions.module.css';

const stateOf = ({newest, status}) => {
    if (status === 'removed') return 'removed';
    if (newest && ['queued', 'reviewing'].includes(newest.status)) return 'checking';
    if (newest && ['denied', 'withdrawn'].includes(newest.status)) return newest.status;
    if (status === 'pending') return 'pending';
    return status === 'unlisted' ? 'hidden' : 'published';
};

const MyExtensions = ({bannerFailed, justSent}) => {
    const {text: communityText} = useCommunityIntl();
    const [extensions, setExtensions] = useState(null);
    const [error, setError] = useState('');
    const [actionError, setActionError] = useState('');

    const load = useCallback(() => {
        setError('');
        return api.myExtensions().then(answer => setExtensions(answer.extensions))
            .catch(loadError => setError(loadError.message));
    }, []);
    useEffect(() => {
        load();
    }, [load]);

    const change = (id, changes) => setExtensions(current => current.map(extension => (
        extension.id === id ? {...extension, ...changes} : extension
    )));
    const forget = id => setExtensions(current => current.filter(extension => extension.id !== id));

    const describe = extension => {
        const {newest, version} = extension;
        const sent = newest ? newest.version : version;
        switch (stateOf(extension)) {
        case 'pending': return communityText('No version has been published yet.');
        case 'removed': return communityText('MistWarp removed this extension.');
        case 'checking': return communityText('Version {version} is being checked.', {version: sent});
        case 'denied': return communityText('Version {version} was not published. {reason}', {version: sent, reason: newest.reason});
        case 'withdrawn': return communityText('Version {version} was withdrawn.', {version: sent});
        case 'hidden': return communityText('Hidden from the store. Projects that use it keep working.');
        default: return communityText('Version {version} is published.', {version});
        }
    };

    if (error) return <StatusMessage error onRetry={load}>{error}</StatusMessage>;
    if (!extensions) return <ListSkeleton count={3} label={communityText('Loading your extensions…')} lines={2} />;
    if (!extensions.length) {
        return (
            <EmptyState
                icon={Puzzle}
                title={communityText('You haven\'t published an extension yet')}
                action={(
                    <Button as={Link} to="/extensions?tab=publish" variant="primary">
                        <Plus aria-hidden="true" size={16} />
                        {communityText('Publish an extension')}
                    </Button>
                )}
            >
                {communityText('Turn a JavaScript file into blocks anyone can add.')}
            </EmptyState>
        );
    }
    return (
        <>
            {justSent ? (
                <Notice variant="success">
                    {communityText('Sent for review. Open Reviews to follow its progress.')}
                </Notice>
            ) : null}
            {bannerFailed ? (
                <Notice variant="warning">
                    {communityText('The banner did not upload. You can add it on the extension\'s page.')}
                </Notice>
            ) : null}
            {actionError ? <Notice variant="error">{actionError}</Notice> : null}
            <ul className={styles.list}>
                {extensions.map(extension => {
                    const state = stateOf(extension);
                    return (
                        <li key={extension.id}>
                            <span className={styles.image}><ExtensionImage extension={extension} /></span>
                            <div className={styles.text}>
                                <Link to={`/extensions/${encodeURIComponent(extension.id)}`}>{extension.name}</Link>
                                <p data-state={state}>{describe(extension)}</p>
                                {extension.version ? (
                                    <p>
                                        {communityText('{count, plural, one {# vote} other {# votes}}', {count: extension.votes})}
                                        {' · '}
                                        {communityText('{count, plural, one {Used by # project} other {Used by # projects}}', {count: extension.projects})}
                                    </p>
                                ) : null}
                            </div>
                            {state === 'removed' ? null : (
                                <div className={styles.actions}>
                                    <Button as={Link} size="small" to={`/extensions?tab=mine&review=${encodeURIComponent(extension.id)}`}>
                                        <History aria-hidden="true" size={14} />
                                        {communityText('Reviews')}
                                    </Button>
                                    {state === 'checking' ? null : (
                                        <Button
                                            as={Link}
                                            size="small"
                                            to={`/extensions?tab=publish&update=${encodeURIComponent(extension.id)}`}
                                        >
                                            <Upload aria-hidden="true" size={14} />
                                            {communityText('New version')}
                                        </Button>
                                    )}
                                    <ExtensionOwnerMenu
                                        extension={extension}
                                        onChange={changes => change(extension.id, changes)}
                                        onDeleted={() => forget(extension.id)}
                                        onError={setActionError}
                                        size="small"
                                    />
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
        </>
    );
};

MyExtensions.propTypes = {
    bannerFailed: PropTypes.bool,
    justSent: PropTypes.bool
};

export {stateOf};
export default MyExtensions;
