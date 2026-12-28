import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {ChevronRight, Puzzle} from 'lucide-react';
import api from '../../api';
import {useCommunityIntl} from '../../i18n.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import StatusMessage from '../../components/ui/StatusMessage.jsx';
import styles from '../Admin.module.css';

const StoreExtensions = ({query}) => {
    const {text} = useCommunityIntl();
    const [items, setItems] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(() => {
        setError('');
        api.admin.storeExtensions()
            .then(data => setItems(data.extensions))
            .catch(e => setError(e.message || text('Could not load store extensions.')));
    }, [text]);
    useEffect(load, [load]);

    if (error) return <StatusMessage error onRetry={load}>{error}</StatusMessage>;
    if (!items) return <StatusMessage />;
    const statuses = {
        published: text('Published'),
        unlisted: text('Hidden'),
        pending: text('Pending'),
        withdrawn: text('Withdrawn'),
        removed: text('Removed')
    };
    const search = query.trim().toLowerCase().replace(/^@/, '');
    const matches = items.filter(item => [item.id, item.name, item.blockId, item.author]
        .some(value => value.toLowerCase().includes(search)));
    if (!matches.length) return <EmptyState compact icon={Puzzle} title={text('No matching extensions.')} />;

    return (
        <div className={styles.list}>
            {matches.map(item => (
                <Link
                    key={item.id}
                    to={`/extensions/${encodeURIComponent(item.id)}`}
                    className={styles.userRow}
                >
                    <span className={styles.rowInfo}>
                        <span className={styles.rowTitle}>{item.name}</span>
                        <span className={styles.rowMeta}>{`@${item.author} · ${item.blockId}`}</span>
                    </span>
                    <span className={styles.rowMeta}>{statuses[item.status]}</span>
                    <ChevronRight aria-hidden="true" size={16} />
                </Link>
            ))}
        </div>
    );
};

StoreExtensions.propTypes = {query: PropTypes.string.isRequired};

export default StoreExtensions;
