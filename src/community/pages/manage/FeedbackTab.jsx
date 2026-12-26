/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useState} from 'react';
import {Activity, MessageCircle} from 'lucide-react';

import api from '../../api';
import {formatDate, formatDateTime} from '../../format.js';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import useLatest from '../../use-latest.js';
import UserLink from '../../components/UserLink.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import SelectMenu from '../../../components/dropdown/select-menu.jsx';
import StatusMessage from '../../components/ui/StatusMessage.jsx';
import Group, {StatStrip} from './Group.jsx';
import useScrollTo from './use-scroll-to.js';
import styles from './Manage.module.css';

const useLoaded = (request, failure) => {
    const begin = useLatest();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(() => {
        const fresh = begin();
        setData(null);
        setError('');
        request()
            .then(fresh(setData))
            .catch(fresh(() => setError(failure)));
    }, [begin, request, failure]);
    useEffect(load, [load]);
    return {data, setData, error, load};
};

const FeedbackList = ({feedback, projectId}) => {
    const {text: communityText} = useCommunityText();
    const {data, setData, error, load} = feedback;
    const [busy, setBusy] = useState(false);
    const [updateError, setUpdateError] = useState('');
    const statuses = [
        {value: 'open', label: communityText('Open')},
        {value: 'working', label: communityText('Working')},
        {value: 'done', label: communityText('Done')},
        {value: 'dismissed', label: communityText('Dismissed')}
    ];
    const setItemStatus = async (item, status) => {
        setBusy(true);
        setUpdateError('');
        try {
            await api.updateFeedback(projectId, item._id, status);
            setData(current => current && current.map(entry => (entry._id === item._id ? {...entry, status} : entry)));
        } catch (e) {
            setUpdateError(e.message || communityText('Could not update this feedback.'));
        } finally {
            setBusy(false);
        }
    };
    if (error) return <StatusMessage compact error onRetry={load}>{error}</StatusMessage>;
    if (!data) return <StatusMessage compact>{communityText('Loading feedback…')}</StatusMessage>;
    if (!data.length) {
        return (
            <EmptyState compact icon={MessageCircle} title={communityText('No feedback yet')}>
                {communityText('Feedback players send from inside the project will show up here.')}
            </EmptyState>
        );
    }
    return (
        <React.Fragment>
            {updateError ? <p className={styles.errorHint} role="alert">{updateError}</p> : null}
            <ul className={styles.rows}>
                {data.map(item => (
                    <li key={item._id} className={styles.row}>
                        <span className={styles.rowText}>
                            <strong className={styles.feedbackType}>{item.type}</strong>
                            <span className={styles.feedbackMessage}>{item.message}</span>
                            <span className={styles.rowNote}>
                                <UserLink username={item.author}>{item.author}</UserLink>
                                {' · '}
                                {formatDate(item.created, communityText('Date unavailable'))}
                            </span>
                        </span>
                        <SelectMenu
                            compact
                            align="right"
                            ariaLabel={communityText('Feedback status')}
                            disabled={busy}
                            options={statuses}
                            value={item.status || 'open'}
                            onChange={status => setItemStatus(item, status)}
                        />
                    </li>
                ))}
            </ul>
        </React.Fragment>
    );
};

FeedbackList.propTypes = {
    feedback: PropTypes.object.isRequired,
    projectId: PropTypes.string.isRequired
};

const Diagnostics = ({diagnostics}) => {
    const {text: communityText} = useCommunityText();
    const {data, error, load} = diagnostics;
    if (error) return <StatusMessage compact error onRetry={load}>{error}</StatusMessage>;
    if (!data) return <StatusMessage compact>{communityText('Loading diagnostics…')}</StatusMessage>;
    const errors = (data.recent || []).filter(item => item.error).slice(0, 20);
    return (
        <React.Fragment>
            <StatStrip
                items={[
                    {label: communityText('Loads'), value: data.counts.load || 0},
                    {label: communityText('Green flags'), value: data.counts.start || 0},
                    {label: communityText('Errors'), value: data.counts.crash || 0},
                    {label: communityText('95th percentile load'), value: communityText('{value1} ms', {value1: Math.round(data.p95LoadMs || 0)})},
                    {label: communityText('Timed loads'), value: data.loadSamples || 0}
                ]}
            />
            {errors.length ? (
                <div className={styles.errors}>
                    <h3>{communityText('Recent errors')}</h3>
                    <ul className={styles.rows}>
                        {errors.map(item => (
                            <li key={item._id} className={styles.row}>
                                <span className={styles.rowText}><code>{item.error}</code></span>
                                <span className={styles.rowNote}>{formatDateTime(item.created, communityText('Date unavailable'))}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : null}
        </React.Fragment>
    );
};

Diagnostics.propTypes = {
    diagnostics: PropTypes.object.isRequired
};

const FeedbackTab = ({focus, projectId}) => {
    const {text: communityText} = useCommunityText();
    const requestFeedback = useCallback(() => api.feedback(projectId).then(data => data.feedback || []), [projectId]);
    const requestDiagnostics = useCallback(() => api.diagnostics(projectId), [projectId]);
    const feedback = useLoaded(requestFeedback, communityText('Could not load feedback.'));
    const diagnostics = useLoaded(requestDiagnostics, communityText('Could not load diagnostics.'));
    const diagnosticsRef = useScrollTo(focus === 'diagnostics', Boolean(feedback.data || feedback.error));
    return (
        <React.Fragment>
            <Group wide icon={MessageCircle} title={communityText('Player feedback')} lead={communityText('Messages players sent from inside the project.')}>
                <FeedbackList feedback={feedback} projectId={projectId} />
            </Group>
            <Group
                wide
                groupRef={diagnosticsRef}
                icon={Activity}
                title={communityText('Player diagnostics')}
                lead={communityText('Anonymous runtime events from the most recent 500 sessions.')}
            >
                <Diagnostics diagnostics={diagnostics} />
            </Group>
        </React.Fragment>
    );
};

FeedbackTab.propTypes = {
    focus: PropTypes.string,
    projectId: PropTypes.string.isRequired
};

export default FeedbackTab;
