import PropTypes from 'prop-types';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Play} from 'lucide-react';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import {embedUrl} from '../../api';
import {embedSandbox} from '../../api/urls.js';
import ProjectThumbnail from '../../components/ProjectThumbnail.jsx';
import {stageRatio} from './embed-helpers.js';
import {createPromptQueue} from '../../../modules/prompt-queue';
import PlayerPrompts from './PlayerPrompts.jsx';
import useDeviceBridge from './use-device-bridge.js';
import {useEmbedFetchBridge, useEmbedStorageBridge} from './use-embed-bridges.js';
import useFullscreenBridge from './use-fullscreen-bridge.js';
import usePlayerIsolation from '../../use-player-isolation.js';
import styles from '../ProjectCode.module.css';

const ProjectPreview = ({project}) => {
    const {text: communityText} = useCommunityText();
    const [playing, setPlaying] = useState(false);
    const [ratio, setRatio] = useState(3 / 4);
    const frame = useRef(null);
    const [prompt, setPrompt] = useState(null);
    const [prompts] = useState(() => createPromptQueue(setPrompt));
    const bridged = playing ? project : null;
    useEmbedFetchBridge(bridged, frame);
    useEmbedStorageBridge(bridged, frame);
    useFullscreenBridge(frame);
    useDeviceBridge({projectId: project.id, projectName: project.title, prompts, stageFrame: frame});
    useEffect(() => {
        prompts.clear();
    }, [project.id, prompts]);
    const isolated = usePlayerIsolation(project, frame);
    const {id, projectJsonUrl, assetsBase, assetsMirrorBase} = project;
    const src = useMemo(
        () => (playing ? embedUrl(project, {applyProjectTheme: false, persistStorage: true, isolated}) : ''),
        [playing, id, projectJsonUrl, assetsBase, assetsMirrorBase, isolated]
    );
    useEffect(() => {
        if (!playing) return;
        const onMessage = event => {
            if (!frame.current || event.source !== frame.current.contentWindow) return;
            const data = event.data;
            if (!data || data.type !== 'mw:stage-size') return;
            setRatio(stageRatio(data));
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [playing]);
    if (project.hasContent === false || !projectJsonUrl) return null;
    return (
        <section className={styles.preview}>
            <h2>{communityText('Preview')}</h2>
            <div
                className={styles.previewFrame}
                style={{paddingBottom: `calc(${ratio * 100}% + 100px)`}}
            >
                {playing ? (
                    <iframe
                        key={src}
                        ref={frame}
                        className={styles.previewStage}
                        src={src}
                        title={project.title}
                        allow="autoplay; fullscreen"
                        referrerPolicy="no-referrer"
                        sandbox={embedSandbox(src)}
                    />
                ) : (
                    <button
                        type="button"
                        className={styles.previewStart}
                        aria-label={communityText('Play {value1}', {value1: project.title})}
                        onClick={() => setPlaying(true)}
                    >
                        <ProjectThumbnail
                            project={project}
                            className={styles.previewThumb}
                            fallbackClassName={styles.previewThumb}
                        />
                        <span className={styles.previewPlay}><Play size={20} /></span>
                    </button>
                )}
            </div>
            <PlayerPrompts roturModal={prompt} />
        </section>
    );
};

ProjectPreview.propTypes = {
    project: PropTypes.shape({
        assetsBase: PropTypes.string,
        assetsMirrorBase: PropTypes.string,
        hasContent: PropTypes.bool,
        id: PropTypes.string,
        projectJsonUrl: PropTypes.string,
        thumbUrl: PropTypes.string,
        title: PropTypes.string
    }).isRequired
};

export default ProjectPreview;
