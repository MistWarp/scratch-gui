import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {ExternalLink, Heart, Play} from 'lucide-react';
import {Link} from 'react-router-dom';
import api, {embedUrl, projectUrl} from '../api';
import {embedSandbox} from '../api/urls.js';
import usePlayerIsolation from '../use-player-isolation.js';
import Avatar from './Avatar.jsx';
import ProjectThumbnail from './ProjectThumbnail.jsx';
import styles from './FeaturedProject.module.css';

const FeaturedProject = ({project}) => {
    const {text: communityText} = useCommunityText();
    const [details, setDetails] = useState(null);
    const [requestedProjectId, setRequestedProjectId] = useState(null);
    const [stageRatio, setStageRatio] = useState(0.75);
    const stageFrame = useRef(null);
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

    useEffect(() => {
        const onMessage = event => {
            if (!stageFrame.current || event.source !== stageFrame.current.contentWindow) return;
            const data = event.data;
            if (!data || data.type !== 'mw:stage-size' || !(data.width > 0) || !(data.height > 0)) return;
            setStageRatio(data.height / data.width);
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, []);

    const displayProject = details || project;
    const canEmbed = Boolean(
        details && details.hasContent !== false && details.projectJsonUrl && details.assetsBase
    );
    const isolated = usePlayerIsolation(details, stageFrame);
    const src = useMemo(
        () => (canEmbed ? embedUrl(details, {bridge: false, profilePreview: true, isolated}) : ''),
        [canEmbed, details, isolated]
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
                    <iframe
                        key={src}
                        ref={stageFrame}
                        className={styles.stage}
                        src={src}
                        title={displayProject.title}
                        allow="autoplay; fullscreen"
                        sandbox={embedSandbox(src)}
                    />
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
