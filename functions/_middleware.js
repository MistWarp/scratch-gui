import {
    API_BASE, CARD_HEIGHT, CARD_WIDTH, DEFAULT_IMAGE, FETCH_TIMEOUT_MS, apiJson, cardUrl, escapeAttribute,
    fetchJson, flatten, projectDetails, projectPath
} from './_share/project.js';
import {extensionFreePlayerPolicy, framingPolicy, playerPolicy, relayConfig, relayUrl} from './_share/player-policy.js';
import {needsShell, shellResponse} from './_share/player-shell.js';

const SCRATCH_THEME_API_BASE = 'https://theme.mistwarp.org/api';
const AVATARS = 'https://avatars.rotur.dev';
const profileImage = name => (name.includes('~') ?
    null : `${AVATARS}/${encodeURIComponent(name.toLowerCase())}?app=mistwarp`);
const ROTUR_API = 'https://api.rotur.dev';
const POST_ID = /^[A-Za-z0-9_-]{1,64}$/;
const VIDEO_URL = /\.(?:mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i;
const STATIC_FILE_PATH = /^\/(?:assets|js|static\/assets)\//;
const DOCS_PATH = /^\/docs(?:\/|$)/;
const STATIC_SITE_PATH = /^\/(?:docs|package|unpackage)(?:\/|$)/;
const LEGACY_EMBED_PATH = /^\/(\d+|p[A-Za-z0-9]+)\/embed\/?$/;
const EDITOR_HOST = 'editor.mistwarp.org';
const EDITOR_ORIGIN = `https://${EDITOR_HOST}`;
const ACCOUNT_ORIGIN = 'https://mistwarp.org';
const PLAYER_HOST = 'play.mistwarp.org';
const ACCOUNT_HOSTS = new Set(['mistwarp.org', 'www.mistwarp.org']);
const APP_PAGES = new Set(['/player', '/fullscreen', '/embed', '/addons', '/credits']);
const MOVED_APP_PAGES = new Set(['/player', '/fullscreen', '/addons', '/credits']);
const PROJECT_PAGE = /^\/\d+(?:\/(editor|fullscreen))?$/;
const PROJECT_PAGE_ASSETS = {editor: '/editor', fullscreen: '/fullscreen'};
const FILE_PATH = /\/[^/]+\.(?!html$)[A-Za-z0-9]+$/;
const PROJECT_CODE_PATH =
    /^\/code(?:\/(?:commits|branches|pulls|releases|issues|comments)|\/issues\/\d+|\/(?:tree|blob)(?:\/[^/]+)+)?$/;
// The app pages live at the root, but people guess /editor/fullscreen and the like from the editor's URL.
const EDITOR_PREFIXED_APP_PAGE = /^\/editor(\/[^/]+)$/;
// Standalone HTML entries with their own tags; the community SPA is index.html.
const SKIP_PATHS = new Set([
    '/editor',
    '/player',
    '/fullscreen',
    '/embed',
    '/addons',
    '/credits',
    '/extension-preview',
    '/account-frame',
    '/privacy',
    '/embed-site',
    '/embedtest',
    '/embedtestbad',
    '/sb3-postmessage-test'
]);

const STATIC_META = {
    '/': {
        title: 'MistWarp',
        description:
            'MistWarp is a powerful Scratch mod. Create, share, and explore projects on the MistWarp community.'
    },
    '/explore': {
        title: 'Explore - MistWarp',
        description: 'Explore community projects shared on MistWarp.'
    },
    '/bounties': {
        title: 'Project bounties - MistWarp',
        description: 'Earn credits by completing bounties on MistWarp community projects.'
    },
    '/themes': {
        title: 'Themes - MistWarp',
        description: 'Browse community-made editor themes for MistWarp.'
    },
    '/themes/import': {
        title: 'Add a theme - MistWarp',
        description: 'Look at a theme and add it to your MistWarp library.',
        noindex: true
    },
    '/extensions': {
        title: 'Extensions - MistWarp',
        description: 'Find, vote on and publish extensions that add new blocks to MistWarp.'
    },
    '/posts': {
        title: 'Posts - MistWarp',
        description: 'Popular posts from claw, the Rotur social network, on MistWarp.'
    },
    '/news': {
        title: 'News - MistWarp',
        description: 'Archived updates and announcements from the MistWarp team.',
        noindex: true
    },
    '/stats': {
        title: 'MistWarp stats - MistWarp',
        description: 'Public statistics about the MistWarp community.'
    },
    '/leaderboard': {
        title: 'Leaderboard - MistWarp',
        description: 'Top creators and projects on MistWarp.'
    },
    '/spaces': {
        title: 'Spaces - MistWarp',
        description: 'Browse studios, collections, and community challenges on MistWarp.'
    },
    '/compare': {
        title: 'MistWarp compared with Scratch and TurboWarp - MistWarp',
        description: 'What MistWarp adds on top of Scratch and TurboWarp: ' +
            'a built-in community, version history, faster projects, and more blocks.'
    },
    '/roadmap': {
        title: 'Roadmap - MistWarp',
        description: 'Suggest, discuss, and vote on ideas for MistWarp.'
    },
    '/trust': {
        title: 'Trust and safety - MistWarp',
        description: 'How MistWarp keeps the community safe.'
    },
    '/support': {
        title: 'Support - MistWarp',
        description: 'Get help with MistWarp.'
    },
    '/status': {
        title: 'Service status - MistWarp',
        description: 'Current status of MistWarp services.'
    },
    '/perks': {
        title: 'Membership perks - MistWarp',
        description: 'MistWarp membership plans and perks.'
    },
    '/shop': {
        title: 'Shop - MistWarp',
        description: 'Avatar overlays, backgrounds and more for your Rotur profile, from the Rotur shop.'
    },
    '/search': {
        title: 'Search - MistWarp',
        description: 'Search projects, people, and spaces on MistWarp.'
    },
    '/random': {
        title: 'Random project - MistWarp',
        description: 'Play a random project from the MistWarp community.',
        noindex: true
    },
    '/mystuff': {
        title: 'My Stuff - MistWarp',
        description: 'Your MistWarp projects and library.',
        noindex: true
    },
    '/settings': {
        title: 'Settings - MistWarp',
        description: 'Your MistWarp account settings.',
        noindex: true
    },
    '/wallet': {
        title: 'Wallet - MistWarp',
        description: 'Your Rotur credits and MistWarp purchases.',
        noindex: true
    },
    '/purchases': {
        title: 'Purchases - MistWarp',
        description: 'What you have bought on MistWarp.',
        noindex: true
    },
    '/notifications': {
        title: 'Notifications - MistWarp',
        description: 'Your MistWarp notifications.',
        noindex: true
    },
    '/admin': {
        title: 'Admin - MistWarp',
        description: 'MistWarp administration.',
        noindex: true
    }
};

const NOT_FOUND_META = {
    title: 'Page not found - MistWarp',
    description: 'This page does not exist on MistWarp.'
};

class AttrSetter {
    constructor (name, value) {
        this.name = name;
        this.value = value;
    }
    element (el) {
        el.setAttribute(this.name, this.value);
    }
}

class TextReplacer {
    constructor (value) {
        this.value = value;
        this.first = true;
    }
    text (chunk) {
        chunk.replace(this.first ? this.value : '');
        this.first = false;
    }
}

class HeadAppender {
    constructor (meta, url) {
        this.meta = meta;
        this.url = url;
    }
    element (el) {
        const meta = this.meta;
        const tag = (name, value) => `<meta ${name}="${escapeAttribute(value)}">`;
        const tags = [
            tag('name="twitter:title" content', meta.ogTitle),
            tag('name="twitter:description" content', meta.description),
            tag('name="twitter:image" content', meta.image)
        ];
        if (meta.imageAlt) {
            tags.push(tag('name="twitter:image:alt" content', meta.imageAlt),
                tag('property="og:image:alt" content', meta.imageAlt));
        }
        if (meta.imageWidth) {
            tags.push(tag('property="og:image:width" content', meta.imageWidth),
                tag('property="og:image:height" content', meta.imageHeight));
        }
        if (meta.themeColor) tags.push(tag('name="theme-color" content', meta.themeColor));
        if (meta.noindex) tags.push('<meta name="robots" content="noindex">');
        tags.push(`<link rel="canonical" href="${escapeAttribute(this.url)}">`);
        if (meta.oembedUrl) {
            tags.push(`<link rel="alternate" type="application/json+oembed" ` +
                `href="${escapeAttribute(meta.oembedUrl)}" title="${escapeAttribute(meta.ogTitle)}">`);
        }
        el.append(tags.join(''), {html: true});
    }
}

const PROJECT_FALLBACK = {
    title: 'Project - MistWarp',
    description: 'View this project on MistWarp.'
};

const sentence = value => (/[.!?~\u2026]$/.test(value) ? value : `${value}.`);

const playLine = (details, subject) => `Play${subject ? ` ${subject}` : ''}${details.free ? ' free' : ''} ` +
    'in your browser on MistWarp.';

const gameMeta = details => {
    const byline = `${details.name} by @${details.owner}`;
    return {
        title: `${byline} - MistWarp`,
        ogTitle: byline,
        description: details.pitch ?
            `${sentence(details.pitch)} ${playLine(details)}` :
            playLine(details, details.name),
        image: cardUrl(details),
        imageWidth: CARD_WIDTH,
        imageHeight: CARD_HEIGHT,
        imageAlt: details.name,
        card: 'summary_large_image',
        themeColor: details.accent,
        canonicalPath: projectPath(details),
        oembed: details.public
    };
};

const projectMeta = async id => {
    const details = await projectDetails(id);
    return details ? gameMeta(details) : PROJECT_FALLBACK;
};

const projectSubMeta = async (id, suffix, rest) => {
    const details = await projectDetails(id);
    if (!details) {
        return {
            title: `${suffix} - MistWarp`,
            description: 'View this project on MistWarp.'
        };
    }
    return {
        title: `${details.name} · ${suffix} - MistWarp`,
        description: details.description,
        image: details.image,
        card: details.image ? 'summary_large_image' : 'summary',
        canonicalPath: `${projectPath(details)}${rest}`
    };
};

const vanityMeta = async (slug, suffix, rest) => {
    const data = await apiJson(`/vanity/${encodeURIComponent(slug)}`);
    if (!data || !data.id) return PROJECT_FALLBACK;
    return suffix ? projectSubMeta(data.id, suffix, rest) : projectMeta(data.id);
};

const pullMeta = async (id, index) => {
    const [details, data] = await Promise.all([
        projectDetails(id),
        apiJson(`/projects/${encodeURIComponent(id)}/pulls/${encodeURIComponent(index)}`)
    ]);
    const pull = data && data.pull;
    const projectName = details ? details.name : 'Project';
    if (!pull) return projectSubMeta(id, 'Pull requests', '/pulls');
    return {
        title: `${pull.title || `Pull request #${index}`} · ${projectName} - MistWarp`,
        description: flatten(pull.body) ||
            (details ? details.description : `Pull request #${index} on ${projectName}.`),
        image: details ? details.image : null,
        card: details && details.image ? 'summary_large_image' : 'summary',
        canonicalPath: details ? `${projectPath(details)}/pulls/${encodeURIComponent(index)}` : null
    };
};

const vanityPullMeta = async (slug, index) => {
    const data = await apiJson(`/vanity/${encodeURIComponent(slug)}`);
    if (!data || !data.id) {
        return {
            title: 'Pull request - MistWarp',
            description: 'View this MistWarp pull request.'
        };
    }
    return pullMeta(data.id, index);
};

const orgMeta = async name => {
    const data = await apiJson(`/orgs/${encodeURIComponent(name)}`);
    const org = data && data.org;
    if (!org) return null;
    const username = org.username || name;
    const title = org.displayName || username;
    return {
        title: `${title} - MistWarp`,
        description: flatten(org.bio) ||
            `${title} has shared ${(data.projects || []).length} projects on MistWarp.`,
        image: `${AVATARS}/${encodeURIComponent(username.toLowerCase())}`,
        card: 'summary'
    };
};

const ownedByOrg = data => (data.projects || []).some(project => project && project.ownerType === 'org');

const PROFILE_META = {
    title: 'Profile - MistWarp',
    description: 'View this MistWarp profile.'
};

const userMeta = async (name, suffix) => {
    if (name.includes('~')) return PROFILE_META;
    const encoded = encodeURIComponent(name);
    const [data, profile] = await Promise.all([
        apiJson(`/users/${encoded}`),
        fetchJson(ROTUR_API, `/profile/${encoded}?app=mistwarp&include_posts=0`)
    ]);
    const org = (!data || data.exists !== true || ownedByOrg(data)) && !suffix ? await orgMeta(name) : null;
    if (org) return org;
    if (!data || data.exists !== true) return PROFILE_META;
    const username = data.username || name;
    const base = suffix ? `${username} · ${suffix}` : username;
    return {
        title: `${base} - MistWarp`,
        description: flatten(profile && profile.bio) ||
            `${username} has shared ${(data.projects || []).length} projects on MistWarp.`,
        image: profileImage(username),
        card: 'summary'
    };
};

const spaceMeta = async id => {
    const data = await apiJson(`/spaces/${encodeURIComponent(id)}`);
    if (!data || !data.space || data.space.visibility === 'private') {
        return {
            title: 'Space - MistWarp',
            description: 'View this MistWarp space.'
        };
    }
    const space = data.space;
    const kind = {
        studio: 'studio',
        collection: 'collection',
        challenge: 'challenge'
    }[space.kind] || 'space';
    const projectImage = (space.projects || []).find(project => project.thumbUrl);
    const image = space.thumbnailUrl || (projectImage && projectImage.thumbUrl) || null;
    return {
        title: `${space.title} - MistWarp`,
        description: flatten(space.description) ||
            `${space.title} is a MistWarp ${kind} by ${space.owner}.`,
        image,
        card: image ? 'summary_large_image' : 'summary'
    };
};

const newsMeta = async id => {
    const data = await apiJson(`/news/${encodeURIComponent(id)}`);
    const item = data && data.item;
    if (!item) {
        return {
            title: 'News - MistWarp',
            description: 'Archived updates and announcements from the MistWarp team.',
            noindex: true
        };
    }
    return {
        title: `${item.title} - MistWarp`,
        description: flatten(item.body) || 'Archived updates and announcements from the MistWarp team.',
        noindex: true
    };
};

const imageUrl = value => {
    if (typeof value !== 'string' || VIDEO_URL.test(value)) return null;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch (e) {
        return null;
    }
};

const postMeta = async id => {
    const fallback = {
        title: 'Post - MistWarp',
        description: 'View this MistWarp community post.'
    };
    if (!POST_ID.test(id)) return fallback;
    const post = await fetchJson(ROTUR_API, `/v2/posts/${encodeURIComponent(id)}`);
    if (!post || typeof post !== 'object' || post.error || typeof post.user !== 'string' || !post.user) {
        return fallback;
    }
    const author = post.user.slice(0, 40);
    const attachments = Array.isArray(post.attachments) ? post.attachments : [post.attachment];
    const madeWith = post.made_with && typeof post.made_with === 'object' ? post.made_with : null;
    const image = attachments.map(imageUrl).find(Boolean) || (madeWith && imageUrl(madeWith.image));
    return {
        title: `Post by ${author} - MistWarp`,
        description: flatten(typeof post.content === 'string' ? post.content : '') ||
            `A post by ${author} on claw.`,
        image: image || profileImage(author),
        card: image ? 'summary_large_image' : 'summary'
    };
};

const themeMeta = async id => {
    const data = await fetchJson(SCRATCH_THEME_API_BASE, `/theme?uuid=${encodeURIComponent(id)}`);
    const theme = data && data.theme;
    if (!theme) {
        return {
            title: 'Theme - MistWarp',
            description: 'View this MistWarp editor theme.'
        };
    }
    const owner = theme.authorName || theme.owner || theme.author || 'Unknown';
    return {
        title: `${theme.name || 'Theme'} by ${owner} - MistWarp`,
        description: flatten(theme.description) || `A community-made editor theme for MistWarp.`
    };
};

const extensionMeta = async id => {
    const data = await fetchJson(API_BASE, `/extensions/${encodeURIComponent(id)}`);
    const extension = data && data.extension;
    if (!extension) {
        return {
            title: 'Extension - MistWarp',
            description: 'View this MistWarp extension.'
        };
    }
    return {
        title: `${extension.name} by ${extension.author} - MistWarp`,
        description: flatten(extension.description),
        ...(extension.image ? {image: extension.image} : {})
    };
};

const absoluteImage = (image, origin) => {
    try {
        return new URL(image || DEFAULT_IMAGE, origin).href;
    } catch (e) {
        return DEFAULT_IMAGE;
    }
};

const hostOf = url => url.hostname.replace(/\.$/, '');

const isFilePath = pathname => STATIC_FILE_PATH.test(pathname) || FILE_PATH.test(pathname);

const pagePath = pathname => {
    if (STATIC_SITE_PATH.test(pathname) || isFilePath(pathname)) return pathname;
    const path = pathname.replace(/(.)\/+$/, '$1').replace(/\.html$/i, '');
    if (path === '/index') return '/';
    const prefixed = path.match(EDITOR_PREFIXED_APP_PAGE);
    return prefixed && APP_PAGES.has(prefixed[1]) ? prefixed[1] : path;
};

const plainPath = pathname => {
    let path = pathname;
    for (let i = 0; i < 4; i++) {
        let decoded;
        try {
            decoded = decodeURIComponent(path);
        } catch (e) {
            decoded = path;
        }
        const next = new URL(`https://x/${decoded.replace(/[?#]/g, encodeURIComponent).replace(/^[\\/]+/, '')}`)
            .pathname.replace(/\/{2,}/g, '/');
        if (next === path) break;
        path = next;
    }
    return path;
};

const disguisedAppPage = url => {
    const path = pagePath(plainPath(url.pathname));
    return path !== pagePath(url.pathname) && (APP_PAGES.has(path) || SKIP_PATHS.has(path)) ? path : null;
};

const permanent = location => new Response(null, {
    status: 301,
    headers: {'Location': location, 'Cache-Control': 'public, max-age=3600'}
});

const legacyEmbedRedirect = url => {
    const legacyEmbed = url.pathname.match(LEGACY_EMBED_PATH);
    if (!legacyEmbed) return null;
    const id = legacyEmbed[1];
    return permanent(`${url.origin}/embed${url.search}#${/^\d+$/.test(id) ? id : `mw-${id}`}`);
};

const ORG_PAGE = /^\/orgs\/([^/]+)$/;
const GROUP_PAGE = /^\/groups(?:\/[^/]+)?$/;

const renamedPagePath = path => {
    const org = path.match(ORG_PAGE);
    if (org) return `/users/${org[1]}`;
    return GROUP_PAGE.test(path) ? '/explore' : path;
};

const HELP_WINDOW_FRAME_DESTINATIONS = new Set(['iframe', 'frame']);

const editorHostRoute = (url, request) => {
    if (DOCS_PATH.test(url.pathname) && HELP_WINDOW_FRAME_DESTINATIONS.has(request.headers.get('Sec-Fetch-Dest'))) {
        return {asset: null};
    }
    const path = pagePath(url.pathname);
    if (path === '/' || path === '/editor') {
        return url.pathname === '/' ? {asset: '/editor'} : {redirect: `${EDITOR_ORIGIN}/${url.search}`};
    }
    if (path === '/embed') return {redirect: `${ACCOUNT_ORIGIN}${path}${url.search}`};
    const project = path.match(PROJECT_PAGE);
    if (APP_PAGES.has(path) || project) {
        if (path !== url.pathname) return {redirect: `${EDITOR_ORIGIN}${path}${url.search}`};
        return project ? {asset: PROJECT_PAGE_ASSETS[project[1]] || '/player'} : {asset: null};
    }
    if (isFilePath(url.pathname)) return {asset: null};
    return {redirect: `${ACCOUNT_ORIGIN}${renamedPagePath(path)}${url.search}`};
};

const notFoundFile = () => new Response('Not found', {
    status: 404,
    headers: {
        'Cache-Control': 'no-store',
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff'
    }
});

const LOCKED_SANDBOX = 'allow-scripts allow-forms allow-modals allow-pointer-lock allow-downloads ' +
    'allow-popups allow-popups-to-escape-sandbox';
const LOCKED_PAGE_POLICY = `sandbox ${LOCKED_SANDBOX}`;
const CLASS_ACCOUNT_COOKIE = /(?:^|;\s*)__Host-mw-classroom-student=([^;]+)/;

const lockedPage = served => {
    const response = new Response(served.body, served);
    response.headers.append('Content-Security-Policy', LOCKED_PAGE_POLICY);
    return response;
};

const isClassAccount = request => {
    const cookie = (request.headers.get('Cookie') || '').match(CLASS_ACCOUNT_COOKIE);
    if (!cookie) return false;
    try {
        return JSON.parse(decodeURIComponent(cookie[1])).v === '1';
    } catch (e) {
        return false;
    }
};

const unconditional = request => {
    const headers = new Headers(request.headers);
    headers.delete('If-None-Match');
    headers.delete('If-Modified-Since');
    return new Request(request, {headers});
};

const lockedEmbedResponse = async (request, next, env) => {
    const {origin} = new URL(request.url);
    const relay = relayUrl(env);
    if (relay && needsShell(request)) return shellResponse(origin, relay, LOCKED_SANDBOX);
    const classAccount = isClassAccount(request);
    const served = await (classAccount || relay ? next(unconditional(request)) : next());
    const response = lockedPage(served);
    if (!classAccount && !relay) return response;
    const rewriter = new HTMLRewriter();
    if (classAccount) {
        response.headers.set('Cache-Control', 'no-store');
        rewriter.on('html', new AttrSetter('data-class-account', 'true'));
    }
    if (relay) {
        response.headers.delete('ETag');
        response.headers.append('Content-Security-Policy', playerPolicy(relay, origin));
        rewriter.on('html', new AttrSetter('data-player-relay', JSON.stringify(relayConfig(relay, origin))));
    }
    return rewriter.transform(response);
};

const playerHostResponse = async (url, next) => {
    const path = pagePath(url.pathname);
    if (path !== '/embed' && !isFilePath(url.pathname)) {
        return permanent(`${ACCOUNT_ORIGIN}${renamedPagePath(path)}${url.search}`);
    }
    const served = await next();
    if (path !== '/embed') {
        const type = served.headers.get('content-type') || '';
        return type.includes('text/html') ? notFoundFile() : served;
    }
    const response = new Response(served.body, served);
    response.headers.set('Content-Security-Policy', extensionFreePlayerPolicy(url.origin, ACCOUNT_ORIGIN));
    response.headers.set('Origin-Agent-Cluster', '?1');
    response.headers.set('X-Robots-Tag', 'noindex');
    return response;
};

const accountHostRoute = url => {
    const path = renamedPagePath(pagePath(url.pathname));
    if (path === '/editor') return `${EDITOR_ORIGIN}/${url.search}`;
    if (MOVED_APP_PAGES.has(path) || PROJECT_PAGE.test(path)) return `${EDITOR_ORIGIN}${path}${url.search}`;
    return path === url.pathname ? null : `${url.origin}${path}${url.search}`;
};

const otherHostRoute = url => {
    const path = renamedPagePath(pagePath(url.pathname));
    return path === url.pathname ? null : `${url.origin}${path}${url.search}`;
};

const decodeSegment = segment => {
    try {
        return decodeURIComponent(segment);
    } catch (e) {
        return null;
    }
};

const metaForPath = pathname => {
    const normalizedPath = pathname.replace(/\/+$/, '') || '/';
    if (STATIC_META[normalizedPath]) return STATIC_META[normalizedPath];

    let match = normalizedPath.match(/^\/p\/([^/]+)((?:\/[^/]+)*)$/);
    if (match) {
        const slug = decodeSegment(match[1]);
        if (slug === null) return NOT_FOUND_META;
        const rest = match[2] || '';
        if (!rest) return vanityMeta(slug);
        if (rest === '/remixes') return vanityMeta(slug, 'Remix tree', rest);
        if (rest === '/pulls') return vanityMeta(slug, 'Pull requests', rest);
        const pullMatch = rest.match(/^\/pulls\/([^/]+)$/);
        if (pullMatch) {
            const index = decodeSegment(pullMatch[1]);
            if (index === null) return NOT_FOUND_META;
            return vanityPullMeta(slug, index);
        }
        if (/^\/commits\/[^/]+$/.test(rest)) return vanityMeta(slug, 'Commit', rest);
        if (PROJECT_CODE_PATH.test(rest)) return vanityMeta(slug, 'Developer view', rest);
        return NOT_FOUND_META;
    }

    match = normalizedPath.match(/^\/project\/([^/]+)((?:\/[^/]+)*)$/);
    if (match) {
        const id = decodeSegment(match[1]);
        if (id === null) return NOT_FOUND_META;
        const rest = match[2] || '';
        if (!rest) return projectMeta(id);
        if (rest === '/remixes') return projectSubMeta(id, 'Remix tree', rest);
        if (rest === '/pulls') return projectSubMeta(id, 'Pull requests', rest);
        const pullMatch = rest.match(/^\/pulls\/([^/]+)$/);
        if (pullMatch) {
            const index = decodeSegment(pullMatch[1]);
            if (index === null) return NOT_FOUND_META;
            return pullMeta(id, index);
        }
        if (/^\/commits\/[^/]+$/.test(rest)) return projectSubMeta(id, 'Commit', rest);
        if (PROJECT_CODE_PATH.test(rest)) return projectSubMeta(id, 'Developer view', rest);
        return NOT_FOUND_META;
    }

    match = normalizedPath.match(/^\/users\/([^/]+)((?:\/[^/]+)*)$/);
    if (match) {
        const name = decodeSegment(match[1]);
        if (name === null) return NOT_FOUND_META;
        const rest = match[2] || '';
        if (!rest) return userMeta(name);
        if (rest === '/library') return userMeta(name, 'Library');
        if (rest === '/followers') return userMeta(name, 'Followers');
        if (rest === '/following') return userMeta(name, 'Following');
        return NOT_FOUND_META;
    }

    match = normalizedPath.match(/^\/news\/([^/]+)$/);
    if (match) {
        const id = decodeSegment(match[1]);
        if (id === null) return NOT_FOUND_META;
        if (id === 'manage') {
            return {
                title: 'Manage news - MistWarp',
                description: 'Manage MistWarp news posts.',
                noindex: true
            };
        }
        return newsMeta(id);
    }

    match = normalizedPath.match(/^\/themes\/([^/]+)$/);
    if (match) {
        const id = decodeSegment(match[1]);
        return id === null ? NOT_FOUND_META : themeMeta(id);
    }

    match = normalizedPath.match(/^\/extensions\/([^/]+)$/);
    if (match) {
        const id = decodeSegment(match[1]);
        return id === null ? NOT_FOUND_META : extensionMeta(id);
    }

    match = normalizedPath.match(/^\/posts\/([^/]+)$/);
    if (match) {
        const id = decodeSegment(match[1]);
        return id === null ? NOT_FOUND_META : postMeta(id);
    }

    match = normalizedPath.match(/^\/bounties\/([^/]+)$/);
    if (match) {
        return match[1] ? {
            title: 'Bounty - MistWarp',
            description: 'View this MistWarp project bounty.'
        } : NOT_FOUND_META;
    }

    match = normalizedPath.match(/^\/spaces\/([^/]+)((?:\/[^/]+)*)$/);
    if (match) {
        const id = decodeSegment(match[1]);
        if (id === null) return NOT_FOUND_META;
        const rest = match[2] || '';
        if (!rest) return spaceMeta(id);
        if (rest === '/manage') {
            return {
                title: 'Manage space - MistWarp',
                description: 'Manage a studio, collection, or challenge on MistWarp.',
                noindex: true
            };
        }
        return NOT_FOUND_META;
    }

    if (/^\/roadmap\/(?:changes|entry\/[^/]+|[^/]+)$/.test(normalizedPath)) return STATIC_META['/roadmap'];

    if (normalizedPath === '/mystuff/project') return NOT_FOUND_META;
    match = normalizedPath.match(/^\/mystuff\/project\/([^/]+)$/);
    if (match) {
        return {
            title: 'Manage project - MistWarp',
            description: 'Manage your MistWarp project.',
            noindex: true
        };
    }

    return NOT_FOUND_META;
};

const isPageNavigation = (url, request) => request.method === 'GET' &&
    (request.headers.get('Accept') || '').includes('text/html') &&
    !request.headers.has('If-None-Match') && !request.headers.has('If-Modified-Since') &&
    !isFilePath(url.pathname) && !SKIP_PATHS.has(url.pathname) && !STATIC_SITE_PATH.test(url.pathname);

const lookupMeta = async pathname => {
    try {
        return await metaForPath(pathname);
    } catch (e) {
        return null;
    }
};

export const onRequest = async context => {
    const {request, next} = context;
    const url = new URL(request.url);

    if (url.pathname === '/sitemap.xml') {
        try {
            const upstream = await fetch(`${API_BASE}/sitemap.xml`, {
                signal: AbortSignal.timeout(FETCH_TIMEOUT_MS * 3)
            });
            if (upstream.ok) {
                return new Response(upstream.body, {
                    headers: {
                        'Content-Type': 'application/xml; charset=utf-8',
                        'Cache-Control': 'public, max-age=3600'
                    }
                });
            }
        } catch (e) {
            return new Response('Sitemap unavailable', {status: 503});
        }
        return new Response('Sitemap unavailable', {status: 503});
    }

    const appPage = disguisedAppPage(url);
    if (appPage) return permanent(`${url.origin}${appPage}${url.search}`);

    const legacyEmbed = legacyEmbedRedirect(url);
    if (legacyEmbed) return legacyEmbed;

    const host = hostOf(url);
    if (host === EDITOR_HOST) {
        const route = editorHostRoute(url, request);
        if (route.redirect) return permanent(route.redirect);
        const served = route.asset ?
            await context.env.ASSETS.fetch(new Request(new URL(route.asset, url).href, request)) :
            await next();
        const servedType = served.headers.get('content-type') || '';
        if (!route.asset && isFilePath(url.pathname) && servedType.includes('text/html')) return notFoundFile();
        return served;
    }

    if (host === PLAYER_HOST) return playerHostResponse(url, next);

    const moved = ACCOUNT_HOSTS.has(host) ? accountHostRoute(url) : otherHostRoute(url);
    if (moved) return permanent(moved);

    if (pagePath(url.pathname) === '/embed') return lockedEmbedResponse(request, next, context.env);

    if (pagePath(url.pathname) === '/extension-preview') return lockedPage(await next());

    const earlyMeta = isPageNavigation(url, request) ? lookupMeta(url.pathname) : null;
    const isCommunityPage = !isFilePath(url.pathname) && !SKIP_PATHS.has(url.pathname) &&
        !STATIC_SITE_PATH.test(url.pathname);
    const framesPlayer = isCommunityPage && relayUrl(context.env) !== null;
    let response = await (framesPlayer ? next(unconditional(request)) : next());
    const contentType = response.headers.get('content-type') || '';
    if (STATIC_FILE_PATH.test(url.pathname) && contentType.includes('text/html')) return notFoundFile();

    if (!contentType.includes('text/html')) return response;
    if (framesPlayer) {
        response = new Response(response.body, response);
        response.headers.delete('ETag');
        response.headers.append('Content-Security-Policy', framingPolicy(`https://${PLAYER_HOST}`));
    }
    if (SKIP_PATHS.has(url.pathname) || STATIC_SITE_PATH.test(url.pathname)) return response;

    const meta = await (earlyMeta || lookupMeta(url.pathname));
    if (!meta) return response;

    const canonicalUrl = `${url.origin}${meta.canonicalPath || url.pathname}`;
    const completeMeta = {
        ...meta,
        ogTitle: meta.ogTitle || meta.title,
        image: absoluteImage(meta.image, url.origin),
        card: meta.card || 'summary',
        oembedUrl: meta.oembed ? `${url.origin}/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json` : null
    };

    return new HTMLRewriter()
        .on('title', new TextReplacer(completeMeta.title))
        .on('meta[name="description"]', new AttrSetter('content', completeMeta.description))
        .on('meta[property="og:title"]', new AttrSetter('content', completeMeta.ogTitle))
        .on('meta[property="og:description"]', new AttrSetter('content', completeMeta.description))
        .on('meta[property="og:url"]', new AttrSetter('content', canonicalUrl))
        .on('meta[property="og:image"]', new AttrSetter('content', completeMeta.image))
        .on('meta[name="twitter:card"]', new AttrSetter('content', completeMeta.card))
        .on('head', new HeadAppender(completeMeta, canonicalUrl))
        .transform(meta === NOT_FOUND_META ?
            new Response(response.body, {status: 404, statusText: 'Not Found', headers: response.headers}) :
            response);
};
