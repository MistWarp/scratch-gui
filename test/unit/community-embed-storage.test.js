import {createProjectStorage, EMBED_STORAGE_SEED_LIMIT} from '../../src/community/embed-storage.js';

const stored = (project, name) => localStorage.getItem(`mw:embed-storage:${project}:${name}`);

beforeEach(() => localStorage.clear());

test('a project keeps what fits and can not fill the browser storage', () => {
    const storage = createProjectStorage('p1');
    expect(storage.set('save', 'a')).toBe(true);
    expect(storage.set('big', 'x'.repeat(EMBED_STORAGE_SEED_LIMIT))).toBe(false);
    for (let i = 0; i < 100; i++) storage.set(`k${i}`, 'x'.repeat(1000));
    const used = Object.keys(localStorage).reduce((sum, key) => sum + localStorage.getItem(key).length, 0);
    expect(used).toBeLessThanOrEqual(EMBED_STORAGE_SEED_LIMIT);
    expect(stored('p1', 'save')).toBe('a');
});

test('replacing and removing saves frees their space', () => {
    const storage = createProjectStorage('p1');
    const most = 'x'.repeat(EMBED_STORAGE_SEED_LIMIT - 100);
    expect(storage.set('a', most)).toBe(true);
    expect(storage.set('a', most)).toBe(true);
    expect(storage.set('b', most)).toBe(false);
    storage.remove('a');
    expect(storage.set('b', most)).toBe(true);
    storage.clear();
    expect(stored('p1', 'b')).toBe(null);
    expect(storage.set('a', most)).toBe(true);
});

test('saves that were already over the limit can shrink, and other projects are left alone', () => {
    localStorage.setItem('mw:embed-storage:p1:old', 'x'.repeat(EMBED_STORAGE_SEED_LIMIT * 2));
    localStorage.setItem('mw:embed-storage:p2:a', 'kept');
    const storage = createProjectStorage('p1');
    expect(storage.set('more', 'x')).toBe(false);
    expect(storage.set('old', 'x'.repeat(EMBED_STORAGE_SEED_LIMIT + 500))).toBe(true);
    storage.clear();
    expect(stored('p1', 'old')).toBe(null);
    expect(stored('p2', 'a')).toBe('kept');
});
