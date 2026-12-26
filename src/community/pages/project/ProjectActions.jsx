/* eslint-disable max-len */
import React, {useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import {
    GitFork, ExternalLink, ImageUp, MonitorPlay, Flag, MoreHorizontal, Code, Code2, Trash2, Link2, Coins,
    SlidersHorizontal, Bookmark, BookmarkCheck, Star, Library, Eye, EyeOff, Ghost, UserCog, PawPrint
} from 'lucide-react';
import {payLink} from '../../../lib/rotur/payment-window.js';
import VisibilityMenu from '../../components/VisibilityMenu.jsx';
import {canViewProjectSource} from '../../project-source-access';
import {plainClick, setDeveloperMode} from '../../developer-mode.js';
import {sameUser} from '../../format';
import Button from '../../components/ui/Button.jsx';
import Dropdown from '../../../components/dropdown/dropdown.jsx';
import IconButton from '../../components/ui/IconButton.jsx';
import {MenuLink, MenuSeparator, MenuTile, MenuTiles} from '../../components/ui/Menu.jsx';
import ViewModeSwitch from '../../components/ViewModeSwitch.jsx';
import PostToClawModal from '../../components/PostToClawModal.jsx';
import {postUrl} from '../../following-feed.js';
import {isPublicProject} from '../../claw-links.js';
import styles from '../Project.module.css';
import {track} from '../../analytics';
import {adminUserPath} from '../admin/admin-links.js';
import {manageProjectPath} from '../manage/manage-navigation.js';

const ProjectActions = ({
    project, user, visibility, changeVisibility, savingVisibility, remixHref, toggleLibrary, savingLibrary,
    seeInsideHref, codeHref, projectHref, copyLink, setCollectionOpen, thumbnailStatus, useStageThumbnail,
    chooseThumbnailUpload, menuRemix, toggleFeatured, savingFeatured, featuredProject, menuReport, setActionError,
    setDeleteConfirm, openModeration, phone
}) => {
    const {text: communityText} = useCommunityText();
    const navigate = useNavigate();
    const [clawOpen, setClawOpen] = useState(false);
    const canPostToClaw = Boolean(user && isPublicProject({...project, visibility}));
    const supportHref = payLink(project.owner, {note: `Support for ${project.title}`});

    const manageHref = manageProjectPath(project.id);
    const visitor = Boolean(user && !sameUser(project.owner, user.username));
    const isAdmin = Boolean(user && user.isAdmin);
    const isFeatured = featuredProject === project.id;
    const shadowBanned = Boolean(project.shadowBan && project.shadowBan.project);
    const embedCode = `<iframe src="${window.location.origin}/embed?mw=${
        encodeURIComponent(project.id)
    }" width="482" height="412" frameborder="0" scrolling="no" allowfullscreen></iframe>`;

    const menu = ({close}) => {
        const choose = action => () => {
            close();
            action();
        };
        const groups = [
            [
                phone && project.isOwner ? (
                    <MenuLink key="manage" to={manageHref} onClick={close}>
                        <SlidersHorizontal size={16} aria-hidden="true" />{communityText('Manage project')}
                    </MenuLink>
                ) : null,
                phone && canViewProjectSource(project) && codeHref ? (
                    <MenuLink
                        key="developer"
                        to={codeHref}
                        onClick={event => {
                            close();
                            if (plainClick(event)) setDeveloperMode(true);
                        }}
                    >
                        <Code size={16} aria-hidden="true" />{communityText('Developer view')}
                    </MenuLink>
                ) : null,
                phone && user && !project.isOwner ? (
                    <MenuLink
                        key="support"
                        href={supportHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={close}
                    >
                        <Coins size={16} aria-hidden="true" />{communityText('Support {value1}', {value1: project.owner})}
                    </MenuLink>
                ) : null
            ],
            project.isOwner ? [
                <MenuLink key="stage" disabled={thumbnailStatus === 'saving'} onClick={choose(useStageThumbnail)}>
                    <MonitorPlay size={16} aria-hidden="true" />{communityText('Use stage as thumbnail')}
                </MenuLink>,
                <MenuLink key="upload" disabled={thumbnailStatus === 'saving'} onClick={choose(chooseThumbnailUpload)}>
                    <ImageUp size={16} aria-hidden="true" />{communityText('Upload thumbnail')}
                </MenuLink>
            ] : [],
            project.isOwner ? [
                <MenuLink key="remix" disabled={!user} onClick={choose(menuRemix)}>
                    <GitFork size={16} aria-hidden="true" />{communityText('Remix')}
                </MenuLink>,
                project.shared ? (
                    <MenuLink key="feature" disabled={savingFeatured} onClick={choose(toggleFeatured)}>
                        <Star size={16} fill={isFeatured ? 'currentColor' : 'none'} aria-hidden="true" />
                        {isFeatured ? communityText('Remove profile feature') : communityText('Feature on profile')}
                    </MenuLink>
                ) : null
            ] : [],
            visitor ? [
                <MenuLink key="report" onClick={choose(menuReport)}>
                    <Flag size={16} aria-hidden="true" />{communityText('Report')}
                </MenuLink>
            ] : [],
            isAdmin ? [
                <MenuLink
                    key="hide"
                    onClick={choose(() => openModeration(project.moderationHidden ? 'restore' : 'hide'))}
                >
                    {project.moderationHidden ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
                    {project.moderationHidden ? communityText('Restore project') : communityText('Hide project…')}
                </MenuLink>,
                <MenuLink key="shadow" onClick={choose(() => openModeration(shadowBanned ? 'unshadow' : 'shadow'))}>
                    <Ghost size={16} aria-hidden="true" />
                    {shadowBanned ? communityText('Lift shadow ban') : communityText('Shadow ban project…')}
                </MenuLink>,
                visitor ? (
                    <MenuLink key="creator" to={adminUserPath(project.owner)} onClick={close}>
                        <UserCog size={16} aria-hidden="true" />{communityText('Moderate creator')}
                    </MenuLink>
                ) : null
            ] : [],
            project.isOwner && (project.myRole === 'owner' || isAdmin) ? [
                <MenuLink
                    key="trash"
                    danger
                    onClick={choose(() => {
                        setActionError(null);
                        setDeleteConfirm(true);
                    })}
                >
                    <Trash2 size={16} aria-hidden="true" />{communityText('Move to Trash')}
                </MenuLink>
            ] : []
        ].map(group => group.filter(Boolean)).filter(group => group.length);
        return (
            <React.Fragment>
                <MenuTiles>
                    <MenuTile onClick={choose(() => copyLink())}>
                        <Link2 size={18} aria-hidden="true" />{communityText('Copy link')}
                    </MenuTile>
                    {project.shared && visibility === 'public' ? (
                        <MenuTile
                            onClick={choose(() => {
                                track('embed_code_copied');
                                copyLink(embedCode);
                            })}
                        >
                            <Code2 size={18} aria-hidden="true" />{communityText('Copy embed')}
                        </MenuTile>
                    ) : null}
                    {canPostToClaw ? (
                        <MenuTile onClick={choose(() => setClawOpen(true))}>
                            <PawPrint size={18} aria-hidden="true" />{communityText('Post to claw')}
                        </MenuTile>
                    ) : null}
                    {user ? (
                        <MenuTile onClick={choose(() => setCollectionOpen(true))}>
                            <Library size={18} aria-hidden="true" />{communityText('Add to collection')}
                        </MenuTile>
                    ) : null}
                </MenuTiles>
                {groups.map(group => (
                    <React.Fragment key={group[0].key}>
                        <MenuSeparator />
                        {group}
                    </React.Fragment>
                ))}
            </React.Fragment>
        );
    };

    return (
        <React.Fragment>
            {clawOpen && canPostToClaw ? (
                <PostToClawModal
                    project={project}
                    user={user}
                    onClose={() => setClawOpen(false)}
                    onViewPost={id => {
                        setClawOpen(false);
                        navigate(postUrl(id));
                    }}
                />
            ) : null}
            <div className={phone ? styles.phoneActions : styles.topActions}>
                {user && !project.isOwner && !phone ? (
                    <Button
                        as="a"
                        variant="secondary"
                        href={supportHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={communityText('Send {value1} credits on Rotur', {value1: project.owner})}
                    >
                        <Coins size={16} />{communityText('Support')}</Button>
                ) : null}
                {project.isOwner ? (
                    <VisibilityMenu
                        className={styles.ownerVisibility}
                        value={visibility}
                        onChange={changeVisibility}
                        disabled={savingVisibility || Boolean(project.moderationHidden)}
                    />
                ) : project.canRemix ? (
                    <Button
                        as="a"
                        variant="secondary"
                        href={remixHref}
                        title={communityText('Make your own version of this project in the editor.')}
                    >
                        <GitFork size={16} />{communityText('Remix')}</Button>
                ) : null}
                {user && !project.isOwner && !phone ? (
                    <Button
                        variant="secondary"
                        onClick={toggleLibrary}
                        disabled={savingLibrary}
                        aria-pressed={Boolean(project.saved)}
                    >
                        {project.saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
                        {project.saved ? communityText('Remove from library') : communityText('Save to library')}
                    </Button>
                ) : null}
                {project.isOwner && !phone ? (
                    <Button as={Link} variant="secondary" to={manageHref}>
                        <SlidersHorizontal size={16} />{communityText('Manage')}</Button>
                ) : null}
                {canViewProjectSource(project) ? (
                    <Button
                        as="a"
                        variant="primary"
                        href={seeInsideHref}
                    >
                        <ExternalLink size={16} />{communityText('See inside')}</Button>
                ) : null}
                {canViewProjectSource(project) && codeHref && !phone ? (
                    <ViewModeSwitch
                        mode="project"
                        projectHref={projectHref}
                        developerHref={codeHref}
                    />
                ) : null}
                <Dropdown
                    className={styles.menuWrap}
                    menuClassName={styles.actionMenu}
                    renderTrigger={({open, toggle}) => (
                        <IconButton
                            label={communityText('More actions')}
                            aria-expanded={open}
                            aria-haspopup="menu"
                            onClick={toggle}
                        >
                            <MoreHorizontal size={18} />
                        </IconButton>
                    )}
                >
                    {menu}
                </Dropdown>
            </div>
        </React.Fragment>
    );
};

export default ProjectActions;
