import {getScratchBlocks} from '../../modules/blocks-registry';
import {scoreText} from '../../modules/editor-search';
import {BlockTypeInfo} from '../../lib/spotlight/BlockTypeInfo.js';
import WorkspaceQuerier from '../../lib/spotlight/WorkspaceQuerier.js';
import {wordMessages} from './messages.js';

const CHANGED_EVENTS = ['EXTENSION_ADDED', 'EXTENSION_REMOVED', 'EXTENSIONS_REORDERED', 'BLOCKSINFO_UPDATE'];

const ICON_WORDS = {
    '/_general/blocks/green-flag': wordMessages.greenFlag,
    '/_general/blocks/clockwise': wordMessages.clockwise,
    '/_general/blocks/anticlockwise': wordMessages.anticlockwise
};

const createBlockFinder = vm => {
    const querier = new WorkspaceQuerier();
    let indexedFor = null;

    const forget = () => {
        indexedFor = null;
    };
    CHANGED_EVENTS.forEach(event => vm.on(event, forget));

    const prepare = intl => {
        const ScratchBlocks = getScratchBlocks();
        const workspace = ScratchBlocks && ScratchBlocks.getMainWorkspace();
        if (!workspace || !workspace.getToolbox || !workspace.getToolbox()) return false;
        const target = vm.editingTarget;
        const variables = BlockTypeInfo.getVariablesKey(workspace);
        if (
            indexedFor && indexedFor.workspace === workspace && indexedFor.target === target &&
            indexedFor.variables === variables && indexedFor.locale === intl.locale
        ) return true;
        const types = BlockTypeInfo.getBlocks(
            ScratchBlocks, vm, workspace, path => intl.formatMessage(ICON_WORDS[path])
        );
        if (!types.length) return false;
        querier.indexWorkspace(types);
        indexedFor = {workspace, target, variables, locale: intl.locale};
        return true;
    };

    const find = (query, intl) => {
        if (!query.trim() || !prepare(intl)) return {blocks: [], completion: null};
        const {illegalResult, results} = querier.queryWorkspace(query);
        const blocks = results
            .map((result, position) => {
                const text = result.toText(false);
                return {
                    block: result.getBlock(),
                    completion: result.toText(true),
                    position,
                    score: scoreText(text, query) || 1,
                    text
                };
            })
            .sort((a, b) => b.score - a.score || a.position - b.position);
        return {blocks, completion: illegalResult ? illegalResult.toText(true) : null};
    };

    return {find, prepare};
};

const finders = new WeakMap();

const getBlockFinder = vm => {
    if (!finders.has(vm)) finders.set(vm, createBlockFinder(vm));
    return finders.get(vm);
};

const blockRow = ({block, completion, text}) => ({
    id: `add:${text}`,
    kind: 'add',
    title: text,
    block,
    completion
});

export {
    blockRow,
    getBlockFinder
};
