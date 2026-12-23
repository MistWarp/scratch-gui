import {useEffect, useRef, useState} from 'react';
import {preloadContent} from '../../../lib/community/cached-fetch.js';
import projectRealtime from '../../project-realtime.js';
import {track} from '../../analytics';
import {analyzeBlocks} from './embed-helpers.js';

const useStageContent = (id, project, stageFrame, onPlayStart) => {
    const [stageHeightRatio, setStageHeightRatio] = useState(3 / 4);
    const [blockStats, setBlockStats] = useState(null);
    const [failedExtensions, setFailedExtensions] = useState(0);
    const [contentError, setContentError] = useState(false);
    const playStart = useRef(onPlayStart);
    playStart.current = onPlayStart;

    useEffect(() => {
        const onMessage = event => {
            const frame = stageFrame.current;
            if (!frame || event.source !== frame.contentWindow) return;
            if (!event.data) return;
            if (event.data.type === 'mw:stage-size') {
                const width = Number(event.data.width);
                const height = Number(event.data.height);
                if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
                    setStageHeightRatio(height / width);
                }
                return;
            }
            if (event.data.type === 'mw:diagnostic') {
                projectRealtime.diagnostic(id, event.data.diagnostic);
                if (event.data.diagnostic && event.data.diagnostic.type === 'playtime_start') {
                    track('project_play_start');
                    if (playStart.current) playStart.current();
                }
            }
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [id]);

    const projectJsonUrl = project && project.projectJsonUrl;
    useEffect(() => {
        setBlockStats(null);
        setFailedExtensions(0);
        setContentError(false);
        let active = true;
        if (projectJsonUrl) {
            preloadContent(projectJsonUrl).catch(() => {
                if (active) setContentError(true);
            });
        }
        return () => {
            active = false;
        };
    }, [projectJsonUrl]);

    useEffect(() => {
        const onMessage = event => {
            const frame = stageFrame.current;
            if (!frame || event.source !== frame.contentWindow) return;
            const data = event.data;
            if (!data || data.type !== 'mw:project-metadata') return;
            setBlockStats(analyzeBlocks(data.blockStats));
            setFailedExtensions(Math.max(0, Math.floor(Number(data.failedExtensions)) || 0));
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [projectJsonUrl]);

    return {
        stageHeightRatio,
        setStageHeightRatio,
        blockStats,
        failedExtensions,
        contentError
    };
};

export default useStageContent;
