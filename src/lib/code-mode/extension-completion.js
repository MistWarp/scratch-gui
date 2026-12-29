import {snippetCompletion} from '@codemirror/autocomplete';
import {normalizeSignatures} from 'fractch/browser';
import {getExtensionSignatures} from 'scratch-vm/fractch-context';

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

const blockTemplate = (signature, afterWhen = false) => {
    const call = `${signature.label}(${signature.args.map(arg => `\${${arg.name}}`).join(', ')})`;
    if (HATS.has(signature.blockType)) return `${afterWhen ? '' : 'when '}${call} {\n\t\${}\n}`;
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
    const line = context.state.doc.lineAt(word.from);
    const afterWhen = /\bwhen\s+$/.test(context.state.sliceDoc(line.from, word.from));
    const blocks = extensionBlocks(getVm()).filter(signature =>
        (!afterWhen || HATS.has(signature.blockType)) &&
        signature.extension.toLowerCase().startsWith(namespace));
    if (!blocks.length) return null;
    return {
        from: word.from,
        validFor: /^[A-Za-z0-9]*(?:\.[\w$]*)?$/,
        options: blocks.map(signature => snippetCompletion(blockTemplate(signature, afterWhen), {
            label: signature.label,
            detail: `(${argumentList(signature)})`,
            info: blockKind(signature),
            type: 'function'
        }))
    };
};

export {blockKind, blockTemplate, extensionBlocks, extensionCompletionSource};
