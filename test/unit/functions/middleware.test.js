/**
 * @jest-environment node
 */

// functions/_middleware.js runs on Cloudflare Pages, where HTMLRewriter is a global. Node has
// no HTMLRewriter, so FakeHTMLRewriter records what the middleware registers and replays it
// against fake elements, the way the real one would for the community index.html.

import fs from 'node:fs';
import {join, resolve} from 'node:path';

import {onRequest as readChatMetadata} from '../../../functions/chat-meta.js';
import {onRequest} from '../../../functions/_middleware.js';

const API = 'https://api.mistwarp.org/v1';
const SCRATCH_THEME = 'https://theme.mistwarp.org/api';
const card = path => `https://mistwarp.org/card.png?path=${encodeURIComponent(path)}`;

// The meta tags that src/playground/simple.ejs (the community index.html) ships with.
const PAGE_SELECTORS = [
    'title',
    'meta[name="description"]',
    'meta[property="og:title"]',
    'meta[property="og:description"]',
    'meta[property="og:url"]',
    'meta[property="og:image"]',
    'meta[name="twitter:card"]',
    'head'
];

class FakeElement {
    constructor (selector) {
        this.selector = selector;
        this.attributes = {};
        this.appended = [];
    }
    setAttribute (name, value) {
        this.attributes[name] = value;
        return this;
    }
    getAttribute (name) {
        return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
    }
    append (content, options) {
        this.appended.push({content, options});
        return this;
    }
}

class FakeTextChunk {
    constructor (text) {
        this.text = text;
        this.replacement = null;
    }
    replace (content) {
        this.replacement = content;
        return this;
    }
}

class FakeHTMLRewriter {
    constructor () {
        this.registrations = [];
    }
    on (selector, handlers) {
        this.registrations.push({selector, handlers});
        return this;
    }
    transform (response) {
        const transformed = new Response(response.body, response);
        transformed.rewriter = this;
        return transformed;
    }
    // Runs the registered handlers over one fake element per selector. The title's text is
    // delivered in several chunks, as HTMLRewriter may split it.
    render (titleChunks = ['Mist', 'Warp']) {
        const elements = {};
        const titleText = titleChunks.map(text => new FakeTextChunk(text));
        for (const selector of PAGE_SELECTORS) elements[selector] = new FakeElement(selector);
        for (const {selector, handlers} of this.registrations) {
            if (!elements[selector]) throw new Error(`Unexpected selector ${selector}`);
            if (handlers.element) handlers.element(elements[selector]);
            if (handlers.text && selector === 'title') titleText.forEach(chunk => handlers.text(chunk));
        }
        const content = selector => elements[selector].getAttribute('content');
        return {
            elements,
            title: titleText.map(chunk => (chunk.replacement === null ? chunk.text : chunk.replacement)).join(''),
            description: content('meta[name="description"]'),
            ogTitle: content('meta[property="og:title"]'),
            ogDescription: content('meta[property="og:description"]'),
            ogUrl: content('meta[property="og:url"]'),
            ogImage: content('meta[property="og:image"]'),
            twitterCard: content('meta[name="twitter:card"]'),
            head: elements.head.appended
        };
    }
}

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: {'content-type': 'application/json'}
});

// Routes stubbed fetches by full URL. Anything unlisted is a 404.
const stubApi = routes => {
    global.fetch = jest.fn(url => {
        if (!Object.prototype.hasOwnProperty.call(routes, url)) return Promise.resolve(jsonResponse({}, 404));
        const route = routes[url];
        if (route instanceof Error) return Promise.reject(route);
        if (typeof route === 'function') return Promise.resolve(route());
        return Promise.resolve(jsonResponse(route));
    });
    return global.fetch;
};

const HTML = '<!DOCTYPE html><html><head><title>MistWarp</title></head><body></body></html>';

const htmlResponse = (body = HTML, headers = {}) => new Response(body, {
    headers: {'content-type': 'text/html; charset=utf-8', ...headers}
});

const run = async (path, {
    response = htmlResponse(), method = 'GET', origin = 'https://mistwarp.org', headers = {}
} = {}) => {
    const next = jest.fn(() => Promise.resolve(response));
    const assets = jest.fn(() => Promise.resolve(response));
    const result = await onRequest({
        request: new Request(`${origin}${path}`, {method, headers}),
        next,
        env: {ASSETS: {fetch: assets}}
    });
    return {result, next, assets};
};

const renderPath = async (path, options) => {
    const {result} = await run(path, options);
    expect(result.rewriter).toBeInstanceOf(FakeHTMLRewriter);
    return result.rewriter.render();
};

const fetchedUrls = () => global.fetch.mock.calls.map(call => call[0]);

const sharedProject = (overrides = {}) => ({
    project: {
        title: 'Cool Game',
        owner: 'alice',
        shared: true,
        instructions: 'Use   the\n arrow keys.',
        thumbUrl: 'https://thumbs.example/1.png',
        ...overrides
    }
});

const realFetch = global.fetch;

beforeAll(() => {
    global.HTMLRewriter = FakeHTMLRewriter;
});

afterAll(() => {
    delete global.HTMLRewriter;
    global.fetch = realFetch;
});

beforeEach(() => {
    stubApi({});
});

