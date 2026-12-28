import {Resvg} from '@resvg/resvg-wasm';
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

const paletteOf = meta => {
    const p = meta.palette || {};
    const c = meta.colors || {};
    return [...new Set([c.primary, c.tertiary, c.secondary, p.page, p.text, p.accent, p.panel]
        .filter(color => typeof color === 'string' && /^#[a-f\d]{6}$/i.test(color)))].slice(0, 5);
};

const portrait = source => `<defs><clipPath id="portrait"><circle cx="200" cy="299" r="128"/></clipPath></defs>
    <image x="72" y="171" width="256" height="256" clip-path="url(#portrait)" xlink:href="${source}"/>`;

export const artwork = (kit, key, meta) => {
    const palette = paletteOf(meta);
    const x = meta.portrait ? 374 : 72;
    const width = 1128 - x;
    const heading = printable(kit.bold, meta.headline || meta.title.replace(/ - MistWarp$/, '')) ||
        kit.labels[key] || 'MistWarp';
    let size = meta.portrait ? 82 : 92;
    while (size > 60 && measure(kit.bold, heading, size) > width) size -= 4;
    const title = wrap(kit.bold, heading, size, width, 1)[0];
    const byline = meta.byline ? wrap(kit.body, meta.byline, 36, width, 1) : [];
    const description = wrap(kit.body, meta.description, 36, width * 0.84, 3 - byline.length);
    const lines = [...byline, ...description];
    const height = (size * 0.73) + (lines.length ? 22 + (lines.length * 48) : 0) + (palette.length ? 76 : 0);
    const baseline = Math.round(295 - (height / 2) + (size * 0.73));
    const address = Number.isInteger(meta.count) ?
        `${meta.count} shared project${meta.count === 1 ? '' : 's'}` : kit.addresses[key] || `mistwarp.org/${key}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630">
        <rect width="1200" height="630" fill="#1b1820"/>
        <image x="520" y="-18" width="950" height="950" opacity=".075" xlink:href="data:image/png;base64,${kit.logo}"/>
        ${meta.portrait ? portrait(meta.portrait) : ''}
        ${text(x, baseline, size, title, '#f6f5fa', true)}
        ${lines.map((line, i) => text(x, baseline + 70 + (i * 48), 36, line,
        byline.length && !i ? '#d7c0f7' : '#ceccd5')).join('')}
        ${palette.map((fill, i) => `<circle cx="${x + 21 + (i * 56)}" cy="${baseline + 84 + (lines.length * 48)}"
            r="21" fill="${fill}" stroke="#ffffff" stroke-opacity=".18" stroke-width="2"/>`).join('')}
        ${text(72, 573, 28, address, '#aca7b6')}
        ${text(1006, 573, 31, 'MistWarp', '#e6e2ea', true)}
    </svg>`;
};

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
