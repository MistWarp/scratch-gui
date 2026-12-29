import {snippetCompletion} from '@codemirror/autocomplete';
import {normalizeSignatures} from 'fractch/browser';
import {getExtensionSignatures} from 'scratch-vm/fractch-context';
import {scriptPrefix} from '../../modules/block-drop';

const STATEMENTS = new Set(['command', 'conditional', 'loop']);
const VALUES = new Set(['reporter', 'Boolean', 'boolean']);
const HATS = new Set(['hat', 'event']);

const extensionBlocks = vm => {
    if (!vm || !vm.runtime) return [];
    const manager = vm.extensionManager;
    const {byOpcode} = normalizeSignatures(getExtensionSignatures(vm.runtime));
    const blocks = [];
    for (const signature of byOpcode.values()) {
        if (signature.menu) continue;
        if (manager && manager.isCoreExtension && manager.isCoreExtension(signature.extension)) continue;
        blocks.push(signature);
    }
    return blocks;
};

const argumentList = signature => signature.args.map(arg => arg.name).join(', ');

const blockTemplate = (signature, prefix = '', suffix = '') => {
    const call = `${signature.label}(${signature.args.map(arg => `\${${arg.name}}`).join(', ')})`;
    if (HATS.has(signature.blockType)) {
        const keyword = prefix === 'when' ? '' : 'when ';
        if (suffix.startsWith('(')) return keyword + signature.label;
        if (/^(?:\{|at\b)/.test(suffix)) return keyword + call;
        return `${keyword}${call} {\n\t\${}\n}`;
    }
    if (signature.branches) return `${call} {\n\t\${}\n}`;
    return STATEMENTS.has(signature.blockType) ? `${call};` : call;
};

const blockKind = signature => {
    if (VALUES.has(signature.blockType)) return 'reporter';
    if (STATEMENTS.has(signature.blockType)) return 'statement';
    return signature.blockType;
};

const extensionCompletionSource = getVm => context => {
    const word = context.matchBefore(/[A-Za-z][A-Za-z0-9]*(?:\.[\w$]*)?/);
    if (!word || (word.from === word.to && !context.explicit)) return null;
    const namespace = word.text.split('.')[0].toLowerCase();
    const matching = extensionBlocks(getVm()).filter(signature =>
        signature.extension.toLowerCase().startsWith(namespace));
    if (!matching.length) return null;
    const prefix = scriptPrefix(context.state.sliceDoc(0, word.from));
    const blocks = matching.filter(signature =>
        (HATS.has(signature.blockType) ? prefix !== null : prefix !== 'when'));
    if (!blocks.length) return null;
    const suffix = context.state.sliceDoc(word.to).trimStart();
    return {
        from: word.from,
        validFor: /^[A-Za-z0-9]*(?:\.[\w$]*)?$/,
        options: blocks.map(signature => snippetCompletion(blockTemplate(signature, prefix, suffix), {
            label: signature.label,
            detail: `(${argumentList(signature)})`,
            info: blockKind(signature),
            type: 'function'
        }))
    };
};

export {blockKind, blockTemplate, extensionBlocks, extensionCompletionSource};
