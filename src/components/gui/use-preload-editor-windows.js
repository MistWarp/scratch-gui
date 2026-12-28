import {useEffect} from 'react';

import {afterOpening, markOpened} from '../../lib/after-opening.js';
import ListMonitorRows from '../monitor/list-monitor-rows.js';
import {preloadLazyGuiComponents} from './gui-components';

const usePreloadEditorWindows = ({isOpen, isPlayerOnly}) => {
    useEffect(() => {
        if (isOpen) markOpened();
    }, [isOpen]);
    useEffect(() => {
        let isMounted = true;
        afterOpening().then(() => {
            if (!isMounted) return;
            if (isPlayerOnly) ListMonitorRows.preload();
            else preloadLazyGuiComponents();
        });
        return () => {
            isMounted = false;
        };
    }, [isPlayerOnly]);
};

export default usePreloadEditorWindows;
