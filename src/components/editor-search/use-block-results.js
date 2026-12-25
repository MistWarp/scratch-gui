import {useMemo} from 'react';
import {blockRow, getBlockFinder} from './block-finder.js';

const MAX_BLOCKS = 40;

const toResults = ({blocks, completion}) => ({
    completion,
    blocks: blocks.slice(0, MAX_BLOCKS).map(match => ({row: blockRow(match), score: match.score}))
});

const findRecentBlocks = (vm, intl, recents) => recents.filter(({kind}) => kind === 'block').flatMap(({key}) => {
    const match = getBlockFinder(vm).find(key, intl).blocks.find(({text}) => text === key);
    return match ? [{row: blockRow(match), score: match.score}] : [];
});

const useBlockResults = ({intl, query, recents, vm}) => useMemo(() => (
    query ? toResults(getBlockFinder(vm).find(query, intl)) :
        {blocks: findRecentBlocks(vm, intl, recents), completion: null}
), [intl, query, recents, vm]);

export default useBlockResults;
