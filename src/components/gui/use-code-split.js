import {useCallback, useEffect, useState} from 'react';

import {local} from '../../modules/storage';

const STORAGE_KEY = 'mw:code-mode:blocks-share';
const DEFAULT_SHARE = 0.45;
const MIN_SHARE = 0.25;
const MAX_SHARE = 0.75;
const STEP = 0.05;

const clampShare = value => Math.min(MAX_SHARE, Math.max(MIN_SHARE, value));

const readShare = () => {
    const stored = Number(local.readJSON(STORAGE_KEY, DEFAULT_SHARE));
    return Number.isFinite(stored) && stored > 0 ? clampShare(stored) : DEFAULT_SHARE;
};

const notifyResize = () => window.dispatchEvent(new Event('resize'));

const useCodeSplit = ({containerRef, isRtl, layout}) => {
    const [share, setShare] = useState(readShare);

    useEffect(() => {
        const frame = requestAnimationFrame(notifyResize);
        return () => cancelAnimationFrame(frame);
    }, [layout, share]);

    const update = useCallback(next => {
        const clamped = clampShare(next);
        setShare(clamped);
        local.writeJSON(STORAGE_KEY, clamped);
    }, []);

    const handlePointerDown = useCallback(event => {
        const container = containerRef.current;
        if (event.button !== 0 || !container) return;
        event.preventDefault();
        const rect = container.getBoundingClientRect();
        const handle = event.currentTarget;
        handle.setPointerCapture(event.pointerId);
        const shareAt = x => (isRtl ? rect.right - x : x - rect.left) / rect.width;
        const move = moveEvent => setShare(clampShare(shareAt(moveEvent.clientX)));
        const up = upEvent => {
            handle.removeEventListener('pointermove', move);
            handle.removeEventListener('pointerup', up);
            handle.removeEventListener('pointercancel', up);
            update(shareAt(upEvent.clientX));
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', up);
        handle.addEventListener('pointercancel', up);
    }, [containerRef, isRtl, update]);

    const handleKeyDown = useCallback(event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const change = event.key === 'ArrowRight' ? STEP : -STEP;
        update(share + (isRtl ? -change : change));
    }, [isRtl, share, update]);

    return {share, handleKeyDown, handlePointerDown};
};

export {MAX_SHARE, MIN_SHARE, clampShare};
export default useCodeSplit;
