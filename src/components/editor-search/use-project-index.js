import {useEffect, useState} from 'react';
import {wordMessages} from './messages.js';
import {getProjectSearch} from './project-search.js';

const SLICE_BUDGET_MS = 10;
const REPORT_EVERY_MS = 200;
const SETTLE_MS = 250;

const useProjectIndex = ({homeTargetId, intl, isActive, locale, theme, vm}) => {
    const [revision, setRevision] = useState(0);
    const [isIndexing, setIsIndexing] = useState(false);
    const index = isActive ? getProjectSearch(vm).getIndex({
        greenFlag: intl.formatMessage(wordMessages.greenFlag),
        locale,
        theme
    }) : null;

    useEffect(() => {
        if (!isActive) return;
        let timer = null;
        const stop = getProjectSearch(vm).onChange(() => {
            clearTimeout(timer);
            timer = setTimeout(() => setRevision(value => value + 1), SETTLE_MS);
        });
        return () => {
            clearTimeout(timer);
            stop();
        };
    }, [isActive, vm]);

    useEffect(() => {
        if (!index || !homeTargetId) return;
        let lastReport = performance.now();
        let timer = null;
        const readSprites = () => {
            const start = performance.now();
            let hasMore = true;
            while (hasMore && performance.now() - start < SLICE_BUDGET_MS) hasMore = index.indexNext(homeTargetId);
            if (!hasMore) {
                setIsIndexing(false);
                setRevision(value => value + 1);
                return;
            }
            if (performance.now() - lastReport > REPORT_EVERY_MS) {
                lastReport = performance.now();
                setRevision(value => value + 1);
            }
            timer = setTimeout(readSprites, 0);
        };
        setIsIndexing(true);
        timer = setTimeout(readSprites, 0);
        return () => clearTimeout(timer);
    }, [index, homeTargetId]);

    return {index, isIndexing, revision};
};

export default useProjectIndex;
