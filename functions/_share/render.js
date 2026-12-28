import {content} from './content.js';
import {initWasm} from '@resvg/resvg-wasm';
import wasm from '@resvg/resvg-wasm/index_bg.wasm';
import {draw} from './art.js';
import {cardPath} from './catalog.js';

let ready;
let kit;

const assets = async (env, origin) => {
    if (kit) return kit;
    const [data, ...fonts] = await Promise.all(['art.json', 'InterDisplay-Bold.ttf', 'Inter-Medium.ttf'].map(name =>
        env.ASSETS.fetch(new URL(`/og/${name}`, origin).href)));
    if (!data.ok || fonts.some(font => !font.ok)) throw new Error('Missing share artwork');
    const buffers = await Promise.all(fonts.map(async font => new Uint8Array(await font.arrayBuffer())));
    const resources = await data.json();
    kit ??= {...resources, fonts: buffers};
    return kit;
};

export const cardResponse = async ({request, env, waitUntil}, lookup) => {
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, {status: 405});
    const url = new URL(request.url);
    const path = url.searchParams.get('path') || '';
    if (path.length > 512 || cardPath(path) !== url.pathname + url.search || /[?#\\]/.test(path)) {
        return new Response('Unknown card', {status: 404});
    }
    const cache = globalThis.caches.default;
    const key = new Request(url.href);
    const hit = await cache.match(key);
    if (hit) return hit;
    const section = path.split('/')[1] || 'home';
    const fallback = new URL('/og/home.png', url);
    try {
        const meta = await lookup(path);
        if (!meta || meta.title === 'Page not found - MistWarp') return new Response(null, {status: 404});
        ready ??= initWasm(wasm);
        const [resources, details] = await Promise.all([assets(env, url.origin), content(path, meta), ready]);
        const response = new Response(draw(resources, section, {...meta, ...details}), {
            headers: {
                'Content-Type': 'image/png',
                'Cache-Control': 'public, max-age=300',
                'X-Content-Type-Options': 'nosniff'
            }
        });
        waitUntil(cache.put(key, response.clone()));
        return response;
    } catch {
        return Response.redirect(fallback.href, 302);
    }
};
