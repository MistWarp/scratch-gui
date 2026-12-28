import React from 'react';
import ReactDOMServer from 'react-dom/server.js';
import * as icons from 'lucide-react';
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
    symbols: {},
    labels: {users: 'Creators', project: 'Projects', p: 'Projects'},
    logo: fs.readFileSync('src/community/assets/mistwarp-logo.png', 'base64')
};
await initWasm(fs.readFileSync(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm')));
const illustrations = {
    'home': 'Orbit',
    'explore': 'Compass',
    'bounties': 'Coins',
    'themes': 'Palette',
    'themes-import': 'PaintBucket',
    'extensions': 'Puzzle',
    'posts': 'MessagesSquare',
    'news': 'Newspaper',
    'stats': 'ChartColumn',
    'leaderboard': 'Trophy',
    'spaces': 'PanelsTopLeft',
    'compare': 'GitCompareArrows',
    'roadmap': 'Milestone',
    'trust': 'ShieldCheck',
    'support': 'LifeBuoy',
    'status': 'Activity',
    'perks': 'Sparkles',
    'shop': 'ShoppingBag',
    'search': 'Search',
    'random': 'Shuffle',
    'mystuff': 'FolderOpen',
    'settings': 'Settings',
    'wallet': 'Wallet',
    'purchases': 'Receipt',
    'notifications': 'Bell',
    'admin': 'Shield',
    'classroom': 'GraduationCap',
    'classroom-about': 'Presentation',
    'classroom-join': 'DoorOpen',
    'classroom-claim': 'UserRoundCheck',
    'classroom-school': 'School',
    'classroom-privacy': 'LockKeyhole',
    'classroom-terms': 'ScrollText',
    'classroom-dpa': 'FileCheck',
    'classroom-subprocessors': 'Network',
    'roadmap-changes': 'History',
    'editor': 'MousePointer2',
    'player': 'Play',
    'fullscreen': 'Maximize',
    'embed': 'Code',
    'addons': 'SlidersHorizontal',
    'credits': 'Users',
    'privacy': 'Fingerprint',
    'package': 'Package',
    'unpackage': 'PackageOpen',
    'project': 'GitPullRequest',
    'users': 'UserRound'
};
for (const [key, name] of Object.entries(illustrations)) {
    kit.symbols[key] = ReactDOMServer.renderToStaticMarkup(React.createElement(icons[name], {
        size: 210, strokeWidth: 1.5, color: '#d399e5', x: 893, y: 210
    }));
}
kit.symbols.p = kit.symbols.project;
const write = (key, meta) => {
    kit.labels[key] = meta.title.replace(/ - MistWarp$/, '');
    fs.writeFileSync(path.join(folder, `${key}.png`), draw({...kit, fonts}, key, meta));
};
for (const [route, meta] of Object.entries(STATIC_META)) {
    write(fileName(route), {...meta, headline: route === '/compare' ? 'Compare editors' : null});
}
for (const [key, [title, description]] of Object.entries(standalone)) write(key, {title, description});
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
