import {describe, expect, test} from '@jest/globals';
import {privateFileAddress, withoutViewKey} from '../../../src/modules/player-frame';

const HASH = 'a'.repeat(64);
const sources = 'https://api.test/v1/projects/p1/extensions/';
const project = {projectJsonUrl: 'https://api.test/v1/projects/p1/json/v3?k=secret', extensionSources: sources};

describe('withoutViewKey', () => {
    test('drops only the key', () => {
        expect(withoutViewKey('https://api.test/project.json?a=1&k=secret')).toBe('https://api.test/project.json?a=1');
        expect(withoutViewKey('https://api.test/project.json?k=one&k=two')).toBe('https://api.test/project.json');
    });

    test('leaves addresses without a key exactly as they are', () => {
        expect(withoutViewKey('https://api.test/project.json?a=b c')).toBe('https://api.test/project.json?a=b c');
        expect(withoutViewKey('/relative.json?k=1')).toBe('/relative.json?k=1');
    });
});

describe('privateFileAddress', () => {
    test('adds the key back for the project and its saved extensions', () => {
        expect(privateFileAddress('https://api.test/v1/projects/p1/json/v3', project)).toBe(project.projectJsonUrl);
        expect(privateFileAddress(`${sources}${HASH}/source`, project)).toBe(`${sources}${HASH}/source?k=secret`);
    });

    test('works without a key', () => {
        const open = {projectJsonUrl: 'https://api.test/project.json', extensionSources: sources};
        expect(privateFileAddress(open.projectJsonUrl, open)).toBe(open.projectJsonUrl);
        expect(privateFileAddress(`${sources}${HASH}/source`, open)).toBe(`${sources}${HASH}/source`);
    });

    test.each([
        ['the address with its key', project.projectJsonUrl],
        ['another query', `${sources}${HASH}/source?raw=1`],
        ['a path that climbs out', `${sources}../../p2/extensions/${HASH}/source`],
        ['an encoded path', `${sources}%2e%2e/${HASH}/source`],
        ['a short hash', `${sources}abc/source`],
        ['another project', `https://api.test/v1/projects/p2/extensions/${HASH}/source`],
        ['something else on the server', 'https://api.test/v1/projects/p1/commits'],
        ['a value that is not text', {href: project.projectJsonUrl}]
    ])('refuses %s', (_name, address) => {
        expect(privateFileAddress(address, project)).toBeNull();
    });

    test('serves no extensions for a copy without a project id', () => {
        expect(privateFileAddress(`${sources}${HASH}/source`, {projectJsonUrl: project.projectJsonUrl})).toBeNull();
    });
});
