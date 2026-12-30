import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
/* eslint-disable max-len */
import React, {useEffect, useRef, useState} from 'react';
import {Link, useLocation, useNavigate} from 'react-router-dom';
import {Clock3, FolderOpen, Ban, Settings, UserMinus, UserPlus, Users} from 'lucide-react';
import api from '../api';
import Avatar from '../components/Avatar.jsx';
import OrgLabel, {isOrgOwned} from '../components/OrgLabel.jsx';
import StudioDiscussions from './StudioDiscussions.jsx';
import StudioEvents from './StudioEvents.jsx';
import useSpaceCommentSource from '../space-comments.js';
import ProjectCard from '../components/ProjectCard.jsx';
import ProjectThumbnail from '../components/ProjectThumbnail.jsx';
import RichText from '../components/RichText.jsx';
import SpaceProjectPicker from '../components/SpaceProjectPicker.jsx';
import UnderlineTabs from '../components/UnderlineTabs.jsx';
import {tabPanelProps} from '../components/SectionTabs.jsx';
import Button from '../components/ui/Button.jsx';
import CardGrid from '../components/ui/CardGrid.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Notice from '../components/ui/Notice.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import {formatPlaytime} from '../format';
import styles from './Studio.module.css';

const Studio = ({id, space, user, login, load}) => {
    const {text: communityText} = useCommunityText();
    const navigate = useNavigate();
    const {search, hash} = useLocation();
    const params = new URLSearchParams(search);
    const topic = hash.match(/^#comment-id-(.+)$/)?.[1] || params.get('topic');
    const setTab = key => navigate(`/spaces/${id}?tab=${key}`);
    const [confirmBlock, setConfirmBlock] = useState('');
    const members = space.members || [];
    const joined = space.joined;
    const blocked = space.membershipBlocked && !space.canManage;
    const canJoin = Array.isArray(space.members) && !space.canManage && space.visibility !== 'private' && !blocked;
    const disabledReason = blocked ? communityText('You cannot participate in this studio.') :
        canJoin && !joined ? communityText('Join this studio to start a discussion or reply.') : '';
    const [error, setError] = useState('');
    const [actionBusy, setActionBusy] = useState('');
    const actionLocks = useRef(new Set());
    const currentId = useRef(id);
    currentId.current = id;
    const commentSource = useSpaceCommentSource(id);

    useEffect(() => {
        setActionBusy('');
        setError('');
    }, [id]);

    const act = async (key, request) => {
        if (!user) return login();
        if (actionLocks.current.has(id)) return;
        actionLocks.current.add(id);
        setActionBusy(key);
        setError('');
        try {
            await request();
            if (currentId.current === id) {
                setConfirmBlock('');
                await load();
            }
        } catch (requestError) {
            if (currentId.current === id) setError(requestError.message || communityText('Could not update this studio.'));
        } finally {
            actionLocks.current.delete(id);
            if (currentId.current === id) setActionBusy('');
        }
    };
    const follow = () => act('follow', () => (space.following ? api.unfollowSpace(id) : api.followSpace(id)));
    const respondToInvite = accepted => act('invite', () => api.respondSpaceInvitation(id, accepted));
    const roster = [
        [space.owner, communityText('Owner')],
        ...space.managers.map(name => [name, communityText('Curator')]),
        ...members.map(name => [name, communityText('Member'), true])
    ];
    const tabs = [
        {key: 'home', label: communityText('Home')},
        {key: 'projects', label: communityText('Projects')},
        {key: 'discussions', label: communityText('Discussions')},
        {key: 'events', label: communityText('Events')},
        {key: 'members', label: communityText('Members')}
    ];
    const tab = topic ? 'discussions' : tabs.find(item => item.key === params.get('tab'))?.key || 'home';
    const coverProject = space.projects[0];

    return (
        <main className={styles.page}>
            <PageHeader
                compact
                icon={FolderOpen}
                backTo="/spaces?kind=studio"
                backLabel={communityText('All studios')}
                title={space.title}
            />
            {space.invited ? (
                <Notice
                    icon={Users}
                    title={communityText('You have been invited to curate this studio.')}
                    action={(
                        <React.Fragment>
                            <Button variant="primary" busy={actionBusy === 'invite'} busyLabel={communityText('Responding…')} disabled={Boolean(actionBusy)} onClick={() => respondToInvite(true)}>{communityText('Accept')}</Button>
                            <Button disabled={Boolean(actionBusy)} onClick={() => respondToInvite(false)}>{communityText('Decline')}</Button>
                        </React.Fragment>
                    )}
                    className={styles.invite}
                >
                    {communityText('Curators can organise projects and update studio details.')}
                </Notice>
            ) : null}
            <div className={styles.layout}>
                <aside className={styles.sidebar}>
                    <div className={styles.cover}>{space.thumbnailUrl ? <img className={styles.coverImage} src={space.thumbnailUrl} alt="" /> : coverProject ? <ProjectThumbnail project={coverProject} className={styles.coverImage} fallbackClassName={styles.coverFallback} /> : <FolderOpen size={44} />}</div>
                    <div className={styles.description}><RichText text={space.description || communityText('No description yet.')} /></div>
                    <div className={styles.actions}>
                        {canJoin || joined ? (
                            <Button
                                variant={joined ? 'secondary' : 'primary'}
                                busy={actionBusy === 'join'}
                                disabled={Boolean(actionBusy)}
                                onClick={() => act('join', () => api.studioMembership(id, !joined))}
                            >
                                {joined ? <UserMinus size={16} /> : <UserPlus size={16} />}
                                {joined && space.canManage ? communityText('Stop event notifications') :
                                    joined ? communityText('Leave studio') : communityText('Join studio')}
                            </Button>
                        ) : null}
                        <Button busy={actionBusy === 'follow'} busyLabel={communityText('Updating…')} disabled={Boolean(actionBusy)} onClick={follow}>{space.following ? <UserMinus size={16} /> : <UserPlus size={16} />}{space.following ? communityText('Following') : communityText('Follow studio')}</Button>
                        {space.canManage ? <Button as={Link} to={`/spaces/${id}/manage`}><Settings size={16} />{communityText('Manage')}</Button> : null}
                    </div>
                    {canJoin && !joined ? <p className={styles.hint}>{communityText('Joining lists you as a member and turns on event notifications.')}</p> : null}
                    <dl className={styles.stats}>
                        <div><dt><Users size={16} />{communityText('Members')}</dt><dd>{roster.length}</dd></div>
                        <div><dt><Clock3 size={16} />{communityText('Total play time')}</dt><dd>{formatPlaytime(space.totalPlaytimeMs, false)}</dd></div>
                        <div><dt><Users size={16} />{communityText('Followers')}</dt><dd>{space.followerCount || 0}</dd></div>
                        <div><dt>{communityText('Created by')}</dt><dd><Link to={`/users/${space.owner}`}>{space.owner}</Link> <OrgLabel owned={isOrgOwned(space)} /></dd></div>
                    </dl>
                </aside>
                <section className={styles.content}>
                    <UnderlineTabs items={tabs} value={tab} onChange={setTab} className={styles.tabs} ariaLabel={communityText('Studio sections')} idPrefix="studio" />
                    {error ? <Notice variant="error">{error}</Notice> : null}
                    <div className={styles.panel} key={tab} {...tabPanelProps('studio', tab)}>
                        {tab === 'home' || tab === 'events' ? <StudioEvents space={space} home={tab === 'home'} load={load} /> : null}
                        {tab === 'home' || tab === 'discussions' ? (
                            <StudioDiscussions space={space} source={commentSource} home={tab === 'home'} topic={topic} disabledReason={disabledReason} />
                        ) : null}
                        {tab === 'home' && space.projects.length ? (
                            <section>
                                <SectionHeading icon={FolderOpen} title={communityText('Latest projects')} link={`/spaces/${id}?tab=projects`} />
                                <CardGrid>{space.projects.slice(-3).reverse().map(project => <ProjectCard key={project.id} project={project} />)}</CardGrid>
                            </section>
                        ) : null}
                        {tab === 'projects' ? (
                            <section>
                                <SectionHeading
                                    icon={FolderOpen}
                                    title={communityText('Projects')}
                                    lead={communityText('Projects collected and shared by this studio.')}
                                    actions={(space.openSubmissions && !blocked) || space.canManage ? <SpaceProjectPicker space={space} onAdded={load} /> : null}
                                />
                                {space.projects.length ? (
                                    <CardGrid>{space.projects.map(project => <ProjectCard key={project.id} project={project} />)}</CardGrid>
                                ) : (
                                    <EmptyState icon={FolderOpen} title={communityText('No projects yet')}>
                                        {space.openSubmissions ? communityText('Add the first project to this studio.') : communityText('The curators have not added anything yet.')}
                                    </EmptyState>
                                )}
                            </section>
                        ) : null}
                        {tab === 'members' ? (
                            <section>
                                <SectionHeading icon={Users} title={communityText('Members')} count={roster.length} />
                                {roster.map(([name, role, ordinary]) => (
                                    <div className={styles.row} key={name}>
                                        <Avatar username={name} size={36} />
                                        <span className={styles.details}><Link to={`/users/${name}`}><strong>{name}</strong></Link><small>{role}</small></span>
                                        {space.canManage && ordinary ? (
                                            confirmBlock === name ? (
                                                <div className={styles.actions}>
                                                    <Button variant="danger" disabled={Boolean(actionBusy)} onClick={() => act('block', () => api.blockStudioMember(id, name, true))}>
                                                        {communityText('Remove and block')}
                                                    </Button>
                                                    <Button onClick={() => setConfirmBlock('')}>{communityText('Cancel')}</Button>
                                                </div>
                                            ) : <Button size="small" onClick={() => setConfirmBlock(name)}>{communityText('Block')}</Button>
                                        ) : null}
                                    </div>
                                ))}
                                {space.canManage && space.blockedMembers?.length ? (
                                    <>
                                        <SectionHeading icon={Ban} title={communityText('Blocked members')} />
                                        {space.blockedMembers.map(name => (
                                            <div className={styles.row} key={name}>
                                                <span className={styles.details}>{name}</span>
                                                <Button size="small" disabled={Boolean(actionBusy)} onClick={() => act('unblock', () => api.blockStudioMember(id, name, false))}>{communityText('Unblock')}</Button>
                                            </div>
                                        ))}
                                    </>
                                ) : null}
                            </section>
                        ) : null}
                    </div>
                </section>
            </div>
        </main>
    );
};

export default Studio;
