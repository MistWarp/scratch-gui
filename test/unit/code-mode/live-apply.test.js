import {ChangeSet} from '@codemirror/state';
import {loadVm} from '../../helpers/code-mode-fixture.js';
import {createFractchClient} from '../../../src/lib/code-mode/fractch-client.js';
import {createTextController, isWaitingForUser} from '../../../src/lib/code-mode/text-controller.js';
import {clearCodeHistory, codeHistoryEntries} from '../../../src/lib/code-mode/code-history.js';
import {undoCodeApply} from '../../../src/lib/code-mode/apply-pipeline.js';
import {setKeyRegion} from '../../../src/lib/code-mode/key-scope.js';
import {clearTexts, getText, isDirty} from '../../../src/lib/code-mode/text-store.js';

let mockBlocks = null;
jest.mock('../../../src/lib/tw-lazy-scratch-blocks.js', () => ({
    isLoaded: () => Boolean(mockBlocks),
    get: () => mockBlocks
}));

const looseBlock = id => ({
    id,
    opcode: 'looks_show',
    next: null,
    parent: null,
    inputs: {},
    fields: {},
    shadow: false,
    topLevel: true,
    x: 5,
    y: 400
});

jest.mock('../../../src/lib/project-replacement.js', () => ({
    prepareProjectReplacement: jest.fn(() => Promise.resolve(() => Promise.resolve()))
}));

const type = (controller, targetId, edit) => {
    const state = getText(targetId);
    const next = edit(state.doc);
    controller.edit(targetId, next, ChangeSet.of([{from: 0, to: state.doc.length, insert: next}], state.doc.length));
    return next;
};

const messageOf = sprite => {
    const say = Object.values(sprite.blocks._blocks).find(block => block.opcode === 'looks_say');
    return say ? sprite.blocks.getBlock(say.inputs.MESSAGE.block).fields.TEXT.value : null;
};

