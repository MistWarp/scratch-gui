import PropTypes from 'prop-types';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {embedUrl} from '../../api';
import {embedSandbox} from '../../api/urls.js';
import {stageRatio} from './embed-helpers.js';
import {createPromptQueue} from '../../../modules/prompt-queue';
import PlayerPrompts from './PlayerPrompts.jsx';
import useDeviceBridge from './use-device-bridge.js';
import {useEmbedFetchBridge, useEmbedStorageBridge} from './use-embed-bridges.js';
import useFullscreenBridge from './use-fullscreen-bridge.js';
import usePlayerIsolation from '../../use-player-isolation.js';
import styles from '../ProjectCode.module.css';

const FramedPlayer = ({project, keepsData}) => {
    const [ratio, setRatio] = useState(3 / 4);
    const frame = useRef(null);
    const [prompt, setPrompt] = useState(null);
    const [prompts] = useState(() => createPromptQueue(setPrompt));
    useEmbedFetchBridge(project, frame);
    useEmbedStorageBridge(keepsData ? project : null, frame);
    useFullscreenBridge(frame);
    useDeviceBridge({projectId: project.id, projectName: project.title, prompts, stageFrame: frame});
    useEffect(() => {
        prompts.clear();
    }, [project.id, prompts]);
    const isolated = usePlayerIsolation(project, frame);
    const {id, projectJsonUrl, assetsBase, assetsMirrorBase} = project;
    const src = useMemo(
        () => embedUrl(project, {applyProjectTheme: false, persistStorage: keepsData, isolated}),
        [id, projectJsonUrl, assetsBase, assetsMirrorBase, isolated, keepsData]
    );
    useEffect(() => {
        const onMessage = event => {
            if (!frame.current || event.source !== frame.current.contentWindow) return;
            const data = event.data;
            if (!data || data.type !== 'mw:stage-size') return;
            setRatio(stageRatio(data));
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, []);
    return (
        <React.Fragment>
            <div
                className={styles.previewFrame}
                style={{paddingBottom: `calc(${ratio * 100}% + 100px)`}}
            >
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
            </div>
            <PlayerPrompts roturModal={prompt} />
        </React.Fragment>
    );
};

FramedPlayer.propTypes = {
    keepsData: PropTypes.bool.isRequired,
    project: PropTypes.shape({
        assetsBase: PropTypes.string,
        assetsMirrorBase: PropTypes.string,
        id: PropTypes.string,
        projectJsonUrl: PropTypes.string.isRequired,
        title: PropTypes.string
    }).isRequired
};

export default FramedPlayer;
