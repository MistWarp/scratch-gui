import React, {useEffect, useMemo, useRef} from 'react';
import {embedUrl} from '../api';
import {embedSandbox} from '../api/urls.js';
import {useUser} from '../UserContext.jsx';
import usePlayerIsolation from '../use-player-isolation.js';
import {stageRatio} from '../pages/project/embed-helpers.js';
import usePlayerBridge from '../pages/project/use-player-bridge.js';
import PlayerPrompts from '../pages/project/PlayerPrompts.jsx';
import styles from './FeaturedProject.module.css';

const FeaturedStage = ({project, onRatio}) => {
    const {user, loading: userLoading} = useUser();
    const frame = useRef(null);
    const isolated = usePlayerIsolation(project, frame);
    const {id, projectJsonUrl, assetsBase, assetsMirrorBase} = project;
    const src = useMemo(
        () => embedUrl(project, {profilePreview: true, persistStorage: true, isolated}),
        [id, projectJsonUrl, assetsBase, assetsMirrorBase, isolated]
    );
    const {roturModal, gameMarketplace, setGameMarketplace, sendThemeToStage} = usePlayerBridge({
        id, project, user, userLoading, stageFrame: frame
    });

    useEffect(() => {
        const onMessage = event => {
            if (!frame.current || event.source !== frame.current.contentWindow) return;
            const data = event.data;
            if (!data || data.type !== 'mw:stage-size') return;
            onRatio(stageRatio(data));
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [onRatio]);

    return (
        <React.Fragment>
            <iframe
                key={src}
                ref={frame}
                className={styles.stage}
                src={src}
                title={project.title}
                onLoad={sendThemeToStage}
                allow="autoplay; fullscreen"
                referrerPolicy="no-referrer"
                sandbox={embedSandbox(src)}
            />
            <PlayerPrompts
                roturModal={roturModal}
                gameMarketplace={gameMarketplace}
                setGameMarketplace={setGameMarketplace}
            />
        </React.Fragment>
    );
};

export default FeaturedStage;
