import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import React, {useEffect, useState} from 'react';
import {ExternalLink, Heart, Play} from 'lucide-react';
import {Link} from 'react-router-dom';
import api, {projectUrl} from '../api';
import AiTag from './AiTag.jsx';
import Avatar from './Avatar.jsx';
import FeaturedStage from './FeaturedStage.jsx';
import ProjectThumbnail from './ProjectThumbnail.jsx';
import styles from './FeaturedProject.module.css';

const FeaturedProject = ({project}) => {
    const {text: communityText} = useCommunityText();
    const [details, setDetails] = useState(null);
    const [requestedProjectId, setRequestedProjectId] = useState(null);
    const [stageRatio, setStageRatio] = useState(0.75);
    const playRequested = requestedProjectId === project.id;

    useEffect(() => {
        setDetails(null);
        setStageRatio(0.75);
    }, [project.id]);

    useEffect(() => {
        if (!playRequested) return;
        let active = true;
        api.getProject(project.id)
            .then(data => active && setDetails(data.project))
            .catch(() => active && setDetails(project));
        return () => {
            active = false;
        };
    }, [playRequested, project.id]);

    const displayProject = details || project;
    const canEmbed = Boolean(
        details && details.hasContent !== false && details.projectJsonUrl && details.assetsBase
    );

    return (
        <article className={styles.preview}>
            <div className={styles.topBar}>
                <Link to={`/users/${displayProject.owner}`}>
                    <Avatar username={displayProject.owner} size={38} />
                </Link>
                <div className={styles.identity}>
                    <Link to={projectUrl(displayProject)} className={styles.title}>
                        {displayProject.title}
                    </Link>
                    <Link to={`/users/${displayProject.owner}`} className={styles.owner}>
                        {communityText('by {value1}', {value1: displayProject.owner})}
                    </Link>
                </div>
                <Link to={projectUrl(displayProject)} className={styles.openProject}>
                    <ExternalLink size={14} />
                    {communityText('Project page')}
                </Link>
            </div>
            <div
                className={styles.stageWrap}
                style={{paddingBottom: `calc(${stageRatio * 100}% + 52px)`}}
            >
                {canEmbed ? (
                    <FeaturedStage project={details} onRatio={setStageRatio} />
                ) : !playRequested || !details ? (
                    <button
                        type="button"
                        className={styles.thumbnail}
                        aria-label={communityText('Play {value1}', {value1: displayProject.title})}
                        disabled={playRequested}
                        onClick={() => setRequestedProjectId(project.id)}
                    >
                        <ProjectThumbnail
                            project={displayProject}
                            fallbackClassName={styles.thumbnailFallback}
                            lazy
                        />
                        <AiTag project={displayProject} />
                        <span className={styles.playPrompt}>
                            <span className={styles.playIcon}>
                                <Play size={24} fill="currentColor" />
                            </span>
                            {playRequested ? communityText('Loading project…') : communityText('Play project')}
                        </span>
                    </button>
                ) : (
                    <Link to={projectUrl(displayProject)} className={styles.thumbnail}>
                        <ProjectThumbnail
                            project={displayProject}
                            fallbackClassName={styles.thumbnailFallback}
                            lazy
                        />
                    </Link>
                )}
            </div>
            <div className={styles.footer}>
                <div className={styles.stats}>
                    <span><Heart size={14} />{displayProject.loveCount || 0}</span>
                    <span><Play size={14} />{displayProject.views || 0}</span>
                </div>
                {displayProject.description ? (
                    <p className={styles.description}>{displayProject.description}</p>
                ) : null}
            </div>
        </article>
    );
};

export default FeaturedProject;
