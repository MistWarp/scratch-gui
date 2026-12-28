/** @jest-environment node */
import fs from 'node:fs';
import {initWasm} from '@resvg/resvg-wasm';
import {artwork, draw} from '../../../functions/_share/art.js';
import {cardPath, STATIC_META} from '../../../functions/_share/catalog.js';

const widths = Object.fromEntries(Array.from(`…${Array.from({length: 95}, (_, i) =>
    String.fromCharCode(32 + i)).join('')}`, c => [c, 0.6]));
const kit = {
    bold: widths,
    body: widths,
    labels: {themes: 'Themes'},
    symbols: {},
    logo: fs.readFileSync('src/community/assets/mistwarp-logo.png', 'base64'),
    fonts: ['InterDisplay-Bold.ttf', 'Inter-Medium.ttf'].map(file => fs.readFileSync(`static/og/${file}`))
};

test('each fixed page has its own image', () => {
    const paths = Object.keys(STATIC_META);
    expect(new Set(paths.map(cardPath)).size).toBe(paths.length);
});

test.each(['/classroom/join/code', '/classroom/claim/code', '/classroom/code/students/id',
    '/users/name%7Ecode', '/users/name~code/library', '/mystuff/project/code'])(
    'sensitive paths use fixed artwork for %s', path => {
        expect(cardPath(path)).toMatch(/^\/og\/[a-z-]+\.png$/);
        expect(cardPath(path)).not.toContain('code');
    }
);

test('untrusted text and palette values cannot add SVG elements', () => {
    const svg = artwork(kit, 'themes', {
        title: '<image/> & "hello"',
        description: 'x'.repeat(500),
        themes: null
    });
    expect(svg).toContain('&lt;image/&gt; &amp; &quot;hello&quot;');
    const palette = artwork(kit, 'themes', {
        title: 'Themes',
        themes: [{name: 'Sunset', colors: {primary: '#123456', secondary: 'url(https://example.org)'}}]
    });
    expect(palette).not.toContain('example.org');
    expect(palette.match(/#123456/g)).toHaveLength(1);
    expect(svg).toContain('…');
});

test('the renderer emits a 1200 by 630 PNG and can be reused', async () => {
    await initWasm(fs.readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
    const render = primary => Buffer.from(draw(kit, 'themes', {
        title: 'Themes', themes: [{name: 'Dusk', colors: {primary}}]
    }));
    const png = render('#123456');
    expect(png.toString('ascii', 1, 4)).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    expect(png.equals(render('#654321'))).toBe(false);
});

test('profiles show titles for shared work and handle absent artwork', () => {
    const profile = {title: 'Ada', avatar: 'Ada', description: 'Makes games', count: 2};
    const portfolio = artwork(kit, 'users', {...profile, covers: [{title: 'Puzzle', image: 'data:image/png;base64,'}]});
    expect(portfolio).toContain('Puzzle');
    expect(portfolio).toContain('2 shared projects');
    expect(artwork(kit, 'users', profile)).toContain('Makes games');
});

test('the leaderboard shows the same ranking as the default tab', () => {
    const svg = artwork(kit, 'leaderboard', {title: 'Leaderboard', leaders: [{username: 'Ada', followers: 12}]});
    expect(svg).toContain('12 followers');
});

test('Explore still shows the other thumbnails when one fails', () => {
    const covers = Array.from({length: 3}, () => ({image: 'data:image/png;base64,'}));
    expect(artwork(kit, 'explore', {title: 'Explore', covers}).match(/<image /g)).toHaveLength(3);
});

test('the homepage always uses the MistWarp logo', () => {
    expect(cardPath('/')).toBe('/og/home.png');
    const svg = artwork(kit, 'home', {title: 'MistWarp'});
    expect(svg).toContain(kit.logo);
    expect(svg).toContain('>MistWarp</text>');
    expect(svg).toContain('fill="#ffffff"');
});
