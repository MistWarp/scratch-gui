import {describeSource, nextVersion, splitTags} from '../../src/community/extension-source.js';
import {coverColor} from '../../src/components/extension-cover/extension-cover.jsx';

describe('extension cover', () => {
    test('a cover keeps its colour', () => {
        expect(coverColor('Clock')).toBe(coverColor('Clock'));
        expect(new Set(['Clock', 'Shaders', 'Canvas', 'Tables', 'RDF'].map(coverColor)).size).toBeGreaterThan(1);
    });
});

describe('publishing form', () => {
    test('reads the ID and name out of the file', () => {
        const source = 'class A { getInfo () { return {id: \'clock\', name: "Clock", blocks: []}; } }';
        expect(describeSource(source)).toEqual({blockId: 'clock', name: 'Clock'});
        expect(describeSource('let a = 1;')).toEqual({blockId: '', name: ''});
    });

    test('suggests the next version', () => {
        expect(nextVersion('1.9')).toBe('1.10');
        expect(nextVersion('3')).toBe('4');
        expect(nextVersion('')).toBe('1.0');
        expect(splitTags(' sound, , tools,a,b,c,d')).toEqual(['sound', 'tools', 'a', 'b', 'c']);
    });
});
