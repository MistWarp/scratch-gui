import {useCallback, useEffect, useState} from 'react';
import {blockRow, getBlockFinder} from './block-finder.js';

const TYPING_PAUSE_MS = 40;
const MAX_BLOCKS = 40;
const NOTHING_FOUND = {query: '', blocks: [], completion: null};

const toResults = ({blocks, completion}, query) => ({
    query,
    completion,
    blocks: blocks.slice(0, MAX_BLOCKS).map(match => ({row: blockRow(match), score: match.score}))
});

const findRecentBlocks = (vm, intl, recents) => recents.filter(({kind}) => kind === 'block').flatMap(({key}) => {
    const match = getBlockFinder(vm).find(key, intl).blocks.find(({text}) => text === key);
    return match ? [{row: blockRow(match), score: match.score}] : [];
});

const useBlockResults = ({intl, isActive, query, recents, vm}) => {
    const [results, setResults] = useState(NOTHING_FOUND);
    const isPending = isActive && results.query !== query;

    const findNow = useCallback(() => {
        setResults(query ? toResults(getBlockFinder(vm).find(query, intl), query) :
            {...NOTHING_FOUND, blocks: findRecentBlocks(vm, intl, recents)});
    }, [intl, query, recents, vm]);

    useEffect(() => {
        if (!isActive) {
            setResults(NOTHING_FOUND);
            return;
        }
        const timer = setTimeout(findNow, TYPING_PAUSE_MS);
        return () => clearTimeout(timer);
    }, [findNow, isActive]);

    return {blocks: results.blocks, completion: isPending ? null : results.completion, findNow, isPending};
};

export default useBlockResults;
