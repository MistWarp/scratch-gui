import {reorderItems} from '../../../src/components/extension-dev/reorder.js';
import makeToolboxXML from '../../../src/lib/make-toolbox-xml.js';
import extensionData from '../../../src/lib/libraries/extensions/index.jsx';

describe('extension manager ordering', () => {
    test('moves an extension category to the requested position', () => {
        expect(reorderItems(['pen', 'music', 'translate'], 2, 0))
            .toEqual(['translate', 'pen', 'music']);
    });

    test('leaves the order unchanged for invalid indexes', () => {
        const items = ['pen', 'music'];
        expect(reorderItems(items, -1, 0)).toBe(items);
        expect(reorderItems(items, 0, 2)).toBe(items);
    });

    test('the generated toolbox honors extension category order', () => {
        const toolbox = makeToolboxXML(false, false, 'target', [
            {id: 'music', xml: '<category id="music"><block type="music_play" /></category>'},
            {id: 'tw', xml: '<category id="tw"><block type="tw_test" /></category>'},
            {id: 'patching', xml: '<category id="patching"><block type="patching_test" /></category>'}
        ]);

        expect(toolbox.indexOf('id="music"')).toBeLessThan(toolbox.indexOf('id="tw"'));
        expect(toolbox.indexOf('id="tw"')).toBeLessThan(toolbox.indexOf('id="patching"'));
    });

    test('the for-each toolbox block uses its variable field', () => {
        const toolbox = makeToolboxXML(false, false, 'target', []);

        expect(toolbox).toContain('<field name="VARIABLE">i</field>');
        expect(toolbox).not.toContain('<value name="VARIABLE">');
    });

    test('multiplayer stays out of the toolbox for existing projects', () => {
        const toolbox = makeToolboxXML(false, false, 'target', [{
            id: 'mistwarpMultiplayer',
            xml: '<category id="mistwarpMultiplayer"><block type="mistwarpMultiplayer_connect" /></category>'
        }]);

        expect(toolbox).not.toContain('mistwarpMultiplayer');
    });

    test('multiplayer stays out of the extension library', () => {
        expect(extensionData.some(extension => extension.extensionId === 'mistwarpMultiplayer')).toBe(false);
    });
});

describe('Strings in Operators', () => {
    afterEach(() => localStorage.clear());

    test('migrates the old choice and splits the categories again without losing the saved order', () => {
        localStorage.setItem('tw:addons', JSON.stringify({'merge-operators': {enabled: true}}));
        const order = ['mwStrings', 'motion', 'operators'];
        const toolbox = () => makeToolboxXML(false, false, 'target', [], '', '', '', undefined, '', order);
        const merged = toolbox();
        expect(merged).not.toContain('id="mwStrings"');
        expect(merged.match(/type="operator_join"/g)).toHaveLength(1);
        expect(merged.split('id="operators"')[1].split('</category>')[0]).toContain('type="operator_join"');
        expect(localStorage.getItem('mw:merge-operators')).toBe('true');
        localStorage.setItem('mw:merge-operators', 'false');
        const separate = toolbox();
        expect(separate).toContain('id="mwStrings"');
        expect(separate.indexOf('id="mwStrings"')).toBeLessThan(separate.indexOf('id="motion"'));
        expect(separate.match(/type="operator_join"/g)).toHaveLength(1);
    });

    test('fills a self-closing Operators category', () => {
        localStorage.setItem('mw:merge-operators', 'true');
        const merged = makeToolboxXML(false, false, 'target', [{id: 'operators', xml: '<category id="operators"/>'}]);
        expect(merged).toContain('type="operator_join"');
        expect(merged).not.toContain('id="mwStrings"');
    });

    test('keeps the Scratch-only palette and custom Operators blocks intact', () => {
        localStorage.setItem('mw:merge-operators', 'true');
        localStorage.setItem('mw:vanilla-palette', 'true');
        const xml = '<category id="operators"><block type="custom_extension"/></category>';
        const merged = makeToolboxXML(false, false, 'target', [{id: 'operators', xml}]);
        expect(merged).toContain('type="custom_extension"');
        expect(merged).toContain('type="operator_join"');
        expect(merged).not.toContain('type="operator_replace"');
        expect(merged).not.toContain('id="mwStrings"');
    });
});