describe('code goes live without an Apply button', () => {
    let vm;
    let sprite;
    let stage;
    let client;
    let controller;
    let confirmImpact;

    beforeEach(async () => {
        clearTexts();
        clearCodeHistory();
        ({vm, sprite} = await loadVm());
        stage = vm.runtime.getTargetForStage();
        client = createFractchClient();
        controller = createTextController({vm, client});
        confirmImpact = jest.fn(() => Promise.resolve(true));
        controller.configure({live: true, confirmImpact});
        await controller.regenerate(sprite.id);
    });

    afterEach(() => {
        controller.dispose();
        client.dispose();
        vm.quit();
    });

    test('code waits while a block is being dragged, and the dragged block does not stay', async () => {
        const workspace = {listeners_: [vm.blockListener], isDragging: () => true};
        mockBlocks = {getMainWorkspace: () => workspace};
        type(controller, sprite.id, text => text.replace('"hi"', '"hello"'));
        sprite.blocks.createBlock(looseBlock('dragged'));
        await new Promise(resolve => setTimeout(resolve, 700));
        expect(messageOf(sprite)).toBe('hi');
        expect(getText(sprite.id).doc).not.toContain('show');
        workspace.isDragging = () => false;
        sprite.blocks.deleteBlock('dragged');
        await controller.flush();
        mockBlocks = null;
        expect(messageOf(sprite)).toBe('hello');
        expect(getText(sprite.id).doc).not.toContain('show');
        expect(sprite.blocks.getBlock('dragged')).toBeUndefined();
    });

    test('code waits while a field of a block is open', async () => {
        let open = true;
        mockBlocks = {
            getMainWorkspace: () => ({listeners_: [vm.blockListener], isDragging: () => false}),
            WidgetDiv: {isVisible: () => open}
        };
        setKeyRegion('blocks');
        type(controller, sprite.id, text => text.replace('"hi"', '"hello"'));
        await new Promise(resolve => setTimeout(resolve, 600));
        expect(messageOf(sprite)).toBe('hi');
        open = false;
        await controller.flush();
        mockBlocks = null;
        setKeyRegion(null);
        expect(messageOf(sprite)).toBe('hello');
    });

    test('a line typed below a block and a new value in that block both go live', async () => {
        const {doc} = getText(sprite.id);
        const from = doc.indexOf('"hi";') + '"hi";'.length;
        const insert = '\n  show;';
        controller.edit(sprite.id, `${doc.slice(0, from)}${insert}${doc.slice(from)}`,
            ChangeSet.of([{from, insert}], doc.length));
        const say = Object.values(sprite.blocks._blocks).find(block => block.opcode === 'looks_say');
        sprite.blocks.changeBlock({
            id: say.inputs.MESSAGE.block,
            element: 'field',
            name: 'TEXT',
            value: 'bye'
        });
        await controller.flush();
        expect(messageOf(sprite)).toBe('bye');
        expect(Object.values(sprite.blocks._blocks).some(block => block.opcode === 'looks_show')).toBe(true);
        expect(getText(sprite.id).conflicts || []).toEqual([]);
        expect(isDirty(getText(sprite.id))).toBe(false);
    });

    test('a block added while the text catches up with the project is kept', async () => {
        const emit = client.emit.bind(client);
        let turns = 0;
        client.emit = (...args) => {
            const result = emit(...args);
            if (turns++ === 0) sprite.blocks.createBlock(looseBlock('second'));
            return result;
        };
        type(controller, sprite.id, text => text.replace('"hi"', '"hello"'));
        sprite.blocks.createBlock(looseBlock('first'));
        await controller.flush();
        expect(messageOf(sprite)).toBe('hello');
        const shows = Object.values(sprite.blocks._blocks).filter(block => block.opcode === 'looks_show');
        expect(shows).toHaveLength(2);
        expect(getText(sprite.id).doc.match(/show;/g)).toHaveLength(2);
    });

    test('cutting a variable and pasting it back leaves its value within reach of undo', async () => {
        const lives = () => Object.values(sprite.variables).find(variable => variable.name === 'lives');
        lives().value = 42;
        const whole = getText(sprite.id).doc;
        type(controller, sprite.id, text => text.replace('var lives = 5;\n', ''));
        await controller.flush();
        expect(lives()).toBeUndefined();
        type(controller, sprite.id, () => whole);
        await controller.flush();
        expect(lives().value).not.toBe(42);
        expect((await undoCodeApply({vm, targetId: sprite.id})).status).toBe('committed');
        expect(lives().value).toBe(42);
    });

    test('valid code reaches the project shortly after typing stops, without a message', async () => {
        type(controller, sprite.id, text => text.replace('"hi"', '"hello"'));
        expect(messageOf(sprite)).toBe('hi');
        await new Promise(resolve => setTimeout(resolve, 450));
        await controller.flush();
        expect(messageOf(sprite)).toBe('hello');
        const state = getText(sprite.id);
        expect(isDirty(state)).toBe(false);
        expect(state.message).toBeNull();
        expect(state.applying).toBe(false);
    });

    test('broken code keeps the last working version and shows its problem', async () => {
        type(controller, sprite.id, text => text.replace('say "hi"', 'say "hi" +'));
        await controller.flush();
        expect(messageOf(sprite)).toBe('hi');
        expect(isWaitingForUser(getText(sprite.id))).toBe(true);
        expect(getText(sprite.id).diagnostics.some(item => item.severity === 'error')).toBe(true);
        type(controller, sprite.id, text => text.replace('say "hi" +', 'say "fixed"'));
        await controller.flush();
        expect(messageOf(sprite)).toBe('fixed');
        expect(isWaitingForUser(getText(sprite.id))).toBe(false);
        expect(getText(sprite.id).diagnostics).toEqual([]);
    });

    test('going back to the running text clears old problems', async () => {
        const before = getText(sprite.id).doc;
        type(controller, sprite.id, text => text.replace('say "hi"', 'say "hi" +'));
        await controller.flush();
        type(controller, sprite.id, () => before);
        await controller.flush();
        expect(getText(sprite.id).diagnostics).toEqual([]);
    });

    test('the text stays exactly as typed', async () => {
        const typed = type(controller, sprite.id, text => `// a note\n\n\n${text.replace('say "hi";', 'say    "hey"  ;')}\n// end`);
        await controller.flush();
        expect(messageOf(sprite)).toBe('hey');
        expect(getText(sprite.id).doc).toBe(typed);
        expect(isDirty(getText(sprite.id))).toBe(false);
        controller.tidy(sprite.id);
        expect(isDirty(getText(sprite.id))).toBe(false);
    });

    test('a big deletion waits for an answer instead of opening a dialog', async () => {
        const lines = Array.from({length: 25}, (_, index) => `  move ${index};`).join('\n');
        type(controller, sprite.id, text => text.replace('say "hi";', `say "hi";\n${lines}`));
        await controller.flush();
        const count = () => Object.values(sprite.blocks._blocks).filter(block => !block.shadow).length;
        const full = count();
        type(controller, sprite.id, text => text.replace(`\n${lines}`, ''));
        await controller.flush();
        expect(count()).toBe(full);
        expect(getText(sprite.id).held.impact.reasons).toContain('manyBlocks');
        expect(isWaitingForUser(getText(sprite.id))).toBe(true);
        await controller.acceptHeld(sprite.id);
        expect(count()).toBe(full - 25);
        expect(getText(sprite.id).held).toBeNull();
        expect(confirmImpact).not.toHaveBeenCalled();
    });

    test('code that needs an unfinished file goes live together with it', async () => {
        await controller.regenerate(stage.id);
        type(controller, sprite.id, text => text.replace('say "hi";', 'points += 1;'));
        await controller.flush();
        type(controller, stage.id, text => text.replace('score', 'points'));
        await controller.flush();
        const names = Object.values(stage.variables).map(variable => variable.name);
        expect(isDirty(getText(sprite.id))).toBe(false);
        expect(names.concat(Object.values(sprite.variables).map(variable => variable.name))).toContain('points');
    });

    test('undoing the typing leaves nothing for the project history to undo', async () => {
        const before = getText(sprite.id).doc;
        type(controller, sprite.id, text => text.replace('"hi"', '"one"'));
        await controller.flush();
        expect(codeHistoryEntries()).toHaveLength(1);
        type(controller, sprite.id, () => before);
        await controller.flush();
        expect(messageOf(sprite)).toBe('hi');
        expect(codeHistoryEntries()).toHaveLength(0);
    });

    test('a live change can be undone from the project history', async () => {
        type(controller, sprite.id, text => text.replace('"hi"', '"one"'));
        await controller.flush();
        expect((await undoCodeApply({vm, targetId: sprite.id})).status).toBe('committed');
        expect(messageOf(sprite)).toBe('hi');
    });

    test('a running script picks up the new code', async () => {
        type(controller, sprite.id, text => text.replace('say "hi";', 'forever {\n    say "a";\n  }'));
        await controller.flush();
        vm.runtime.startHats('event_whenflagclicked');
        expect(vm.runtime.threads.filter(thread => !thread.isKilled)).toHaveLength(1);
        type(controller, sprite.id, text => text.replace('say "a"', 'say "b"'));
        await controller.flush();
        expect(vm.runtime.threads.filter(thread => !thread.isKilled)).toHaveLength(1);
        expect(messageOf(sprite)).toBe('b');
    });

    const variableNames = target => Object.values(target.variables).map(variable => variable.name)
        .sort();

    test('a half typed variable name does not stay in the project', async () => {
        const before = variableNames(sprite);
        type(controller, sprite.id, text => text.replace('say "hi";', 'sc = 5;'));
        await controller.flush();
        expect(variableNames(sprite)).toEqual([...before, 'sc'].sort());
        type(controller, sprite.id, text => text.replace('sc = 5;', 'speed = 5;'));
        await controller.flush();
        expect(variableNames(sprite)).toEqual([...before, 'speed'].sort());
        type(controller, sprite.id, text => text.replace('speed = 5;', 'speed = 5;\n  say speed;'));
        await controller.flush();
        expect(variableNames(sprite)).toEqual([...before, 'speed'].sort());
        expect((await undoCodeApply({vm, targetId: sprite.id})).status).toBe('committed');
    });

    test('a variable made by using it is listed in the text after leaving the editor', async () => {
        type(controller, sprite.id, text => text.replace('say "hi";', 'speed = 5;'));
        await controller.flush();
        expect(getText(sprite.id).doc).not.toContain('var speed');
        controller.tidy(sprite.id);
        expect(getText(sprite.id).doc).toContain('var speed = 0;');
        expect(isDirty(getText(sprite.id))).toBe(false);
        type(controller, sprite.id, text => text.replace('speed = 5;', 'show;'));
        await controller.flush();
        expect(variableNames(sprite)).toContain('speed');
    });

    test('nothing goes live during collaboration', async () => {
        type(controller, sprite.id, text => text.replace('"hi"', '"x"'));
        vm.editingCommands.handler = () => {};
        await controller.flush();
        vm.editingCommands.handler = null;
        expect(messageOf(sprite)).toBe('hi');
        expect(getText(sprite.id).message || null).toBeNull();
    });
});
