import {useEffect} from 'react';

import {afterOpening, markOpened} from '../../lib/after-opening.js';
import {preloadLazyGuiComponents} from './gui-components';

const usePreloadEditorWindows = ({isOpen, isPlayerOnly}) => {
    useEffect(() => {
        if (isOpen) markOpened();
    }, [isOpen]);
    useEffect(() => {
        if (isPlayerOnly) return;
        let isMounted = true;
        afterOpening().then(() => {
            if (isMounted) preloadLazyGuiComponents();
        });
        return () => {
            isMounted = false;
        };
    }, [isPlayerOnly]);
};

export default usePreloadEditorWindows;
