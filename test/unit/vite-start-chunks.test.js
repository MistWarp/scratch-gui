import {expect, test} from '@jest/globals';
import {nameStartChunks} from '../../scripts/vite-start-chunks.mjs';

const graph = {
    'editor': {importedIds: ['menu', 'node_modules/ui'], dynamicallyImportedIds: ['window']},
    'player': {importedIds: ['menu'], dynamicallyImportedIds: []},
    'menu': {importedIds: ['node_modules/ui', 'node_modules/engine'], dynamicallyImportedIds: []},
    'window': {importedIds: ['node_modules/ui', 'help'], dynamicallyImportedIds: []},
    'help': {importedIds: [], dynamicallyImportedIds: []},
    'node_modules/ui': {importedIds: [], dynamicallyImportedIds: []},
    'node_modules/engine': {importedIds: ['engine-parts'], dynamicallyImportedIds: []},
    'engine-parts': {importedIds: [], dynamicallyImportedIds: []}
};
const names = nameStartChunks(['editor', 'player'], {
    libraries: id => id.startsWith('node_modules/')
}, id => graph[id]);

test('files are grouped by the pages that need them at start', () => {
    expect(names.get('editor')).toBe('app-20');
    expect(names.get('menu')).toBe('app-22');
    expect(names.get('node_modules/ui')).toBe('libraries-22');
});

test('files a page only needs later stay out of its start', () => {
    expect(names.has('window')).toBe(false);
    expect(names.has('help')).toBe(false);
});

test('what a library needs stays with the libraries, so groups never need each other in a circle', () => {
    expect(names.get('engine-parts')).toBe('libraries-22');
    const needs = new Set();
    for (const [id, name] of names) {
        for (const imported of graph[id].importedIds) {
            if (names.get(imported) !== name) needs.add(`${name}>${names.get(imported)}`);
        }
    }
    for (const need of needs) {
        const [from, to] = need.split('>');
        expect(needs.has(`${to}>${from}`)).toBe(false);
    }
});
