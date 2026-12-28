import {execFileSync} from 'child_process';
import path from 'path';

// Exercise the real package layout: only en.json is shipped in msg/json.
// Other block dictionaries must be extracted from generated scratch_msgs.js.
test('locale generation includes non-English block messages', () => {
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', `
        import {readBlockMessages} from './scripts/vite-blocks.mjs';
        console.log(JSON.stringify({en: readBlockMessages('en'), fr: readBlockMessages('fr')}));
    `], {cwd: path.resolve(__dirname, '../..'), encoding: 'utf8'});
    const {en, fr} = JSON.parse(output);
    expect(Object.keys(fr).length).toBeGreaterThan(200);
    expect(fr.MOTION_MOVESTEPS).toBe('avancer de %1 pas');
    expect(en.MOTION_MOVESTEPS).toBe('move %1 steps');
});

test('locale generation extracts MistWarp defaults and addon translations', () => {
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', `
        import fs from 'node:fs';
        import {readEditorDefaultMessages, writeEditorLocales} from './scripts/vite-locales.mjs';
        const root = process.cwd();
        const conflicts = new Set();
        const defaults = readEditorDefaultMessages(root, conflicts);
        writeEditorLocales(root);
        const generated = name => JSON.parse(fs.readFileSync(root + '/src/generated/editor-locales/' + name + '.json'));
        const {messages: en, blocks} = generated('en');
        const {messages: inCode, otherIds} = generated('en-in-code');
        const ids = [...Object.keys(en), ...Object.keys(inCode), ...otherIds];
        const [texts, blockTexts] = generated('fr');
        const fr = Object.fromEntries(texts.map((text, index) => [ids[index], text]));
        const frBlocks = Object.fromEntries(blockTexts.map((text, index) => [Object.keys(blocks)[index], text]));
        const index = fs.readFileSync(root + '/src/generated/editor-locales/index.js', 'utf8');
        console.log(JSON.stringify({conflicts: [...conflicts], defaults, en, inCode, ids, fr, frBlocks, index}));
    `], {cwd: path.resolve(__dirname, '../..'), encoding: 'utf8'});
    const {conflicts, defaults, en, inCode, ids, fr, frBlocks, index} = JSON.parse(output);
    expect(conflicts).toEqual([]);
    expect(defaults['gui.menuBar.tools']).toBe('Project');
    expect(defaults['gui.gui.findBlocks']).toBe('Find Blocks');
    expect(inCode['gui.menuBar.tools']).toBe('Project');
    expect(en['gui.menuBar.tools']).toBeUndefined();
    expect(Object.keys(inCode).filter(id => id in en || inCode[id] !== defaults[id])).toEqual([]);
    for (const id of ['gui.prompt.ok', 'gui.gui.cloudVariableOption', 'gui.costumeTab.addBlankCostume']) {
        expect(en[id]).toBe(defaults[id]);
    }
    expect(en['block-count/blocks']).toBeTruthy();
    expect(fr['block-count/blocks']).toBeTruthy();
    expect(fr['block-count/blocks']).not.toBe(en['block-count/blocks']);
    expect(fr['gui.menuBar.edit']).toBe('Modifier');
    expect(frBlocks.MOTION_MOVESTEPS).toBe('avancer de %1 pas');
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain('gui.menuBar.caturdayMode');
    expect(index).toContain('"fr": () => import(\'./fr.json\')');
    expect(index.match(/^import .* from /gm)).toEqual(['import english from ']);
});

test('text that repeats English is left out and the rest keeps its place', () => {
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', `
        import {packTranslations} from './scripts/vite-locales.mjs';
        const english = {ok: 'OK', undo: 'Undo', help: 'Help'};
        const ids = ['ok', 'undo', 'help', 'other'];
        console.log(JSON.stringify([
            packTranslations(ids, {ok: 'OK', undo: 'Annuler', help: 'Help'}, english),
            packTranslations(ids, {other: 'Autre', undo: ''}, english),
            packTranslations(ids, {}, english)
        ]));
    `], {cwd: path.resolve(__dirname, '../..'), encoding: 'utf8'});
    expect(JSON.parse(output)).toEqual([[0, 'Annuler'], [0, '', 0, 'Autre'], []]);
});