describe('requests the middleware passes through', () => {
    test('non-HTML responses are returned untouched', async () => {
        const response = new Response('{}', {headers: {'content-type': 'application/json'}});
        const {result, next} = await run('/project/1', {response});
        expect(next).toHaveBeenCalledTimes(1);
        expect(result).toBe(response);
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('responses without a content type are returned untouched', async () => {
        const response = new Response('raw');
        response.headers.delete('content-type');
        const {result} = await run('/', {response});
        expect(result).toBe(response);
    });

    test.each([
        '/account-frame',
        '/privacy',
        '/embedtest'
    ])('standalone page %s keeps its own tags', async path => {
        const response = htmlResponse();
        const {result} = await run(path, {response});
        expect(result).toBe(response);
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test.each([
        '/editor',
        '/player',
        '/fullscreen',
        '/addons',
        '/credits'
    ])('a preview deploy serves %s itself with its own tags', async path => {
        const response = htmlResponse();
        const {result} = await run(path, {response, origin: 'https://abc123.scratch-gui.pages.dev'});
        expect(result).toBe(response);
    });

    test.each(['/docs', '/docs/', '/docs/blocks/looks', '/package', '/package/', '/unpackage', '/unpackage/'])('static page %s is not rewritten', async path => {
        const response = htmlResponse();
        const {result} = await run(path, {response});
        expect(result).toBe(response);
    });

    test('paths that only start with "docs" are still rewritten', async () => {
        const meta = await renderPath('/docsearch');
        expect(meta.title).toBe('Page not found - MistWarp');
    });
});

describe('static file paths', () => {
    test('a folder that skips the middleware has its own page for missing files', () => {
        const root = resolve(__dirname, '../../../static');
        const {exclude} = JSON.parse(fs.readFileSync(join(root, '_routes.json'), 'utf8'));
        const folders = exclude.filter(pattern => pattern.endsWith('/*'));
        expect(folders).toEqual(['/assets/*']);
        folders.forEach(folder => {
            expect(fs.existsSync(join(root, folder.slice(1, -1), '404.html'))).toBe(true);
        });
    });

    test.each([
        '/assets/missing.js',
        '/js/missing.js',
        '/static/assets/missing.png'
    ])('an SPA fallback for %s becomes a plain 404', async path => {
        const {result} = await run(path);
        expect(result.status).toBe(404);
        expect(result.headers.get('cache-control')).toBe('no-store');
        expect(result.headers.get('content-type')).toBe('text/plain; charset=utf-8');
        expect(result.headers.get('x-content-type-options')).toBe('nosniff');
        await expect(result.text()).resolves.toBe('Not found');
    });

    test('real static files are served as they are', async () => {
        const response = new Response('console.log(1)', {headers: {'content-type': 'text/javascript'}});
        const {result} = await run('/assets/index.js', {response});
        expect(result).toBe(response);
    });

    test('paths that merely contain "assets" are not treated as static files', async () => {
        const {result} = await run('/users/assets');
        expect(result.status).toBe(200);
        expect(result.rewriter).toBeInstanceOf(FakeHTMLRewriter);
    });
});

describe('sitemap.xml', () => {
    test('proxies the API sitemap with XML and cache headers', async () => {
        const fetch = stubApi({
            [`${API}/sitemap.xml`]: () => new Response('<urlset></urlset>', {status: 200})
        });
        const {result, next} = await run('/sitemap.xml');
        expect(next).not.toHaveBeenCalled();
        expect(fetch).toHaveBeenCalledWith(`${API}/sitemap.xml`, expect.objectContaining({
            signal: expect.any(AbortSignal)
        }));
        expect(result.status).toBe(200);
        expect(result.headers.get('content-type')).toBe('application/xml; charset=utf-8');
        expect(result.headers.get('cache-control')).toBe('public, max-age=3600');
        await expect(result.text()).resolves.toBe('<urlset></urlset>');
    });

    test('answers 503 when the API returns an error', async () => {
        stubApi({[`${API}/sitemap.xml`]: () => new Response('boom', {status: 500})});
        const {result} = await run('/sitemap.xml');
        expect(result.status).toBe(503);
        await expect(result.text()).resolves.toBe('Sitemap unavailable');
    });

    test('answers 503 when the API cannot be reached', async () => {
        stubApi({[`${API}/sitemap.xml`]: new TypeError('fetch failed')});
        const {result} = await run('/sitemap.xml');
        expect(result.status).toBe(503);
    });
});

describe('rewritten pages', () => {
    test('static routes get their title, description and dedicated artwork', async () => {
        const meta = await renderPath('/explore');
        expect(meta.title).toBe('Explore - MistWarp');
        expect(meta.ogTitle).toBe('Explore - MistWarp');
        expect(meta.description).toBe('Explore community projects shared on MistWarp.');
        expect(meta.ogDescription).toBe(meta.description);
        expect(meta.ogImage).toBe(card('/explore'));
        expect(meta.ogUrl).toBe('https://mistwarp.org/explore');
        expect(meta.twitterCard).toBe('summary_large_image');
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('the home page', async () => {
        const meta = await renderPath('/');
        expect(meta.title).toBe('MistWarp');
        expect(meta.ogUrl).toBe('https://mistwarp.org/');
    });

    test('a trailing slash redirects once to the path without it', async () => {
        const {result, next} = await run('/explore//?sort=new');
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe('https://mistwarp.org/explore?sort=new');
        expect(next).not.toHaveBeenCalled();
    });

    test.each([
        ['/index.html', 'https://mistwarp.org/'],
        ['/index', 'https://mistwarp.org/'],
        ['/privacy.html', 'https://mistwarp.org/privacy'],
        ['/embed.html?autoplay', 'https://mistwarp.org/embed?autoplay'],
        ['/embed/', 'https://mistwarp.org/embed']
    ])('%s redirects once to %s', async (path, location) => {
        const {result} = await run(path);
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe(location);
    });

    test('docs paths keep their own trailing slashes', async () => {
        const {next} = await run('/docs/blocks/');
        expect(next).toHaveBeenCalled();
    });

    test.each([
        '/search',
        '/random',
        '/roadmap/changes',
        '/roadmap/entry/abc',
        '/roadmap/planned'
    ])('the app route %s does not get not-found tags', async path => {
        const {result} = await run(path);
        expect(result.status).toBe(200);
        expect(result.rewriter.render().title).not.toBe('Page not found - MistWarp');
    });

    test('the canonical URL drops the query string and hash', async () => {
        const meta = await renderPath('/themes?sort=new#top');
        expect(meta.ogUrl).toBe('https://mistwarp.org/themes');
        expect(meta.head[0].content).toContain('<link rel="canonical" href="https://mistwarp.org/themes">');
    });

    test('the shop is a known page', async () => {
        const {result} = await run('/shop?item=moon');
        expect(result.status).toBe(200);
        expect(result.rewriter.render().title).toBe('Shop - MistWarp');
    });

    test('the title replaces every text chunk', async () => {
        const {result} = await run('/news');
        const meta = result.rewriter.render(['Mi', 'st', 'Warp']);
        expect(meta.title).toBe('News - MistWarp');
    });

    test('head gets twitter tags and a canonical link as HTML', async () => {
        const meta = await renderPath('/stats');
        expect(meta.head).toHaveLength(1);
        expect(meta.head[0].options).toEqual({html: true});
        expect(meta.head[0].content).toBe(
            '<meta name="twitter:title" content="MistWarp stats - MistWarp">' +
            '<meta name="twitter:description" content="Public statistics about the MistWarp community.">' +
            '<meta name="twitter:image" content="https://mistwarp.org/card.png?path=%2Fstats">' +
            '<meta name="twitter:image:alt" content="MistWarp stats - MistWarp">' +
            '<meta property="og:image:alt" content="MistWarp stats - MistWarp">' +
            '<meta property="og:image:width" content="1200">' +
            '<meta property="og:image:height" content="630">' +
            '<link rel="canonical" href="https://mistwarp.org/stats">'
        );
    });

    test.each([
        '/mystuff',
        '/settings',
        '/wallet',
        '/purchases',
        '/notifications',
        '/admin',
        '/news',
        '/news/manage',
        '/spaces/abc/manage',
        '/mystuff/project/42'
    ])('%s is marked noindex', async path => {
        const meta = await renderPath(path);
        expect(meta.head[0].content).toContain('<meta name="robots" content="noindex">');
    });

    test('public pages are not marked noindex', async () => {
        const meta = await renderPath('/explore');
        expect(meta.head[0].content).not.toContain('robots');
    });

    test('the rewritten response keeps the status and headers of the page', async () => {
        const response = htmlResponse(HTML, {'cache-control': 'public, max-age=60', 'x-frame-options': 'DENY'});
        const {result} = await run('/explore', {response});
        expect(result.status).toBe(200);
        expect(result.headers.get('cache-control')).toBe('public, max-age=60');
        expect(result.headers.get('x-frame-options')).toBe('DENY');
        await expect(result.text()).resolves.toBe(HTML);
    });

    test.each([
        '/nope',
        '/p/slug/unknown',
        '/project/1/unknown',
        '/project/1/pulls/2/extra',
        '/project/1/code/unknown',
        '/project/1/code/blob',
        '/project/1/code/issues/abc',
        '/project/1/code/issues/2/extra',
        '/users/alice/unknown',
        '/spaces/abc/unknown',
        '/mystuff/project'
    ])('unknown path %s gets not-found tags', async path => {
        const {result} = await run(path);
        expect(result.status).toBe(404);
        const meta = result.rewriter.render();
        expect(meta.title).toBe('Page not found - MistWarp');
        expect(meta.description).toBe('This page does not exist on MistWarp.');
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test.each([
        '/p/%E0%A4%A',
        '/project/%E0%A4%A',
        '/project/1/pulls/%E0%A4%A',
        '/users/%E0%A4%A',
        '/news/%E0%A4%A',
        '/themes/%E0%A4%A',
        '/spaces/%E0%A4%A'
    ])('malformed percent-encoding in %s gets not-found tags without an API call', async path => {
        const meta = await renderPath(path);
        expect(meta.title).toBe('Page not found - MistWarp');
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('values with HTML characters are escaped in the appended head tags', async () => {
        stubApi({
            [`${API}/projects/1`]: sharedProject({
                title: '<script>"x"&</script>',
                instructions: 'a < b > c'
            })
        });
        const meta = await renderPath('/project/1');
        const head = meta.head[0].content;
        expect(head).toContain(
            'content="&lt;script&gt;&quot;x&quot;&amp;&lt;/script&gt; by @alice"'
        );
        expect(head).toContain('content="a &lt; b &gt; c. Play free in your browser on MistWarp."');
        expect(head).not.toContain('<script>');
        // setAttribute and text replacement escape on their own, so those get the raw value.
        expect(meta.ogTitle).toBe('<script>"x"&</script> by @alice');
        expect(meta.title).toBe('<script>"x"&</script> by @alice - MistWarp');
    });
});

describe('project pages', () => {
    test('a shared project fetches the API with a JSON accept header and a timeout', async () => {
        stubApi({[`${API}/projects/123`]: sharedProject()});
        const meta = await renderPath('/project/123');
        expect(global.fetch).toHaveBeenCalledWith(`${API}/projects/123`, {
            signal: expect.any(AbortSignal),
            headers: {accept: 'application/json'}
        });
        expect(meta.title).toBe('Cool Game by @alice - MistWarp');
        expect(meta.ogTitle).toBe('Cool Game by @alice');
        expect(meta.description).toBe('Use the arrow keys. Play free in your browser on MistWarp.');
        expect(meta.ogImage).toBe(`${API}/projects/123/card.png?v=0`);
        expect(meta.twitterCard).toBe('summary_large_image');
    });

    test.each([
        [{branding: {tagline: 'A tiny cat clicker'}, description: 'About it'}, 'A tiny cat clicker.'],
        [{instructions: 'Click', description: 'About it!'}, 'About it!'],
        [{instructions: 'Use the arrow keys', description: '  '}, 'Use the arrow keys.']
    ])('the pitch comes from the tagline, then the description, then the instructions', async (fields, pitch) => {
        stubApi({[`${API}/projects/1`]: sharedProject(fields)});
        expect((await renderPath('/project/1')).description).toBe(`${pitch} Play free in your browser on MistWarp.`);
    });

    test('a project with no text gets a generated description', async () => {
        stubApi({[`${API}/projects/1`]: sharedProject({instructions: '  ', description: null})});
        expect((await renderPath('/project/1')).description).toBe('Play Cool Game free in your browser on MistWarp.');
    });

    test('a priced project is not called free', async () => {
        stubApi({[`${API}/projects/1`]: sharedProject({price: 2})});
        expect((await renderPath('/project/1')).description).toBe('Use the arrow keys. Play in your browser on MistWarp.');
    });

    test('a project without a title or owner still reads well', async () => {
        stubApi({[`${API}/projects/1`]: sharedProject({title: '', owner: '', instructions: ''})});
        const meta = await renderPath('/project/1');
        expect(meta.title).toBe('Untitled project by @unknown - MistWarp');
        expect(meta.description).toBe('Play Untitled project free in your browser on MistWarp.');
    });

    test('long pitches are cut to 200 characters', async () => {
        stubApi({[`${API}/projects/1`]: sharedProject({instructions: 'x'.repeat(500)})});
        expect((await renderPath('/project/1')).description)
            .toBe(`${'x'.repeat(200)}. Play free in your browser on MistWarp.`);
    });

    test('a project without a thumbnail still gets the large share card', async () => {
        stubApi({[`${API}/projects/1`]: sharedProject({thumbUrl: null})});
        const meta = await renderPath('/project/1');
        expect(meta.ogImage).toBe(`${API}/projects/1/card.png?v=0`);
        expect(meta.twitterCard).toBe('summary_large_image');
    });

    test.each([
        ['unshared', sharedProject({shared: false})],
        ['missing', {}],
        ['null', null]
    ])('an %s project gets generic tags that leak nothing', async (label, body) => {
        stubApi({[`${API}/projects/1`]: body});
        const meta = await renderPath('/project/1');
        expect(meta.title).toBe('Project - MistWarp');
        expect(meta.description).toBe('View this project on MistWarp.');
        expect(meta.ogImage).toBe(card('/project/1'));
    });

    test('the page is still served when the API is down', async () => {
        stubApi({[`${API}/projects/1`]: new TypeError('fetch failed')});
        const meta = await renderPath('/project/1');
        expect(meta.title).toBe('Project - MistWarp');
    });

    test('the page is still served when the API returns an error or bad JSON', async () => {
        stubApi({[`${API}/projects/1`]: () => new Response('oops', {status: 500})});
        expect((await renderPath('/project/1')).title).toBe('Project - MistWarp');

        stubApi({[`${API}/projects/1`]: () => new Response('not json', {status: 200})});
        expect((await renderPath('/project/1')).title).toBe('Project - MistWarp');
    });

    test('ids are decoded from the path and re-encoded for the API', async () => {
        stubApi({[`${API}/projects/a%2Fb%20c`]: sharedProject()});
        const meta = await renderPath('/project/a%2Fb%20c');
        expect(fetchedUrls()).toEqual([`${API}/projects/a%2Fb%20c`]);
        expect(meta.title).toBe('Cool Game by @alice - MistWarp');
        expect(meta.ogImage).toBe(`${API}/projects/a%2Fb%20c/card.png?v=0`);
    });

    test.each([
        ['/remixes', 'Remix tree'],
        ['/pulls', 'Pull requests'],
        ['/commits/abc123', 'Commit'],
        ['/code', 'Developer view'],
        ['/code/commits', 'Developer view'],
        ['/code/tree/Cat/assets', 'Developer view'],
        ['/code/blob/Cat/main.fractch', 'Developer view'],
        ['/code/issues', 'Developer view'],
        ['/code/issues/12', 'Developer view'],
        ['/code/comments', 'Developer view']
    ])('sub-page %s', async (rest, suffix) => {
        stubApi({[`${API}/projects/1`]: sharedProject()});
        const meta = await renderPath(`/project/1${rest}`);
        expect(meta.title).toBe(`Cool Game · ${suffix} - MistWarp`);
        expect(meta.description).toBe('Use the arrow keys.');
        expect(meta.twitterCard).toBe('summary_large_image');
    });

    test('sub-page of a hidden project', async () => {
        const meta = await renderPath('/project/1/remixes');
        expect(meta.title).toBe('Remix tree - MistWarp');
        expect(meta.description).toBe('View this project on MistWarp.');
    });

    test('pull request page fetches the project and the pull', async () => {
        stubApi({
            [`${API}/projects/1`]: sharedProject(),
            [`${API}/projects/1/pulls/7`]: {pull: {title: 'Fix jump', body: 'Makes\n\njumping work'}}
        });
        const meta = await renderPath('/project/1/pulls/7');
        expect(fetchedUrls().sort()).toEqual([`${API}/projects/1`, `${API}/projects/1/pulls/7`]);
        expect(meta.title).toBe('Fix jump · Cool Game - MistWarp');
        expect(meta.description).toBe('Makes jumping work');
        expect(meta.ogImage).toBe(`${API}/projects/1/card.png?v=0`);
        expect(meta.twitterCard).toBe('summary_large_image');
    });

    test('pull request without a title or body', async () => {
        stubApi({
            [`${API}/projects/1`]: sharedProject(),
            [`${API}/projects/1/pulls/7`]: {pull: {}}
        });
        const meta = await renderPath('/project/1/pulls/7');
        expect(meta.title).toBe('Pull request #7 · Cool Game - MistWarp');
        expect(meta.description).toBe('Use the arrow keys.');
    });

    test('pull request on a hidden project', async () => {
        stubApi({[`${API}/projects/1/pulls/7`]: {pull: {title: 'Fix jump'}}});
        const meta = await renderPath('/project/1/pulls/7');
        expect(meta.title).toBe('Fix jump · Project - MistWarp');
        expect(meta.description).toBe('Pull request #7 on Project.');
        expect(meta.ogImage).toBe(card('/project/1/pulls/7'));
        expect(meta.twitterCard).toBe('summary_large_image');
    });

    test('missing pull request falls back to the pull requests page', async () => {
        stubApi({[`${API}/projects/1`]: sharedProject()});
        const meta = await renderPath('/project/1/pulls/7');
        expect(meta.title).toBe('Cool Game · Pull requests - MistWarp');
    });
});

describe('vanity project pages', () => {
    test('/p/:slug resolves the slug, then the project', async () => {
        stubApi({
            [`${API}/vanity/cool-game`]: {id: '55'},
            [`${API}/projects/55`]: sharedProject({vanitySlug: 'cool-game'})
        });
        const meta = await renderPath('/p/cool-game');
        expect(fetchedUrls()).toEqual([`${API}/vanity/cool-game`, `${API}/projects/55`]);
        expect(meta.title).toBe('Cool Game by @alice - MistWarp');
        expect(meta.ogUrl).toBe('https://mistwarp.org/p/cool-game');
    });

    test('unknown slug gets generic project tags without a project fetch', async () => {
        const meta = await renderPath('/p/missing');
        expect(fetchedUrls()).toEqual([`${API}/vanity/missing`]);
        expect(meta.title).toBe('Project - MistWarp');
    });

    test.each([
        ['/remixes', 'Remix tree'],
        ['/pulls', 'Pull requests'],
        ['/commits/abc', 'Commit'],
        ['/code', 'Developer view'],
        ['/code/blob/Stage/main.fractch', 'Developer view'],
        ['/code/issues/3', 'Developer view']
    ])('sub-page %s', async (rest, suffix) => {
        stubApi({
            [`${API}/vanity/cool-game`]: {id: '55'},
            [`${API}/projects/55`]: sharedProject()
        });
        const meta = await renderPath(`/p/cool-game${rest}`);
        expect(meta.title).toBe(`Cool Game · ${suffix} - MistWarp`);
    });

    test('sub-page of a hidden project', async () => {
        stubApi({[`${API}/vanity/cool-game`]: {id: '55'}});
        const meta = await renderPath('/p/cool-game/remixes');
        expect(meta.title).toBe('Remix tree - MistWarp');
    });

    test('pull request page', async () => {
        stubApi({
            [`${API}/vanity/cool-game`]: {id: '55'},
            [`${API}/projects/55`]: sharedProject(),
            [`${API}/projects/55/pulls/3`]: {pull: {title: 'Add levels'}}
        });
        const meta = await renderPath('/p/cool-game/pulls/3');
        expect(meta.title).toBe('Add levels · Cool Game - MistWarp');
    });

    test('pull request page for an unknown slug', async () => {
        const meta = await renderPath('/p/missing/pulls/3');
        expect(meta.title).toBe('Pull request - MistWarp');
        expect(meta.description).toBe('View this MistWarp pull request.');
    });
});

describe('canonical URLs for projects', () => {
    const vanityProject = sharedProject({id: '55', vanitySlug: 'cool-game'});

    test.each([
        ['/project/55', 'https://mistwarp.org/p/cool-game'],
        ['/project/55/remixes', 'https://mistwarp.org/p/cool-game/remixes'],
        ['/project/55/pulls', 'https://mistwarp.org/p/cool-game/pulls'],
        ['/project/55/commits/abc', 'https://mistwarp.org/p/cool-game/commits/abc'],
        ['/p/Cool-Game', 'https://mistwarp.org/p/cool-game'],
        ['/p/Cool-Game/remixes', 'https://mistwarp.org/p/cool-game/remixes']
    ])('%s points to %s', async (path, canonical) => {
        stubApi({
            [`${API}/vanity/Cool-Game`]: {id: '55'},
            [`${API}/projects/55`]: vanityProject
        });
        const meta = await renderPath(path);
        expect(meta.ogUrl).toBe(canonical);
        expect(meta.head[0].content).toContain(`<link rel="canonical" href="${canonical}">`);
    });

    test('a pull request page points to its vanity URL', async () => {
        stubApi({
            [`${API}/projects/55`]: vanityProject,
            [`${API}/projects/55/pulls/3`]: {pull: {title: 'Add levels'}}
        });
        expect((await renderPath('/project/55/pulls/3')).ogUrl).toBe('https://mistwarp.org/p/cool-game/pulls/3');
    });

    test('a slug the project no longer holds points to the project id', async () => {
        stubApi({
            [`${API}/vanity/old-name`]: {id: '55'},
            [`${API}/projects/55`]: sharedProject({id: '55', vanitySlug: ''})
        });
        expect((await renderPath('/p/old-name')).ogUrl).toBe('https://mistwarp.org/project/55');
    });

    test('a project without a vanity URL keeps /project/:id', async () => {
        stubApi({[`${API}/projects/55`]: sharedProject({id: '55'})});
        expect((await renderPath('/project/55')).ogUrl).toBe('https://mistwarp.org/project/55');
    });

    test('a hidden project keeps the requested path', async () => {
        expect((await renderPath('/project/55/remixes')).ogUrl).toBe('https://mistwarp.org/project/55/remixes');
    });
});

describe('share tags on game pages', () => {
    const headOf = meta => meta.head[0].content;

    test('the share card has its size and alt text', async () => {
        stubApi({[`${API}/projects/55`]: sharedProject({id: '55', edited: 1789856223544})});
        const meta = await renderPath('/project/55');
        expect(meta.ogImage).toBe(`${API}/projects/55/card.png?v=1789856223544`);
        expect(headOf(meta)).toContain(
            `<meta name="twitter:image" content="${API}/projects/55/card.png?v=1789856223544">` +
            '<meta name="twitter:image:alt" content="Cool Game">' +
            '<meta property="og:image:alt" content="Cool Game">' +
            '<meta property="og:image:width" content="1200">' +
            '<meta property="og:image:height" content="630">'
        );
    });

    test.each([
        [{accentColor: '#22AA88'}, '#22aa88'],
        [{accentColor: 'red'}, '#855cd6'],
        [undefined, '#855cd6']
    ])('the Discord colour comes from the project accent %j', async (branding, color) => {
        stubApi({[`${API}/projects/55`]: sharedProject({branding})});
        expect(headOf(await renderPath('/project/55'))).toContain(`<meta name="theme-color" content="${color}">`);
    });

    test('a public project advertises its oEmbed endpoint for the canonical URL', async () => {
        stubApi({[`${API}/projects/55`]: sharedProject({id: '55', vanitySlug: 'cool-game', visibility: 'public'})});
        expect(headOf(await renderPath('/project/55'))).toContain(
            '<link rel="alternate" type="application/json+oembed" ' +
            'href="https://mistwarp.org/oembed?url=https%3A%2F%2Fmistwarp.org%2Fp%2Fcool-game&amp;format=json" ' +
            'title="Cool Game by @alice">'
        );
    });

    test('an unlisted project gets no oEmbed link', async () => {
        stubApi({[`${API}/projects/55`]: sharedProject({visibility: 'unlisted'})});
        expect(headOf(await renderPath('/project/55'))).not.toContain('oembed');
    });

    test('sub-pages keep the project card without player tags', async () => {
        stubApi({[`${API}/projects/55`]: sharedProject({visibility: 'public'})});
        const meta = await renderPath('/project/55/remixes');
        expect(meta.ogImage).toBe(`${API}/projects/55/card.png?v=0`);
        expect(headOf(meta)).not.toContain('theme-color');
        expect(headOf(meta)).not.toContain('oembed');
    });

    test('other pages omit project-only tags', async () => {
        expect(headOf(await renderPath('/explore'))).not.toMatch(/theme-color|oembed/);
    });
});

describe('crawlers and people', () => {
    const userAgents = {
        Discordbot: 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
        Twitterbot: 'Twitterbot/1.0',
        facebookexternalhit: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
        Firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0'
    };

    test.each(Object.keys(userAgents))('%s gets the same game page tags as everyone else', async name => {
        stubApi({[`${API}/projects/55`]: sharedProject({id: '55', vanitySlug: 'cool-game', visibility: 'public'})});
        const plain = await renderPath('/project/55');
        const {result} = await run('/project/55', {headers: {'user-agent': userAgents[name]}});
        expect(result.rewriter.render()).toEqual(plain);
    });

    test.each(Object.keys(userAgents))('%s is redirected from the editor host like everyone else', async name => {
        const {result} = await run('/project/55', {
            origin: 'https://editor.mistwarp.org',
            headers: {'user-agent': userAgents[name]}
        });
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe('https://mistwarp.org/project/55');
    });
});

describe('the oEmbed endpoint', () => {
    test('reaches its function on mistwarp.org untouched', async () => {
        const response = new Response('{}', {headers: {'content-type': 'application/json'}});
        const {result, next} = await run('/oembed?url=https%3A%2F%2Fmistwarp.org%2Fproject%2F1', {response});
        expect(next).toHaveBeenCalled();
        expect(result).toBe(response);
        expect(global.fetch).not.toHaveBeenCalled();
    });
});

describe('user pages', () => {
    const alice = {exists: true, username: 'Alice', bio: 'Makes  games', projects: [1, 2, 3]};

    test.each(['/users/ada~k7p2q', '/users/ada%7Ek7p2q/library'])('keeps classroom handles local for %s', async path => {
        stubApi({});
        const meta = await renderPath(path);
        expect(meta.title).toBe('Profile - MistWarp');
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('profile with a bio and avatar', async () => {
        stubApi({
            [`${API}/users/alice`]: {...alice, bio: 'Old profile'},
            'https://api.rotur.dev/profile/alice?app=mistwarp&include_posts=0': {bio: 'Makes  games'}
        });
        const meta = await renderPath('/users/alice');
        expect(meta.title).toBe('Alice - MistWarp');
        expect(meta.description).toBe('Makes games');
        expect(meta.ogImage).toBe(card('/users/alice'));
        expect(meta.twitterCard).toBe('summary_large_image');
    });

    test('an empty MistWarp bio or missing public profile never shows a previous bio', async () => {
        stubApi({
            [`${API}/users/alice`]: alice,
            'https://api.rotur.dev/profile/alice?app=mistwarp&include_posts=0': {bio: ''}
        });
        expect((await renderPath('/users/alice')).description).toBe('Alice has shared 3 projects on MistWarp.');
        stubApi({[`${API}/users/alice`]: alice});
        expect((await renderPath('/users/alice')).description).toBe('Alice has shared 3 projects on MistWarp.');
    });

    test('profile without a bio counts projects', async () => {
        stubApi({[`${API}/users/alice`]: {...alice, bio: ''}});
        expect((await renderPath('/users/alice')).description).toBe('Alice has shared 3 projects on MistWarp.');

        stubApi({[`${API}/users/alice`]: {exists: true}});
        const meta = await renderPath('/users/alice');
        expect(meta.title).toBe('alice - MistWarp');
        expect(meta.description).toBe('alice has shared 0 projects on MistWarp.');
    });

    test.each([
        ['/library', 'Library'],
        ['/followers', 'Followers'],
        ['/following', 'Following']
    ])('sub-page %s', async (rest, suffix) => {
        stubApi({[`${API}/users/alice`]: alice});
        const meta = await renderPath(`/users/alice${rest}`);
        expect(meta.title).toBe(`Alice · ${suffix} - MistWarp`);
    });

    test('profile totals include projects beyond the first page', async () => {
        stubApi({[`${API}/users/alice`]: {...alice, projectTotal: 63}});
        expect((await renderPath('/users/alice')).description).toBe('Alice has shared 63 projects on MistWarp.');
    });

    test('missing user', async () => {
        stubApi({[`${API}/users/ghost`]: {exists: false}});
        const meta = await renderPath('/users/ghost');
        expect(meta.title).toBe('Profile - MistWarp');
        expect(meta.ogImage).toBe(card('/users/ghost'));
    });

    test('card URL preserves encoded profile paths', async () => {
        stubApi({[`${API}/users/A%20B`]: {exists: true, username: 'A B'}});
        const meta = await renderPath('/users/A%20B');
        expect(meta.ogImage).toBe(card('/users/A%20B'));
    });
});

describe('space, org, news and theme pages', () => {
    test('public space uses its thumbnail', async () => {
        stubApi({[`${API}/spaces/s1`]: {space: {
            title: 'Jam', owner: 'bob', kind: 'challenge', description: '', thumbnailUrl: 'https://t/s.png'
        }}});
        const meta = await renderPath('/spaces/s1');
        expect(meta.title).toBe('Jam - MistWarp');
        expect(meta.description).toBe('Jam is a MistWarp challenge by bob.');
        expect(meta.ogImage).toBe('https://t/s.png');
        expect(meta.twitterCard).toBe('summary_large_image');
    });

    test('space falls back to the first project thumbnail, and unknown kinds read as "space"', async () => {
        stubApi({[`${API}/spaces/s1`]: {space: {
            title: 'Jam',
            owner: 'bob',
            kind: 'weird',
            projects: [{thumbUrl: null}, {thumbUrl: 'https://t/p.png'}]
        }}});
        const meta = await renderPath('/spaces/s1');
        expect(meta.description).toBe('Jam is a MistWarp space by bob.');
        expect(meta.ogImage).toBe('https://t/p.png');
    });

    test('space without any image', async () => {
        stubApi({[`${API}/spaces/s1`]: {space: {title: 'Jam', owner: 'bob', kind: 'studio'}}});
        const meta = await renderPath('/spaces/s1');
        expect(meta.ogImage).toBe(card('/spaces/s1'));
        expect(meta.twitterCard).toBe('summary_large_image');
    });

    test('private space leaks nothing', async () => {
        stubApi({[`${API}/spaces/s1`]: {space: {title: 'Secret', visibility: 'private'}}});
        const meta = await renderPath('/spaces/s1');
        expect(meta.title).toBe('Space - MistWarp');
        expect(meta.description).toBe('View this MistWarp space.');
    });

    test('an org account that owns projects reads as the org', async () => {
        stubApi({
            [`${API}/users/studio`]: {exists: true, username: 'studio', projects: [{ownerType: 'org'}]},
            [`${API}/orgs/studio`]: {org: {username: 'Studio', displayName: 'The Studio'}, projects: [1]}
        });
        const meta = await renderPath('/users/studio');
        expect(meta.title).toBe('The Studio - MistWarp');
        expect(meta.description).toBe('The Studio has shared 1 project on MistWarp.');
        expect(meta.ogImage).toBe(card('/users/studio'));
        expect(meta.twitterCard).toBe('summary_large_image');
    });

    test('an org with a README, and a person with projects', async () => {
        stubApi({
            [`${API}/users/studio`]: {exists: false},
            [`${API}/orgs/studio`]: {org: {username: 'studio', bio: 'We  build'}}
        });
        const meta = await renderPath('/users/studio');
        expect(meta.title).toBe('studio - MistWarp');
        expect(meta.description).toBe('We build');

        stubApi({[`${API}/users/sam`]: {exists: true, username: 'sam', projects: [{ownerType: ''}]}});
        expect((await renderPath('/users/sam')).title).toBe('sam - MistWarp');
        expect(fetchedUrls()).not.toContain(`${API}/orgs/sam`);
    });

    test('an org profile without a MistWarp account reads as the org', async () => {
        stubApi({
            [`${API}/users/studio`]: {exists: false},
            [`${API}/orgs/studio`]: {org: {username: 'studio', displayName: 'The Studio'}, projects: []}
        });
        expect((await renderPath('/users/studio')).title).toBe('The Studio - MistWarp');
    });

    test.each([
        ['/orgs/studio?tab=members', 'https://mistwarp.org/users/studio?tab=members'],
        ['/orgs/studio/', 'https://mistwarp.org/users/studio'],
        ['/groups', 'https://mistwarp.org/explore'],
        ['/groups/cats', 'https://mistwarp.org/explore']
    ])('the old %s page redirects to %s', async (path, location) => {
        const {result, next} = await run(path);
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe(location);
        expect(next).not.toHaveBeenCalled();
    });

    test.each([
        ['/orgs/studio', 'https://mistwarp.org/users/studio'],
        ['/groups/cats', 'https://mistwarp.org/explore']
    ])('the old %s page on the editor host goes to %s in one hop', async (path, location) => {
        const {result} = await run(path, {origin: 'https://editor.mistwarp.org'});
        expect(result.headers.get('location')).toBe(location);
    });

    test('news item', async () => {
        stubApi({[`${API}/news/n1`]: {item: {title: 'Release', body: 'New\nthings'}}});
        const meta = await renderPath('/news/n1');
        expect(meta.title).toBe('Release - MistWarp');
        expect(meta.description).toBe('New things');
    });

    test('missing news item', async () => {
        const meta = await renderPath('/news/n1');
        expect(meta.title).toBe('News - MistWarp');
    });

    test('/news/manage needs no API call', async () => {
        const meta = await renderPath('/news/manage');
        expect(meta.title).toBe('Manage news - MistWarp');
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('bounties only describe public projects', async () => {
        const listing = 'https://api.rotur.dev/v2/commerce/bounties?source=mistwarp&resource_type=project&status=';
        const bounty = {id: '1', resource_id: '2', title: 'Draw a cat'};
        for (const visibility of ['public', 'private']) {
            stubApi({[listing]: {bounties: [bounty]}, [`${API}/projects/2`]: sharedProject({visibility})});
            const meta = await renderPath('/bounties/1');
            expect(meta.title).toBe(visibility === 'public' ? 'Draw a cat - MistWarp' : 'Bounty - MistWarp');
        }
    });

    test('roadmap ideas describe the linked suggestion', async () => {
        stubApi({[`${API}/roadmap`]: {ideas: [{_id: 'a', title: 'Idea', author: 'Ada'}]}});
        const meta = await renderPath('/roadmap/entry/a');
        expect(meta.title).toBe('Idea - MistWarp');
        expect(meta.ogImage).toBe(card('/roadmap/entry/a'));
    });

    test('theme uses the Scratch Theme API', async () => {
        stubApi({[`${SCRATCH_THEME}/theme?uuid=t%201`]: {theme: {name: 'Dusk', authorName: 'carol'}}});
        const meta = await renderPath('/themes/t%201');
        expect(fetchedUrls()).toEqual([`${SCRATCH_THEME}/theme?uuid=t%201`]);
        expect(meta.title).toBe('Dusk by carol - MistWarp');
        expect(meta.ogImage).toBe('https://theme.mistwarp.org/pictures/t%201/editor.png');
        expect(meta.head[0].content).toContain('property="og:image:width" content="1200"');
        expect(meta.description).toBe('A community-made editor theme for MistWarp.');
    });

    test('an extension is described by its listing', async () => {
        stubApi({[`${API}/extensions/clock`]: {extension: {
            name: 'Clock', author: 'ada', description: 'Tells the time.', image: 'https://example.com/clock.png'
        }}});
        const meta = await renderPath('/extensions/clock');
        expect(meta.title).toBe('Clock by ada - MistWarp');
        expect(meta.description).toBe('Tells the time.');
        expect(meta.ogImage).toBe('https://example.com/clock.png');
        expect((await renderPath('/extensions')).title).toBe('Extensions - MistWarp');
    });

    test('theme author fallbacks and a missing theme', async () => {
        stubApi({[`${SCRATCH_THEME}/theme?uuid=t1`]: {theme: {owner: 'dave', description: 'Dark'}}});
        const meta = await renderPath('/themes/t1');
        expect(meta.title).toBe('Theme by dave - MistWarp');
        expect(meta.description).toBe('Dark');

        stubApi({});
        expect((await renderPath('/themes/t1')).title).toBe('Theme - MistWarp');
    });

    test('post fetches the real post from Rotur', async () => {
        const url = 'https://api.rotur.dev/v2/posts/abc_123';
        stubApi({[url]: {
            id: 'abc_123',
            user: 'alice',
            content: 'Play   my "new" <game>\n now',
            attachments: ['https://cdn.example/clip.mp4', 'https://cdn.example/shot.png']
        }});
        const meta = await renderPath('/posts/abc_123');
        expect(fetchedUrls()).toEqual([url]);
        expect(meta.title).toBe('Post by alice - MistWarp');
        expect(meta.description).toBe('Play my "new" <game> now');
        expect(meta.ogImage).toBe('https://cdn.example/shot.png');
        expect(meta.twitterCard).toBe('summary_large_image');
        const head = meta.head.map(item => item.content).join('');
        expect(head).toContain('content="Play my &quot;new&quot; &lt;game&gt; now"');
        expect(head).not.toContain('<game>');
    });

    test('post without text or images falls back to the author', async () => {
        stubApi({'https://api.rotur.dev/v2/posts/abcdef': {
            id: 'abcdef',
            user: 'Bob',
            content: '',
            made_with: {app: 'MistWarp', kind: 'project', image: 'javascript:alert(1)'}
        }});
        const meta = await renderPath('/posts/abcdef');
        expect(meta.description).toBe('A post by Bob on claw.');
        expect(meta.ogImage).toBe(card('/posts/abcdef'));
        expect(meta.twitterCard).toBe('summary_large_image');
    });

    test('post uses the project image it was made with', async () => {
        stubApi({'https://api.rotur.dev/v2/posts/abcdef': {
            id: 'abcdef',
            user: 'Bob',
            content: 'New game',
            made_with: {app: 'MistWarp', kind: 'project', image: 'https://thumbs.example/p.png'}
        }});
        expect((await renderPath('/posts/abcdef')).ogImage).toBe('https://thumbs.example/p.png');
    });

    test.each([
        ['missing', () => jsonResponse({error: 'Post not found'}, 404)],
        ['unreachable', new Error('offline')],
        ['odd', {user: 42}]
    ])('%s post gets the generic post tags', async (name, route) => {
        stubApi({'https://api.rotur.dev/v2/posts/abcdef': route});
        const meta = await renderPath('/posts/abcdef');
        expect(meta.title).toBe('Post - MistWarp');
        expect(meta.description).toBe('View this MistWarp community post.');
    });

    test('post ids that cannot be Rotur ids are not fetched', async () => {
        const meta = await renderPath('/posts/a%2Fb%3F');
        expect(meta.title).toBe('Post - MistWarp');
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test.each([
        ['/classroom/join/secret', 'Join a class - MistWarp'],
        ['/classroom/claim/secret', 'Move classroom projects - MistWarp'],
        ['/classroom/secret/students/me', 'Classroom - MistWarp'],
        ['/spaces/1/manage', 'Manage space - MistWarp'],
        ['/mystuff/project/1', 'Manage project - MistWarp']
    ])('%s gets fixed tags without an API call', async (path, title) => {
        const meta = await renderPath(path);
        expect(meta.title).toBe(title);
        expect(meta.ogImage).not.toContain('secret');
        expect(global.fetch).not.toHaveBeenCalled();
    });
});

describe('unexpected API data', () => {
    test.each([
        ['/users/alice', `${API}/users/alice`, {exists: true, username: 42}],
        ['/users/alice', `${API}/users/alice`, {exists: true, bio: {html: 'x'}}],
        ['/spaces/s1', `${API}/spaces/s1`, {space: {title: 'Jam', projects: 'none'}}],
        ['/project/1', `${API}/projects/1`, sharedProject({instructions: 5})]
    ])('%s still serves the page when the API returns odd values', async (path, url, body) => {
        stubApi({[url]: body});
        const response = htmlResponse();
        const {result} = await run(path, {response});
        expect(result.status).toBe(200);
        await expect(result.text()).resolves.toBe(HTML);
    });
});

describe('legacy embed links', () => {
    test('/<id>/embed redirects to the frameable embed page', async () => {
        const {result, next} = await run('/123/embed/?autoplay');
        expect(next).not.toHaveBeenCalled();
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe('https://mistwarp.org/embed?autoplay#123');
        const platform = await run('/pAbc123/embed');
        expect(platform.result.headers.get('location')).toBe('https://mistwarp.org/embed#mw-pAbc123');
    });

    test('community pages that end in /embed are not treated as embeds', async () => {
        for (const path of ['/users/embed', '/p/embed', '/settings/embed']) {
            const {next} = await run(path);
            expect(next).toHaveBeenCalledTimes(1);
        }
    });
});

describe('the embed page has no access to the account', () => {
    const embed = (origin, headers = {}) => run('/embed?mw=p1', {
        origin,
        headers,
        response: new Response('<html>', {headers: {'content-type': 'text/html', 'etag': 'a'}})
    });

    test.each(['https://mistwarp.org', 'https://www.mistwarp.org', 'https://x.scratch-gui.pages.dev'])('on %s', async origin => {
        const {result} = await embed(origin);
        const policy = result.headers.get('content-security-policy');
        expect(policy).toMatch(/^sandbox /);
        expect(policy).toContain('allow-modals');
        expect(policy).toContain('allow-scripts');
        expect(policy).not.toContain('allow-same-origin');
        expect(result.headers.get('etag')).toBe('a');
        expect(result.rewriter).toBeUndefined();
    });

    test.each([
        '//embed', '///embed', '/%65mbed', '/%2565mbed', '//%65mbed/', '/%65mbed.html', '/docs/..%2fembed',
        '/x/..%5Cembed', '/editor/%65mbed', '/embed%2F'
    ])('%s is sent to the locked address', async path => {
        const {result, next} = await run(`${path}?project_url=x`);
        expect(next).not.toHaveBeenCalled();
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe('https://mistwarp.org/embed?project_url=x');
    });

    test.each(['/%65ditor', '//player', '/%61ccount-frame'])('%s is not served in place', async path => {
        const {result, next} = await run(path);
        expect(next).not.toHaveBeenCalled();
        expect(result.status).toBe(301);
    });

    test('the editor host sends the player to the main site', async () => {
        const {result, next} = await embed('https://editor.mistwarp.org');
        expect(next).not.toHaveBeenCalled();
        expect(result.headers.get('location')).toBe('https://mistwarp.org/embed?mw=p1');
    });

    test('class accounts are marked and that page is not kept', async () => {
        const value = encodeURIComponent(JSON.stringify({v: '1', t: 1}));
        const {result, next} = await embed('https://mistwarp.org', {
            'Cookie': `a=b; __Host-mw-classroom-student=${value}`, 'If-None-Match': 'a'
        });
        expect(result.rewriter.registrations[0].selector).toBe('html');
        expect(result.headers.get('cache-control')).toBe('no-store');
        expect(result.headers.get('content-security-policy')).toMatch(/^sandbox /);
        expect(next.mock.calls[0][0].headers.get('if-none-match')).toBe(null);
    });

    test.each([JSON.stringify({v: null, t: 1}), 'broken', '%'])('other accounts are not marked: %s', async value => {
        const cookie = value === '%' ? value : encodeURIComponent(value);
        const {result} = await embed('https://mistwarp.org', {Cookie: `__Host-mw-classroom-student=${cookie}`});
        expect(result.rewriter).toBeUndefined();
    });
});

describe('player host', () => {
    const player = (path, options) => run(path, {...options, origin: 'https://play.mistwarp.org'});

    test('serves the player only to MistWarp, in its own process', async () => {
        const {result, next} = await player('/embed?project_url=x', {response: new Response('<p>', {
            headers: {'content-type': 'text/html', 'etag': 'a'}
        })});
        expect(next).toHaveBeenCalledTimes(1);
        expect(result.status).toBe(200);
        expect(result.headers.get('etag')).toBe('a');
        const policy = result.headers.get('content-security-policy');
        expect(policy).toContain("default-src 'none'");
        expect(policy).toMatch(/; frame-ancestors https:\/\/mistwarp\.org$/);
        expect(result.headers.get('origin-agent-cluster')).toBe('?1');
    });

    test.each(['/', '/project/p1', '/editor', '/account-frame', '/users/mist'])('%s goes to the main site', async path => {
        const {result, next} = await player(path);
        expect(next).not.toHaveBeenCalled();
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe(`https://mistwarp.org${path}`);
    });

    test('files are served and missing ones are not pages', async () => {
        const script = new Response('x', {headers: {'content-type': 'text/javascript'}});
        expect((await player('/js/a.js', {response: script})).result).toBe(script);
        expect((await player('/js/missing.js')).result.status).toBe(404);
    });
});

describe('editor host', () => {
    const editor = (path, options) => run(path, {...options, origin: 'https://editor.mistwarp.org'});

    test('the root serves the editor without a redirect', async () => {
        const response = htmlResponse();
        const {result, next, assets} = await editor('/?starter=clicker', {response});
        expect(result).toBe(response);
        expect(next).not.toHaveBeenCalled();
        expect(assets.mock.calls[0][0].url).toBe('https://editor.mistwarp.org/editor');
        expect(result.rewriter).toBeUndefined();
    });

    test.each([
        '/editor',
        '/editor/',
        '/editor.html',
        '/index.html',
        '/index'
    ])('%s redirects once to the root and keeps the query', async path => {
        const {result, next} = await editor(`${path}?clone=abc&chat=1`);
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe('https://editor.mistwarp.org/?clone=abc&chat=1');
        expect(next).not.toHaveBeenCalled();
    });

    test.each([
        '/player',
        '/fullscreen',
        '/addons',
        '/credits'
    ])('%s is served by the editor host', async path => {
        const response = htmlResponse();
        const {result, next} = await editor(path, {response});
        expect(next).toHaveBeenCalled();
        expect(result).toBe(response);
    });

    test.each([
        ['/player/', '/player'],
        ['/player.html', '/player'],
        ['/fullscreen.html?fps=60', '/fullscreen?fps=60'],
        ['/addons/', '/addons'],
        ['/credits.html', '/credits'],
        ['/123/', '/123'],
        ['/123/editor/', '/123/editor'],
        ['/123/fullscreen.html', '/123/fullscreen']
    ])('%s redirects once to %s', async (path, location) => {
        const {result} = await editor(path);
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe(`https://editor.mistwarp.org${location}`);
    });

    test.each([
        ['/123', '/player'],
        ['/123/editor', '/editor'],
        ['/123/fullscreen', '/fullscreen']
    ])('the Scratch project page %s is served from %s', async (path, asset) => {
        const response = htmlResponse();
        const {result, assets} = await editor(`${path}?turbo`, {response});
        expect(result).toBe(response);
        expect(assets.mock.calls[0][0].url).toBe(`https://editor.mistwarp.org${asset}`);
    });

    test.each([
        ['/explore', '/explore'],
        ['/users/alice', '/users/alice'],
        ['/project/p123', '/project/p123'],
        ['/p/cool-game/pulls/2', '/p/cool-game/pulls/2'],
        ['/settings', '/settings'],
        ['/roadmap/', '/roadmap'],
        ['/docs/blocks/', '/docs/blocks/'],
        ['/package/', '/package/'],
        ['/account-frame', '/account-frame'],
        ['/account-frame.html', '/account-frame'],
        ['/privacy.html', '/privacy'],
        ['/123/player', '/123/player'],
        ['/nope', '/nope']
    ])('%s goes once to %s on mistwarp.org', async (path, location) => {
        const {result, next} = await editor(`${path}?tab=1`);
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe(`https://mistwarp.org${location}?tab=1`);
        expect(next).not.toHaveBeenCalled();
    });

    test.each([
        '/assets/index-abc.js',
        '/js/vendor.js',
        '/static/assets/sound.wav',
        '/version.json',
        '/favicon.ico',
        '/images/apple-touch-icon.png',
        '/manifest.webmanifest',
        '/sw.js'
    ])('the file %s is served by the editor host', async path => {
        const {next} = await editor(path, {response: new Response('x', {headers: {'content-type': 'text/plain'}})});
        expect(next).toHaveBeenCalled();
    });

    test.each(['/docs', '/docs/', '/docs/blocks/looks'])('the Help window can frame %s on the editor host', async path => {
        const response = htmlResponse();
        const {result, next} = await editor(path, {response, headers: {'Sec-Fetch-Dest': 'iframe'}});
        expect(next).toHaveBeenCalled();
        expect(result).toBe(response);
    });

    test('opening the docs directly on the editor host still goes to mistwarp.org', async () => {
        const {result, next} = await editor('/docs/blocks/', {headers: {'Sec-Fetch-Dest': 'document'}});
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe('https://mistwarp.org/docs/blocks/');
        expect(next).not.toHaveBeenCalled();
    });

    test('other pages framed on the editor host still go to mistwarp.org', async () => {
        const {result} = await editor('/explore', {headers: {'Sec-Fetch-Dest': 'iframe'}});
        expect(result.status).toBe(301);
    });

    test('a trailing dot on the host is still the editor host', async () => {
        const {result, next} = await run('/settings', {origin: 'https://editor.mistwarp.org.'});
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe('https://mistwarp.org/settings');
        expect(next).not.toHaveBeenCalled();
    });

    test.each([
        '/missing.png',
        '/users/alice.json'
    ])('the community fallback page for %s is not served on the editor host', async path => {
        const {result, next} = await editor(path);
        expect(next).toHaveBeenCalled();
        expect(result.status).toBe(404);
        expect(result.headers.get('content-type')).toContain('text/plain');
    });

    test('a POST to a community page is redirected without reaching the site', async () => {
        const {result, next} = await editor('/settings', {method: 'POST'});
        expect(result.status).toBe(301);
        expect(next).not.toHaveBeenCalled();
    });

    test('legacy embed links go to the editor host embed page', async () => {
        const {result} = await editor('/p123/embed');
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe('https://editor.mistwarp.org/embed#mw-p123');
    });
});

describe('editor pages on mistwarp.org', () => {
    test.each([
        ['/editor', 'https://editor.mistwarp.org/'],
        ['/editor/', 'https://editor.mistwarp.org/'],
        ['/editor.html', 'https://editor.mistwarp.org/'],
        ['/editor?starter=clicker', 'https://editor.mistwarp.org/?starter=clicker'],
        ['/editor.html?project_url=https%3A%2F%2Fx.test%2Fp.json&mw_assets=a', 'https://editor.mistwarp.org/?project_url=https%3A%2F%2Fx.test%2Fp.json&mw_assets=a'],
        ['/player', 'https://editor.mistwarp.org/player'],
        ['/player.html', 'https://editor.mistwarp.org/player'],
        ['/fullscreen?fps=60', 'https://editor.mistwarp.org/fullscreen?fps=60'],
        ['/addons', 'https://editor.mistwarp.org/addons'],
        ['/credits.html', 'https://editor.mistwarp.org/credits'],
        ['/123', 'https://editor.mistwarp.org/123'],
        ['/123/', 'https://editor.mistwarp.org/123'],
        ['/123/editor', 'https://editor.mistwarp.org/123/editor'],
        ['/123/fullscreen?turbo', 'https://editor.mistwarp.org/123/fullscreen?turbo']
    ])('%s redirects permanently to %s', async (path, location) => {
        const {result, next} = await run(path);
        expect(result.status).toBe(301);
        expect(result.headers.get('location')).toBe(location);
        expect(next).not.toHaveBeenCalled();
    });

    test('www.mistwarp.org/editor goes to the editor host too', async () => {
        const {result} = await run('/editor?chat=1', {origin: 'https://www.mistwarp.org'});
        expect(result.headers.get('location')).toBe('https://editor.mistwarp.org/?chat=1');
    });

    test('the embed page stays on mistwarp.org', async () => {
        const {result, next} = await run('/embed?autoplay');
        expect(result.status).toBe(200);
        expect(next).toHaveBeenCalledTimes(1);
    });

    test('community pages that start with "editor" are not moved', async () => {
        const {result} = await run('/editor/foo');
        expect(result.status).toBe(404);
    });

    test('mistwarp.org keeps serving community pages', async () => {
        const {next} = await run('/explore');
        expect(next).toHaveBeenCalled();
    });

    test('mistwarp.org keeps its single-page fallback for paths with an extension', async () => {
        const {result} = await run('/users/alice.json');
        expect(result.status).not.toBe(404);
    });
});

describe('page navigations', () => {
    const navigate = headers => {
        let serve;
        const asset = new Promise(respond => {
            serve = () => respond(htmlResponse());
        });
        const done = onRequest({
            request: new Request('https://mistwarp.org/project/123', {headers}),
            next: () => asset,
            env: {}
        });
        return {done, serve};
    };

    test('look up the project while the page is still being served', async () => {
        stubApi({[`${API}/projects/123`]: sharedProject()});
        const {done, serve} = navigate({accept: 'text/html,*/*'});
        expect(fetchedUrls()).toEqual([`${API}/projects/123`]);
        serve();
        const {title} = (await done).rewriter.render();
        expect(title).toContain('Cool Game');
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test('wait for the page before looking anything up when revalidating', async () => {
        const {done, serve} = navigate({'accept': 'text/html', 'if-none-match': '"abc"'});
        expect(global.fetch).not.toHaveBeenCalled();
        serve();
        await done;
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });
});

describe('chat metadata', () => {
    const headers = {'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty', 'cookie': 'private'};
    const read = (options = {}, target = 'https://example.org') => readChatMetadata({
        request: new Request(`https://mistwarp.org/chat-meta?url=${encodeURIComponent(target)}`, {headers, ...options})
    });

    test('link previews only fetch from the originChats proxy without passing credentials', async () => {
        global.fetch = jest.fn(() => Promise.resolve(new Response('card', {
            headers: {'Content-Type': 'text/html', 'Set-Cookie': 'private', 'Access-Control-Allow-Origin': '*'}
        })));
        const response = await read();
        const [url, init] = global.fetch.mock.calls[0];
        expect(url).toBe('https://originchats.com/proxy?api=1&url=https%3A%2F%2Fexample.org');
        expect(init.headers).toBeUndefined();
        expect(init.credentials).toBe('omit');
        expect(init.redirect).toBe('manual');
        expect(response.headers.get('Set-Cookie')).toBeNull();
        expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
        expect(response.headers.get('Content-Disposition')).toBe('attachment');
        expect(response.headers.get('Content-Security-Policy')).toContain('sandbox');
        expect(await response.text()).toBe('card');
    });

    test('reject proxy redirects without following them or returning the response body', async () => {
        global.fetch = jest.fn(() => Promise.resolve(new Response('redirect', {
            status: 302,
            headers: {Location: 'https://example.org/elsewhere'}
        })));
        const response = await read();
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(response.status).toBe(502);
        expect(response.headers.get('Location')).toBeNull();
        expect(await response.text()).toBe('');
    });

    test('refuse navigation, cross-origin requests, writes and non-web addresses', async () => {
        global.fetch = jest.fn();
        expect((await read({headers: {...headers, 'sec-fetch-dest': 'document'}})).status).toBe(403);
        expect((await read({headers: {...headers, 'sec-fetch-site': 'cross-site'}})).status).toBe(403);
        expect((await read({method: 'POST'})).status).toBe(403);
        expect((await read({}, 'file:///example')).status).toBe(400);
        expect(global.fetch).not.toHaveBeenCalled();
    });
});
