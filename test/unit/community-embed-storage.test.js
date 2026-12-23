import {decodeSeed, encodeSeed} from '../../src/modules/player-frame';
import {createProjectStorage, EMBED_STORAGE_SEED_LIMIT, storedSize} from '../../src/community/embed-storage.js';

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
    const most = 'x'.repeat(Math.floor(EMBED_STORAGE_SEED_LIMIT * 0.7));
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

test('saves are measured as they are written in the address of the player', () => {
    expect(storedSize('a', '{"x":1}')).toBeGreaterThan(20);
    const storage = createProjectStorage('p1');
    let kept = 0;
    const items = Array(50).fill('"key"');
    for (let i = 0; i < 100; i++) if (storage.set(`slot${i}`, JSON.stringify({level: i, items}))) kept++;
    expect(kept).toBeGreaterThan(5);
    const seed = {};
    for (const key of Object.keys(localStorage)) seed[key.split(':').pop()] = localStorage.getItem(key);
    const sent = encodeSeed(seed);
    expect(sent.length).toBeLessThan(EMBED_STORAGE_SEED_LIMIT + 100);
});

test('what another tab saved counts after a refresh', () => {
    const storage = createProjectStorage('p1');
    localStorage.setItem('mw:embed-storage:p1:other', 'x'.repeat(Math.floor(EMBED_STORAGE_SEED_LIMIT * 0.7)));
    storage.refresh();
    expect(storage.set('mine', 'x'.repeat(5000))).toBe(false);
});

test('saves arrive in the player exactly as they were', () => {
    const seed = {'a "b"': '{"x":12,"y":[1,2]}', 'emoji': '🎮 é \u0000', 'half': '\ud800', 'empty': ''};
    expect(decodeSeed(encodeSeed(seed))).toEqual(seed);
    expect(encodeSeed(seed)).toMatch(/^[\w-]+$/);
});

test('a JSON save the size older versions allowed still fits', () => {
    expect(storedSize('save', '{"x":12,"y":34},'.repeat(1900))).toBeLessThan(EMBED_STORAGE_SEED_LIMIT);
});
