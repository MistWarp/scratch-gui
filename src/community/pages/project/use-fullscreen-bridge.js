import {useEffect} from 'react';

const FULLSCREEN_SETTLE_MS = 1000;

const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;

const canFullscreen = () => Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);

const postToPlayer = (frame, message) => {
    try {
        frame.contentWindow.postMessage(message, '*');
        return true;
    } catch (playerNavigatedAway) {
        return false;
    }
};

const settle = (operation, onFailure) => {
    if (operation && typeof operation.catch === 'function') operation.catch(onFailure);
};

const enterFullscreen = (frame, onFailure) => {
    const request = frame.requestFullscreen || frame.webkitRequestFullscreen;
    if (!request) {
        onFailure();
        return;
    }
    settle(request.call(frame), onFailure);
};

const exitFullscreen = onFailure => {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) settle(exit.call(document), onFailure);
};

const useFullscreenBridge = stageFrame => {
    useEffect(() => {
        const settleChecks = new Set();
        const sendState = () => {
            const frame = stageFrame.current;
            if (!frame || !frame.contentWindow) return;
            postToPlayer(frame, {
                type: 'mw:fullscreen-state',
                available: canFullscreen(),
                fullscreen: fullscreenElement() === frame
            });
        };
        const onMessage = event => {
            const frame = stageFrame.current;
            if (!frame || event.source !== frame.contentWindow) return;
            const data = event.data;
            if (!data || data.type !== 'mw:fullscreen') return;
            const isFullscreen = fullscreenElement() === frame;
            if (data.kind === 'enter' && !isFullscreen) {
                enterFullscreen(frame, sendState);
                const check = window.setTimeout(() => {
                    settleChecks.delete(check);
                    sendState();
                }, FULLSCREEN_SETTLE_MS);
                settleChecks.add(check);
            } else if (data.kind === 'exit' && isFullscreen) {
                exitFullscreen(sendState);
            } else {
                sendState();
            }
        };
        window.addEventListener('message', onMessage);
        document.addEventListener('fullscreenchange', sendState);
        document.addEventListener('webkitfullscreenchange', sendState);
        window.addEventListener('pageshow', sendState);
        return () => {
            for (const check of settleChecks) window.clearTimeout(check);
            window.removeEventListener('pageshow', sendState);
            window.removeEventListener('message', onMessage);
            document.removeEventListener('fullscreenchange', sendState);
            document.removeEventListener('webkitfullscreenchange', sendState);
        };
    }, [stageFrame]);
};

export default useFullscreenBridge;
