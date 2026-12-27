import {expect, test} from '@jest/globals';
import {
    type CatalogItem, groupRows, itemOfEntry, itemState, loadStoreItems, mistiumItems, searchRows,
    turboWarpItems, updateFor
} from '../../../src/modules/extension-catalog';

const STORE = 'https://api.mistwarp.org/v1/extensions';
const EDITOR = 'https://mistwarp.org/editor';
const address = (id: string, version: string) => `${STORE}/${id}/${version}/${id}.js`;

const listing = (id: string, more = {}) => ({
    id,
    blockId: `${id}Blocks`,
    name: id,
    description: 'Blocks',
    author: 'ada',
    version: '1.10',
    image: '',
    votes: 0,
    projects: 0,
    updated: 0,
    tags: [] as string[],
    url: address(id, '1.10'),
    ...more
});
const store = (...listings: ReturnType<typeof listing>[]) => loadStoreItems(
    () => Promise.resolve({total: listings.length, extensions: listings})
);
const loaded = (id: string, url: string | null) => ({id, url, status: 'loaded'});

test('the store is read page by page', async () => {
    const all = Array.from({length: 230}, (_, index) => listing(`e${String(index)}`));
    const paths: string[] = [];
    const items = await loadStoreItems(path => {
        paths.push(path);
        const params = new URLSearchParams(path.split('?')[1]);
        const offset = Number(params.get('offset'));
        return Promise.resolve({
            total: all.length, extensions: all.slice(offset, offset + Number(params.get('limit')))
        });
    });
    expect(paths).toHaveLength(3);
    expect(new Set(items.map(item => item.storeId)).size).toBe(230);
});

test('reading stops when a page comes back empty', async () => {
    let calls = 0;
    const items = await loadStoreItems(() => {
        calls++;
        return Promise.resolve({total: 5, extensions: []});
    });
    expect(items).toEqual([]);
    expect(calls).toBe(1);
});

test('an author cannot tag an extension into another section', async () => {
    const [item] = await store(listing('clock', {tags: ['scratch', 'time']}));
    expect(item).toMatchObject({source: 'community', tags: ['community'], keywords: ['scratch', 'time']});
});

test('gallery extensions keep their translations, credits and samples', () => {
    const extension = {
        id: 'skins',
        slug: 'Lily/Skins',
        name: 'Skins',
        description: 'Costumes',
        nameTranslations: {de: 'Kostüme'},
        by: [{name: 'Lily', link: 'https://example.com/lily'}, {name: 'Ada'}],
        samples: ['A sample'],
        docs: true
    };
    expect(turboWarpItems([extension], 'de', EDITOR)[0]).toMatchObject({
        name: 'Kostüme',
        description: 'Costumes',
        extensionURL: 'https://extensions.turbowarp.org/Lily/Skins.js',
        credits: [{name: 'Lily', link: 'https://example.com/lily'}, {name: 'Ada', link: null}],
        docsURI: 'https://extensions.turbowarp.org/Lily/Skins',
        sampleURI: `${EDITOR}?project_url=https://extensions.turbowarp.org/samples/A%20sample.sb3`
    });
    expect(mistiumItems([extension, {...extension, featured: true}], 'en', EDITOR)).toHaveLength(1);
});

test('the list starts with the project, then goes source by source', async () => {
    const community = await store(
        listing('quiet', {projects: 1}), listing('loved', {votes: 3}), listing('used', {projects: 9})
    );
    const pen = {extensionId: 'pen', source: 'scratch'} as CatalogItem;
    const entries = [loaded('usedBlocks', address('used', '1.0')), loaded('mine', 'data:text/javascript,1')];
    const groups = groupRows([...community, pen], entries);
    expect(groups.map(({name, rows}) => [name, ...rows.map(({key}) => key)])).toEqual([
        ['project', 'project:usedBlocks', 'project:mine'],
        ['scratch', 'scratch:pen'],
        ['community', 'community:loved', 'community:used', 'community:quiet'],
        ['mistwarp'],
        ['turbowarp']
    ]);
    expect(groups[0]?.rows.map(({item}) => item?.storeId)).toEqual(['used', undefined]);
    expect(groups[2]?.rows.map(({entry}) => entry?.id)).toEqual([undefined, 'usedBlocks', undefined]);
});

test('a search puts the best matches first, whatever list they come from', async () => {
    const items = await store(listing('clock'), listing('alarm-clock', {votes: 9}));
    const pen = {extensionId: 'pen', source: 'scratch'} as CatalogItem;
    const entries = [loaded('clockBlocks', address('clock', '1.0')), loaded('mine', 'data:text/javascript,1')];
    const ranks: Record<string, number> = {'clockBlocks': 0, 'mine': 1, 'alarm-clockBlocks': 2, 'pen': -1};
    const [results, ...others] = searchRows([pen, ...items], entries,
        found => ranks['extensionId' in found ? found.extensionId : found.id] ?? -1);
    expect(others).toEqual([]);
    expect(results?.name).toBe('results');
    expect(results?.rows.map(({key}) => key)).toEqual(['community:clock', 'project:mine', 'community:alarm-clock']);
    expect(results?.rows[0]?.entry?.id).toBe('clockBlocks');
});

test('the state of an extension follows what the project really loaded', async () => {
    const [clock] = await store(listing('clock')) as [CatalogItem];
    const pen = {extensionId: 'pen', source: 'scratch'} as CatalogItem;
    expect(itemState(clock, [])).toBe('available');
    expect(itemState(clock, [{...loaded('clockBlocks', address('clock', '1.0')), status: 'denied'}])).toBe('available');
    expect(itemState(clock, [loaded('clockBlocks', address('clock', '1.0'))])).toBe('added');
    expect(itemState(clock, [loaded('clockBlocks', 'https://extensions.mistium.com/featured/Clock.js')])).toBe('added');
    expect(itemState(clock, [loaded('clockBlocks', address('other', '1.0'))])).toBe('taken');
    expect(itemState(clock, [loaded('clockBlocks', 'https://extensions.turbowarp.org/clock.js')])).toBe('taken');
    expect(itemState(pen, [loaded('pen', null)])).toBe('added');
    expect(itemOfEntry(loaded('clockBlocks', 'data:text/javascript,1'), [clock])).toBe(null);
});

test('only an older version from the store can be updated', async () => {
    const items = await store(listing('clock'));
    const [clock] = items as [CatalogItem];
    const entry = (version: string) => loaded('clockBlocks', address('clock', version));
    expect(updateFor(entry('1.9'), items)).toBe(clock);
    expect(updateFor(entry('1'), items)).toBe(clock);
    expect(updateFor(entry('1.10'), items)).toBe(null);
    expect(updateFor(entry('1.10.0'), items)).toBe(null);
    expect(updateFor(entry('2.0'), items)).toBe(null);
    expect(updateFor({...entry('1.9'), status: 'failed'}, items)).toBe(null);
    expect(updateFor(loaded('clockBlocks', 'https://extensions.mistium.com/featured/clock.js'), items)).toBe(null);
    expect(updateFor(entry('1.9'), [{...clock, extensionURL: 'https://example.com/clock.js'}])).toBe(null);
});
