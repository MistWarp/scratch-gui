import {Resvg} from '@resvg/resvg-wasm';
import {guiColors as accent} from '../../src/lib/themes/accent/mistwarp.js';
import {escapeAttribute} from './project.js';

const text = (x, y, size, value, color, bold = false) => {
    const style = bold ? `font-family="Inter Display" font-weight="700" letter-spacing="${-size * 0.025}"` :
        'font-family="Inter" font-weight="500"';
    return `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" ${style}>${escapeAttribute(value)}</text>`;
};

const printable = (widths, input) => Array.from(String(input).slice(0, 400)
    .replace(/\s+/g, ' '))
    .filter(c => Object.hasOwn(widths, c) && c >= ' ')
    .join('')
    .trim();

const measure = (widths, value, size) =>
    Array.from(value).reduce((sum, c) => sum + (widths[c] * size), 0);

const wrap = (widths, value, size, width, limit) => {
    const chars = Array.from(printable(widths, value));
    const lines = [];
    while (chars.length && lines.length < limit) {
        let length = 0;
        let end = 0;
        while (end < chars.length && length + (widths[chars[end]] * size) <= width) {
            length += widths[chars[end++]] * size;
        }
        const truncate = end < chars.length && lines.length + 1 === limit;
        if (truncate) {
            while (end && length + (widths['…'] * size) > width) length -= widths[chars[--end]] * size;
        } else if (end < chars.length) {
            const space = chars.lastIndexOf(' ', end);
            if (space > 0) end = space;
        }
        lines.push(chars.splice(0, end).join('')
            .trim() + (truncate ? '…' : ''));
        while (chars[0] === ' ') chars.shift();
    }
    return lines;
};

const pink = accent['accent-text'];
const ink = '#111111';
const white = '#f7f5f7';
const gray = '#bdbabd';
const rect = (x, y, width, height, fill, radius = 0) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}"/>`;
const picture = (source, x, y, width, height, radius = 0) => {
    if (!source) return '';
    const id = `crop-${x}-${y}`;
    return `<clipPath id="${id}">${rect(x, y, width, height, white, radius)}</clipPath>
        <image x="${x}" y="${y}" width="${width}" height="${height}" clip-path="url(#${id})"
        preserveAspectRatio="xMidYMid slice" xlink:href="${escapeAttribute(source)}"/>`;
};

