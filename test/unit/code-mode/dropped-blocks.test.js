import fs from 'fs';
import path from 'path';
import {EditorState} from '@codemirror/state';
import {ensureSyntaxTree, getIndentation} from '@codemirror/language';
import adapter from 'scratch-vm/adapter';
import {loadVm} from '../../helpers/code-mode-fixture.js';
import {createFractchClient} from '../../../src/lib/code-mode/fractch-client.js';
import {prepareApply} from '../../../src/lib/code-mode/apply-pipeline.js';
import {opcodeTable} from '../../../src/lib/code-mode/fractch-adapter.js';
import {fractchLanguage} from '../../../src/lib/code-mode/fractch-language.js';
import makeToolboxXML from '../../../src/lib/make-toolbox-xml.js';
import {droppedCode, insertionFor} from '../../../src/modules/block-drop';

jest.mock('../../../src/lib/tw-lazy-scratch-blocks.js', () => ({
    isLoaded: () => false,
    get: () => null
}));

const reporters = new Set();
const definitions = path.dirname(require.resolve('scratch-blocks/blocks_vertical/motion.js'));
for (const file of fs.readdirSync(definitions)) {
    const parts = fs.readFileSync(path.join(definitions, file), 'utf8').split(/Blockly\.Blocks\['(\w+)'\]/);
    for (let at = 1; at < parts.length; at += 2) if (/output/.test(parts[at + 1])) reporters.add(parts[at]);
}

const CHOSEN = {
    event_whenkeypressed: ['KEY_OPTION', 'space'],
    event_whenbackdropswitchesto: ['BACKDROP', 'backdrop1'],
    event_whengreaterthan: ['WHENGREATERTHANMENU', 'LOUDNESS']
};

const paletteBlocks = isStage => {
    const xml = makeToolboxXML(false, isStage, 'id', [], 'costume1', 'backdrop1', 'pop');
    const toolbox = new DOMParser().parseFromString(xml, 'text/xml');
    return Array.from(toolbox.querySelectorAll('category > block'))
        .filter(node => node.getAttribute('type') !== 'event_whenbroadcastreceived' &&
            opcodeTable.opcodes[node.getAttribute('type')])
        .map((node, index) => {
            const opcode = node.getAttribute('type');
            node.setAttribute('id', `dropped${index}`);
            const [name, value] = CHOSEN[opcode] || [];
            if (name) {
                const field = toolbox.createElement('field');
                field.setAttribute('name', name);
                field.textContent = value;
                node.appendChild(field);
            }
            return {
                opcode,
                id: `dropped${index}`,
                xml: node.outerHTML.replace(/>\s+</g, '><')
            };
        });
};

const drop = (text, {code, shape}) => {
    const holder = shape === 'reporter' ? 'when flag {\n  say 1;\n}\n' : 'when flag {\n  \n}\n';
    const start = `${text}\n\n`;
    const {from, insert, to} = insertionFor({
        text: start + holder,
        at: start.length + 'when flag {\n  '.length,
        code,
        shape
    });
    const full = start + holder;
    return full.slice(0, from) + insert + full.slice(to);
};

describe('blocks dropped from the palette', () => {
    let vm;
    let client;

    beforeAll(async () => {
        ({vm} = await loadVm());
        client = createFractchClient();
    });

    afterAll(() => {
        client.dispose();
        vm.quit();
    });

    test.each([['sprite', false], ['Stage', true]])('every block for the %s builds', async (name, isStage) => {
        const target = isStage ? vm.runtime.getTargetForStage() :
            vm.runtime.targets.find(each => !each.isStage);
        const base = await client.emit(vm, target.id);
        const blocks = paletteBlocks(isStage);
        for (const {xml} of blocks) {
            for (const block of adapter({xml: {outerHTML: xml}})) target.blocks.createBlock(block);
        }
        const {sourceMap, text} = await client.emit(vm, target.id, {lockCheck: false});
        for (const {id} of blocks) target.blocks.deleteBlock(id);
        const dropped = blocks.map(({id, opcode}) => {
            const script = text.slice(sourceMap.scripts[id].from, sourceMap.scripts[id].to);
            const shape = script.startsWith('script') ? (reporters.has(opcode) ? 'reporter' : 'statement') : 'hat';
            return {code: droppedCode(script, shape), shape};
        });
        for (const shape of ['hat', 'reporter', 'statement']) {
            const some = dropped.filter(block => block.shape === shape);
            expect(some.length).toBeGreaterThan(3);
            const result = await prepareApply({
                vm,
                client,
                targetId: target.id,
                text: some.reduce(drop, base.text),
                previous: base,
                lockedScripts: base.lockedScripts,
                otherTexts: []
            });
            expect([shape, result.reason, (result.diagnostics || []).filter(item => item.severity === 'error')])
                .toEqual([shape, undefined, []]);
            expect(result.status).toBe('ready');
        }
    }, 60000);

    test('an extension event drops as a when script with the cursor inside its body', async () => {
        vm.runtime._registerExtensionPrimitives({
            id: 'eventsPlus',
            name: 'Events+',
            blocks: [{opcode: 'whenStopped', blockType: 'event', text: 'when stopped'}],
            menus: {}
        });
        const target = vm.runtime.targets.find(each => !each.isStage);
        const previous = await client.emit(vm, target.id);
        const xml = '<block type="eventsPlus_whenStopped" id="stop"></block>';
        for (const block of adapter({xml: {outerHTML: xml}})) target.blocks.createBlock(block);
        const {text, sourceMap} = await client.emit(vm, target.id);
        target.blocks.deleteBlock('stop');
        const {from, to} = sourceMap.scripts.stop;
        const code = droppedCode(text.slice(from, to), 'hat');
        const {insert, cursor} = insertionFor({code, shape: 'hat', text: '', at: 0});
        expect(insert).toBe('when eventsPlus.whenStopped() {\n  \n}\n');
        const edited = `${insert.slice(0, cursor)}say "done";${insert.slice(cursor)}`;
        const built = await client.build(vm, target.id, edited, {previous, verifyRoundTrip: true});
        expect(built.diagnostics.filter(item => item.severity === 'error')).toEqual([]);
        const blocks = built.change.blocks;
        const hat = Object.values(blocks).find(block => block.opcode === 'eventsPlus_whenStopped');
        expect(blocks[hat.next].opcode).toBe('looks_say');
    });
});

test('new lines are indented by the braces around them', () => {
    const doc = 'when flag {\nforever {\nsay "{";\n}\n}';
    const state = EditorState.create({doc, extensions: [fractchLanguage]});
    ensureSyntaxTree(state, doc.length, 5000);
    const indents = Array.from({length: 5}, (each, index) => getIndentation(state, state.doc.line(index + 1).from));
    expect(indents).toEqual([0, 2, 4, 2, 0]);
});
