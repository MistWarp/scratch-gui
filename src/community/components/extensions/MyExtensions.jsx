/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useState} from 'react';
import {Eye, EyeOff, Plus, Puzzle, Trash2, Upload} from 'lucide-react';
import {Link} from 'react-router-dom';
import api from '../../api';
import {useCommunityIntl} from '../../i18n.jsx';
import ListSkeleton from '../ListSkeleton.jsx';
import Button from '../ui/Button.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import Notice from '../ui/Notice.jsx';
import StatusMessage from '../ui/StatusMessage.jsx';
import {ExtensionImage} from './ExtensionCard.jsx';
import styles from './MyExtensions.module.css';

const stateOf = ({newest, status}) => {
    if (status === 'removed') return 'removed';
    if (newest && ['queued', 'reviewing'].includes(newest.status)) return 'checking';
    if (newest && newest.status === 'denied') return 'denied';
    return status === 'unlisted' ? 'hidden' : 'published';
};

const MyExtensions = ({justSent}) => {
    const {text: communityText} = useCommunityIntl();
    const [extensions, setExtensions] = useState(null);
    const [error, setError] = useState('');
    const [actionError, setActionError] = useState('');
    const [busy, setBusy] = useState('');

    const load = useCallback(() => {
        setError('');
        return api.myExtensions().then(answer => setExtensions(answer.extensions))
            .catch(loadError => setError(loadError.message));
    }, []);
    useEffect(() => {
        load();
    }, [load]);

    const setListed = async (id, listed) => {
        setBusy(id);
        setActionError('');
        try {
            await api.setExtensionListed(id, listed);
            await load();
        } catch (listedError) {
            setActionError(listedError.message);
        }
        setBusy('');
    };

    const describe = extension => {
        const {newest, version} = extension;
        const sent = newest ? newest.version : version;
        switch (stateOf(extension)) {
        case 'removed': return communityText('MistWarp removed this extension.');
        case 'checking': return communityText('Version {version} is being checked.', {version: sent});
        case 'denied': return communityText('Version {version} was not published. {reason}', {version: sent, reason: newest.reason});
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
                    {communityText('Sent. You get a notification when the check is finished.')}
                </Notice>
            ) : null}
            {actionError ? <Notice variant="error">{actionError}</Notice> : null}
            <ul className={styles.list}>
                {extensions.map(extension => {
                    const state = stateOf(extension);
                    const listed = extension.status === 'published';
                    return (
                        <li key={extension.id}>
                            <span className={styles.image}><ExtensionImage extension={extension} /></span>
                            <div className={styles.text}>
                                <Link to={`/extensions/${encodeURIComponent(extension.id)}`}>{extension.name}</Link>
                                <p data-state={state}>{describe(extension)}</p>
                            </div>
                            {state === 'removed' ? null : (
                                <div className={styles.actions}>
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
                                    <Button
                                        busy={busy === extension.id}
                                        size="small"
                                        onClick={() => setListed(extension.id, extension.version && !listed)}
                                    >
                                        {extension.version ?
                                            (listed ? <EyeOff aria-hidden="true" size={14} /> : <Eye aria-hidden="true" size={14} />) :
                                            <Trash2 aria-hidden="true" size={14} />}
                                        {extension.version ?
                                            (listed ? communityText('Hide') : communityText('Show')) :
                                            communityText('Withdraw')}
                                    </Button>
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
    justSent: PropTypes.bool
};

export {stateOf};
export default MyExtensions;
