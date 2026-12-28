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

const portrait = async username => {
    if (!/^[a-z0-9_-]{1,40}$/i.test(username || '')) return null;
    try {
        let response = await fetch(`https://avatars.rotur.dev/${username.toLowerCase()}?app=mistwarp`, {
            signal: AbortSignal.timeout(1500), redirect: 'manual'
        });
        const target = response.headers.get('location') || '';
        const avatarUrl = /^https:\/\/cdn\.rotur\.dev\/avatars\/[a-f0-9-]+\/[a-f0-9]+-256\.jpg$/i;
        if (response.status === 302 && avatarUrl.test(target)) {
            response = await fetch(target, {signal: AbortSignal.timeout(1500), redirect: 'manual'});
        }
        const type = response.headers.get('content-type');
        const length = Number(response.headers.get('content-length'));
        if (!response.ok || !['image/jpeg', 'image/png'].includes(type) || !length || length > 262144) return null;
        const bytes = new Uint8Array(await response.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192) {
            binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        return `data:${type};base64,${btoa(binary)}`;
    } catch {
        return null;
    }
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
    const section = path.split('/')[1];
    const fallback = new URL('/og/home.png', url);
    try {
        const meta = await lookup(path);
        if (!meta || meta.title === 'Page not found - MistWarp') return new Response(null, {status: 404});
        ready ??= initWasm(wasm);
        const [resources, avatar] = await Promise.all([assets(env, url.origin), portrait(meta.avatar), ready]);
        const response = new Response(draw(resources, section, {...meta, portrait: avatar}), {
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
