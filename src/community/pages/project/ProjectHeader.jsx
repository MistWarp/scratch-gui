/* eslint-disable max-len */
import React from 'react';
import {Link} from 'react-router-dom';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import {GitFork} from 'lucide-react';
import {projectUrl} from '../../api';
import {aiLevelOf} from '../../../modules/ai-disclosure';
import Avatar from '../../components/Avatar.jsx';
import OrgLabel, {isOrgOwned} from '../../components/OrgLabel.jsx';
import {canViewProjectSource} from '../../project-source-access';
import {fullTime, isoTime, projectPublishedAt, shortTime} from '../../project-times.js';
import {hasRemixDivergence, remixDivergenceCompact, remixParentLabel} from '../../remix-origin.js';
import styles from '../Project.module.css';

const ProjectHeader = ({
    project, title, setTitle, savingTitle, saveTitle, codeHref, phone, actions
}) => {
    const {text: communityText} = useCommunityText();
    const publishedAt = projectPublishedAt(project);
    const aiLevel = aiLevelOf(project);
    const handleTitleKeyDown = event => {
        if (event.key === 'Enter') {
            event.currentTarget.blur();
        }
    };

    return (
        <div className={styles.topBar}>
            <div className={styles.titleBlock}>
                <Link to={`/users/${project.owner}`}>
                    <Avatar
                        username={project.owner}
                        size={phone ? 36 : 44}
                    />
                </Link>
                <div className={styles.titleText}>
                    <div className={styles.titleRow}>
                        {project.isOwner ? (
                            <input
                                className={styles.titleInput}
                                value={title}
                                maxLength={100}
                                aria-label={communityText('Project title')}
                                disabled={savingTitle}
                                onChange={event => setTitle(event.target.value)}
                                onBlur={saveTitle}
                                onKeyDown={handleTitleKeyDown}
                            />
                        ) : <h1>{project.title}</h1>}
                    </div>
                    <div className={styles.bylineRow}>
                        <Link
                            to={`/users/${project.owner}`}
                            className={styles.byline}
                        >{communityText('by {value1}', {value1: project.owner})}</Link>
                        <OrgLabel owned={isOrgOwned(project)} />
                        {publishedAt ? (
                            <time
                                className={styles.publishedTime}
                                dateTime={isoTime(publishedAt)}
                                title={fullTime(publishedAt)}
                            >
                                {project.shared ?
                                    communityText('Shared {value1}', {value1: shortTime(publishedAt)}) :
                                    communityText('Uploaded {value1}', {value1: shortTime(publishedAt)})}
                            </time>
                        ) : null}
                        {aiLevel === 'assisted' || aiLevel === 'generated' ? (
                            <span className={styles.aiLabel}>
                                {aiLevel === 'generated' ? communityText('AI-made') : communityText('AI-assisted')}
                            </span>
                        ) : null}
                    </div>
                    {project.remixFrom ? (
                        <div className={styles.remixRow}>
                            <GitFork size={13} aria-hidden="true" />
                            <span>{communityText('Remixed from')}</span>
                            <Link className={styles.remixLink} to={projectUrl(project.remixFrom)}>
                                {remixParentLabel(project.remixFrom)}
                            </Link>
                            {hasRemixDivergence(project.remixFrom) ? (
                                canViewProjectSource(project) && codeHref ? (
                                    <Link
                                        className={styles.remixDelta}
                                        to={codeHref.replace(/(\?|$)/, '/commits$1')}
                                    >
                                        {remixDivergenceCompact(project.remixFrom, communityText)}
                                    </Link>
                                ) : (
                                    <span className={styles.remixDelta}>
                                        {remixDivergenceCompact(project.remixFrom, communityText)}
                                    </span>
                                )
                            ) : null}
                        </div>
                    ) : null}
                    {project.branding?.tagline ? <p className={styles.brandTagline}>{project.branding.tagline}</p> : null}
                </div>
            </div>
            {actions}
        </div>
    );
};

export default ProjectHeader;