const compose = (kit, key, meta) => {
    const heading = meta.headline || meta.title.replace(/ - MistWarp$/, '');
    const label = (x, y, size, value, width, color = white, bold = true) =>
        text(x, y, size, wrap(bold ? kit.bold : kit.body, value, size, width, 1)[0] || '', color, bold);
    const lines = (x, y, size, value, width, count, color, bold = false) =>
        wrap(bold ? kit.bold : kit.body, value, size, width, count)
            .map((line, i) => text(x, y + (i * size * 1.18), size, line, color, bold))
            .join('');
    const covers = meta.covers || [];
    if (key === 'users' && meta.avatar) {
        const x = meta.portrait ? 228 : 60;
        const y = covers.length ? 52 : 144;
        const count = Number.isInteger(meta.count) ? `${meta.count} shared project${meta.count === 1 ? '' : 's'}` : '';
        return picture(meta.portrait, 58, y, 138, 138, 69) +
            label(x, y + 66, 76, heading, 1140 - x) +
            label(x, y + 123, 34, [meta.byline, count].filter(Boolean).join('   ·   '), 1140 - x, pink, false) +
            (covers.length ? covers.map(({image, title}, i) => {
                const left = 58 + (i * 368);
                return picture(image, left, 244, 348, 261, 16) + label(left, 551, 30, title, 348);
            }).join('') : lines(60, 385, 40, meta.description, 1060, 3, gray));
    }
    if (key === 'posts' && meta.avatar) {
        return picture(meta.portrait, 70, 65, 106, 106, 53) +
            label(meta.portrait ? 204 : 70, 136, 52, `@${meta.avatar}`, 910, pink) +
            lines(70, 260, 52, meta.description, 1060, 6, white);
    }
    if (key === 'explore' && covers.length) {
        const count = covers.length >= 4 ? 4 : covers.length;
        const width = 1200 / Math.min(2, count);
        const height = count > 2 ? 315 : 630;
        return covers.slice(0, count).map(({image}, i) =>
            picture(image, (i % 2) * width, Math.floor(i / 2) * height,
                count === 3 && i === 2 ? 1200 : width, height))
            .join('');
    }
    if (key === 'home' && covers.length) {
        const width = 1200 / Math.min(covers.length, 3);
        return picture(`data:image/png;base64,${kit.logo}`, 53, 56, 114, 114) +
            text(190, 151, 102, 'MistWarp', pink, true) +
            text(62, 263, 40, 'Featured projects', white) +
            covers.slice(0, 3).map(({image}, i) => picture(image, i * width, 322, width, 308))
                .join('');
    }
    if (key === 'stats' && Number.isInteger(meta.stats?.totalLoads)) {
        const {loadsByDay, totalLoads} = meta.stats;
        const end = Math.floor(Date.now() / 86400000);
        const values = Array.from({length: 30}, (_, i) => Number(loadsByDay?.[end - 29 + i]) || 0);
        const peak = Math.max(1, ...values);
        return text(54, 146, 124, totalLoads.toLocaleString('en-US'), pink, true) +
            text(60, 208, 42, 'Player loads in the last 30 days', white) +
            values.map((value, i) => {
                const height = Math.round((value / peak) * 294);
                return rect(60 + (36 * i), 572 - height, 28, height,
                    value === peak ? pink : accent['looks-secondary'], 5);
            }).join('');
    }
    if (meta.leaders?.length) {
        return text(64, 99, 56, 'Most followed users', pink, true) +
            meta.leaders.map(({icon, username, followers}, i) => {
                const y = 156 + (i * 146);
                return text(66, y + 75, 46, i + 1, gray) + picture(icon, 140, y, 108, 108, 54) +
                    label(278, y + 75, 58, username, 570) +
                    label(862, y + 71, 36,
                        `${Number(followers).toLocaleString('en-US')} followers`, 308, white, false);
            }).join('');
    }
    if (meta.ideas?.length) {
        return text(60, 105, 66, 'Community ideas', pink, true) +
            meta.ideas.slice(0, 3).map(({title, author}, i) =>
                label(60, 221 + (150 * i), 48, title, 1080) +
                label(60, 269 + (150 * i), 30, `Suggested by ${author}`, 1060, gray, false))
                .join('');
    }
    if (meta.themes?.length) {
        return meta.themes.slice(0, 6).map(({colors, name}, i) => {
            const x = 52 + ((i % 2) * 566);
            const y = 52 + (184 * Math.floor(i / 2));
            const palette = [colors?.primary, colors?.secondary, colors?.tertiary];
            return palette.map((fill, j) =>
                rect(x + (j * 176), y, 176, 93, /^#[a-f\d]{6}$/i.test(fill) ? fill : gray)).join('') +
                label(x, y + 140, 35, name, 524);
        })
            .join('');
    }
    if (key === 'docs') {
        const title = wrap(kit.bold, heading, 75, 1080, 3);
        return rect(0, 0, 1200, 630, '#f8f3fa') +
            text(62, 93, 36, 'MistWarp Docs', '#823588', true) +
            lines(60, 220, 75, heading, 1080, 3, ink, true) +
            lines(62, 309 + ((title.length - 1) * 89), 35, meta.description, 1060, 3, '#514754');
    }
    const title = printable(kit.bold, heading) || kit.labels[key] || 'MistWarp';
    let size = 86;
    while (size > 58 && measure(kit.bold, title, size) > 760) size -= 4;
    const rows = wrap(kit.bold, title, size, 760, 2);
    const subtitle = wrap(kit.body, meta.byline || meta.description || '', 36, 748, 3);
    const baseline = 315 + (size * 0.36) - ((rows.length - 1) * size * 0.54) - (subtitle.length * 25);
    return (kit.symbols[key] || '') +
        rows.map((line, i) => text(60, baseline + (i * size * 1.08), size, line, white, true)).join('') +
        subtitle.map((line, i) => text(62, baseline + ((rows.length - 1) * size * 1.08) + 64 + (i * 46),
            36, line, gray)).join('');
};

export const artwork = (kit, key, meta) =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630">
        ${rect(0, 0, 1200, 630, ink)}${compose(kit, key, meta)}</svg>`;

export const draw = (kit, key, meta) => {
    const renderer = new Resvg(artwork(kit, key, meta), {font: {fontBuffers: kit.fonts}});
    try {
        const image = renderer.render();
        try {
            return image.asPng();
        } finally {
            image.free();
        }
    } finally {
        renderer.free();
    }
};
