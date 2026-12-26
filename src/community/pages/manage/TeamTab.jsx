/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useState} from 'react';
import {Coins, Gift, Trash2, UserPlus, Users} from 'lucide-react';

import {cancelCommerceBounty, listCommerceBounties} from '../../credits';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import IconButton from '../../components/ui/IconButton.jsx';
import SelectMenu from '../../../components/dropdown/select-menu.jsx';
import StatusMessage from '../../components/ui/StatusMessage.jsx';
import Group from './Group.jsx';
import useScrollTo from './use-scroll-to.js';
import styles from './Manage.module.css';

const useRoles = () => {
    const {text: communityText} = useCommunityText();
    return [
        {value: 'editor', label: communityText('Editor'), detail: communityText('Can edit and save anytime, including when you are offline. Can host and join live sessions.')},
        {value: 'maintainer', label: communityText('Maintainer'), detail: communityText('Can edit, publish, and merge changes. Can host and join live sessions.')},
        {value: 'contributor', label: communityText('Contributor'), detail: communityText('Works through pull requests. While in a live session, can edit and save with everyone else.')},
        {value: 'tester', label: communityText('Tester'), detail: communityText('Can open and test private drafts, and watch live sessions without editing.')}
    ];
};

const Teammate = ({disabled, member, onChange, onRemove, roles}) => {
    const {text: communityText} = useCommunityText();
    const role = roles.find(option => option.value === member.role);
    return (
        <li className={styles.teammate}>
            <label className={styles.field}>
                <span>{communityText('Username')}</span>
                <input
                    disabled={disabled}
                    value={member.username}
                    placeholder={communityText('Rotur username')}
                    onChange={event => onChange({username: event.target.value})}
                />
            </label>
            <div className={styles.field}>
                <span>{communityText('Role')}</span>
                <SelectMenu
                    ariaLabel={communityText('Role')}
                    disabled={disabled}
                    options={roles}
                    value={member.role}
                    onChange={value => onChange({role: value})}
                />
            </div>
            <label className={styles.field}>
                <span>{communityText('Sale share')}</span>
                <span className={styles.percent}>
                    <input
                        type="number"
                        min="0"
                        max="50"
                        step="1"
                        disabled={disabled}
                        value={member.share || 0}
                        onChange={event => onChange({share: event.target.value})}
                    />
                    <span aria-hidden="true">%</span>
                </span>
            </label>
            <IconButton
                variant="danger"
                className={styles.removeTeammate}
                label={communityText('Remove {value1}', {value1: member.username || communityText('teammate')})}
                disabled={disabled}
                onClick={onRemove}
            >
                <Trash2 size={15} />
            </IconButton>
            {role ? <p className={styles.roleDetail}>{role.detail}</p> : null}
        </li>
    );
};

Teammate.propTypes = {
    disabled: PropTypes.bool,
    member: PropTypes.object.isRequired,
    onChange: PropTypes.func.isRequired,
    onRemove: PropTypes.func.isRequired,
    roles: PropTypes.arrayOf(PropTypes.object).isRequired
};

const Bounties = ({groupRef, projectId}) => {
    const {text: communityText} = useCommunityText();
    const [items, setItems] = useState(null);
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState('');

    const load = useCallback(() => {
        let active = true;
        setItems(null);
        listCommerceBounties({source: 'mistwarp', resource_type: 'project', resource_id: projectId, status: ''})
            .then(data => active && setItems(data.bounties || []))
            .catch(error => {
                if (!active) return;
                setItems([]);
                setStatus(error.message || communityText('Could not load bounties.'));
            });
        return () => {
            active = false;
        };
    }, [projectId]);

    useEffect(load, [load]);

    const cancel = async id => {
        setBusy(true);
        setStatus('');
        try {
            await cancelCommerceBounty(id);
            setStatus(communityText('Bounty cancelled and refunded.'));
            load();
        } catch (error) {
            setStatus(error.message || communityText('Could not cancel the bounty.'));
        } finally {
            setBusy(false);
        }
    };

    let list = <StatusMessage compact />;
    if (items && !items.length) list = <EmptyState compact icon={Gift} title={communityText('No bounties yet')} />;
    else if (items) {
        list = (
            <ul className={styles.rows}>
                {items.map(item => (
                    <li key={item.id} className={styles.row}>
                        <span className={styles.rowText}>
                            <strong>{item.title}</strong>
                            <span>{item.description}</span>
                        </span>
                        <span className={styles.amount}><Coins size={14} aria-hidden="true" />{item.amount}</span>
                        <span className={styles.rowNote}>{item.status}</span>
                        {item.status === 'open' ? (
                            <Button size="small" disabled={busy} onClick={() => cancel(item.id)}>{communityText('Cancel')}</Button>
                        ) : null}
                    </li>
                ))}
            </ul>
        );
    }

    return (
        <Group
            wide
            groupRef={groupRef}
            icon={Gift}
            title={communityText('Project bounties')}
            lead={communityText('New bounties are paused while MistWarp moves payments to Rotur. Bounties already funded still pay out when you merge a linked pull request, and you can cancel them for a refund.')}
        >
            {list}
            <p className={styles.hint} role="status">{status}</p>
        </Group>
    );
};

Bounties.propTypes = {
    groupRef: PropTypes.object,
    projectId: PropTypes.string.isRequired
};

const TeamTab = ({disabled, focus, onChange, project, team}) => {
    const {text: communityText} = useCommunityText();
    const roles = useRoles();
    const bountiesRef = useScrollTo(focus === 'bounties');
    const update = (index, change) => onChange('team', team.map((member, i) => (i === index ? {...member, ...change} : member)));
    return (
        <React.Fragment>
            <Group
                wide
                icon={Users}
                title={communityText('Project team')}
                lead={communityText('Give other people access without sharing your account.')}
                actions={(
                    <Button
                        disabled={disabled}
                        onClick={() => onChange('team', [...team, {username: '', role: 'editor', share: 0}])}
                    >
                        <UserPlus size={16} aria-hidden="true" />{communityText('Add teammate')}
                    </Button>
                )}
            >
                {team.length ? (
                    <ul className={styles.rows}>
                        {team.map((member, index) => (
                            <Teammate
                                key={index}
                                disabled={disabled}
                                member={member}
                                roles={roles}
                                onChange={change => update(index, change)}
                                onRemove={() => onChange('team', team.filter((item, i) => i !== index))}
                            />
                        ))}
                    </ul>
                ) : (
                    <EmptyState compact icon={Users} title={communityText('No teammates yet')}>
                        {communityText('Add someone when you are ready to work together.')}
                    </EmptyState>
                )}
            </Group>
            <Bounties groupRef={bountiesRef} projectId={project.id} />
        </React.Fragment>
    );
};

TeamTab.propTypes = {
    disabled: PropTypes.bool,
    focus: PropTypes.string,
    onChange: PropTypes.func.isRequired,
    project: PropTypes.object.isRequired,
    team: PropTypes.arrayOf(PropTypes.object).isRequired
};

export default TeamTab;
