import {describe, expect, jest, test} from '@jest/globals';

import {createMemoryCookies, createMemoryStorage, memoryDatabases} from '../../../src/modules/memory-storage';

describe('memory storage', () => {
    test('behaves like a Storage, including property access', () => {
        const storage = createMemoryStorage({seed: [['a', '1']]});
        storage.setItem('b', '2');
        expect(storage.getItem('a')).toBe('1');
        expect(storage.getItem('missing')).toBeNull();
        expect(storage.length).toBe(2);
        expect(Object.keys(storage)).toEqual(['a', 'b']);
        expect((storage as unknown as Record<string, string>).b).toBe('2');
        storage.removeItem('a');
        expect(storage.key(0)).toBe('b');
        storage.clear();
        expect(storage.length).toBe(0);
    });

    test('leaves out keys that are not accepted and reports the rest', () => {
        const onChange = jest.fn();
        const storage = createMemoryStorage({
            seed: [['no:seed', '1']],
            accepts: key => !key.startsWith('no:'),
            onChange
        });
        storage.setItem('no:thing', '1');
        storage.setItem('yes', '2');
        expect(storage.length).toBe(1);
        expect(onChange.mock.calls).toEqual([['set', 'yes', '2']]);
    });

    test('cookies are kept until they expire', () => {
        const cookies = createMemoryCookies();
        cookies.set('a=1; path=/');
        cookies.set('b=x=y');
        cookies.set('nonsense');
        expect(cookies.get()).toBe('a=1; b=x=y');
        cookies.set('a=; max-age=0');
        cookies.set('b=; expires=Thu, 01 Jan 1970 00:00:00 GMT');
        expect(cookies.get()).toBe('');
    });

    test('database globals come from the given library', () => {
        const factory = {};
        const range = class {};
        expect(memoryDatabases({default: factory, IDBKeyRange: range, other: 1}))
            .toEqual({indexedDB: factory, IDBKeyRange: range});
    });
});
