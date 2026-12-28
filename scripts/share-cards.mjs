import {createHash} from 'node:crypto';
import {load} from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import opentype from 'opentype.js';
import {initWasm} from '@resvg/resvg-wasm';
import {draw} from '../functions/_share/art.js';
import {fileName, standalone, STATIC_META} from '../functions/_share/catalog.js';
import {escapeAttribute} from '../functions/_share/project.js';

const out = process.argv[2] || 'build';
const folder = path.join(out, 'og');
fs.mkdirSync(folder, {recursive: true});
const fonts = ['InterDisplay-Bold.ttf', 'Inter-Medium.ttf'].map(name => fs.readFileSync(`static/og/${name}`));
const widths = (font, tracking) => {
    const face = opentype.parse(font.buffer.slice(font.byteOffset, font.byteOffset + font.byteLength));
    const result = {};
    for (const code of Object.keys(face.tables.cmap.glyphIndexMap)) {
        const c = String.fromCodePoint(Number(code));
        result[c] = Math.max(0, (face.charToGlyph(c).advanceWidth / face.unitsPerEm) + tracking);
    }
    return result;
};
const kit = {
    bold: widths(fonts[0], -0.025),
    body: widths(fonts[1], 0),
    addresses: {users: 'mistwarp.org/users', p: 'mistwarp.org', project: 'mistwarp.org'},
    labels: {users: 'Creators', project: 'Projects', p: 'Projects'},
    logo: fs.readFileSync('src/community/assets/mistwarp-logo.png', 'base64')
};
await initWasm(fs.readFileSync(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm')));
const write = (key, meta) => {
    kit.labels[key] = meta.title.replace(/ - MistWarp$/, '');
    fs.writeFileSync(path.join(folder, `${key}.png`), draw({...kit, fonts}, key, meta));
};
for (const [route, meta] of Object.entries(STATIC_META)) {
    const headline = {
        '/': 'MistWarp',
        '/compare': 'Compare editors',
        '/stats': 'Community stats'
    }[route];
    const description = {
        '/': 'Create games and animations with Scratch, share your projects and explore what others have made.',
        '/compare': 'See how MistWarp compares with Scratch and TurboWarp.',
        '/shop': 'Find backgrounds and overlays for your Rotur profile.'
    }[route] || meta.description;
    kit.addresses[fileName(route)] = `mistwarp.org${route === '/' ? '' : route}`;
    write(fileName(route), {...meta, headline, description});
}
for (const [key, [title, description]] of Object.entries(standalone)) {
    if (['editor', 'player', 'fullscreen', 'credits', 'addons'].includes(key)) {
        kit.addresses[key] = key === 'editor' ? 'editor.mistwarp.org' : `editor.mistwarp.org/${key}`;
    }
    write(key, {title, description});
}
fs.writeFileSync(path.join(folder, 'art.json'), JSON.stringify(kit));

const addImage = (file, key) => {
    const html = fs.readFileSync(file, 'utf8');
    const head = load(html.slice(0, html.indexOf('</head>')));
    const [label, summary] = standalone[key];
    const title = head('meta[property="og:title"]').attr('content')
        ?.split(' | ')[0] || label;
    const description = head('meta[name="description"]').attr('content') || summary;
    let imageKey = key;
    if (key === 'docs' && title !== label) {
        const hash = createHash('sha256').update(JSON.stringify([title, description]))
            .digest('hex')
            .slice(0, 16);
        imageKey = `docs-${hash}`;
        fs.writeFileSync(path.join(folder, `${imageKey}.png`), draw({...kit, fonts}, key, {title, description}));
    }
    const image = `https://mistwarp.org/og/${imageKey}.png`;
    const tags = {
        'og:title': `${title} - MistWarp`,
        'og:description': description,
        'og:site_name': 'MistWarp',
        'og:image': image,
        'og:image:width': '1200',
        'og:image:height': '630',
        'og:image:alt': title,
        'twitter:card': 'summary_large_image',
        'twitter:image': image,
        'twitter:image:alt': title
    };
    const extra = Object.entries(tags)
        .filter(([name]) => !head(`meta[property="${name}"], meta[name="${name}"]`).length)
        .map(([name, value]) => {
            const attribute = name.startsWith('og:') ? 'property' : 'name';
            return `<meta ${attribute}="${name}" content="${escapeAttribute(value)}">`;
        })
        .join('');
    fs.writeFileSync(file, html.replace('</head>', `${extra}</head>`));
};
for (const key of ['docs', 'package', 'unpackage']) {
    const dir = path.join(out, key);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir, {recursive: true})) {
        if (file.endsWith('.html')) addImage(path.join(dir, file), key);
    }
}
const privacy = path.join(out, 'privacy.html');
if (fs.existsSync(privacy)) addImage(privacy, 'privacy');
