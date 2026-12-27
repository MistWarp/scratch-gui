import {ACCOUNT_ORIGIN, PLAYER_ORIGIN, currentOrigin, editorRoot} from '../../lib/account/origins.js';
import {STUDENT_HINT_PARAM, isStudentSession} from '../../lib/rotur/student-flag.js';
import {encodeSeed, playerPath, playerSandbox, withoutViewKey} from '../../modules/player-frame';
import {local} from '../../modules/storage';
import {EMBED_STORAGE_PREFIX, EMBED_STORAGE_SEED_LIMIT, storedSize} from '../embed-storage.js';

export const editorUrl = ({
    chat, clone, extension, platformProject, scratchProject, projectJson, assets, starter, restore, collaborate,
    from, mode
} = {}) => {
    const root = editorRoot();
    const params = new URLSearchParams();
    if (isStudentSession()) params.set(STUDENT_HINT_PARAM, 'student');
    if (collaborate) params.set('collaborate', '1');
    if (from && (platformProject || scratchProject)) params.set('from', from);
    if (mode === 'code' && (platformProject || scratchProject)) params.set('mode', 'code');
    if (platformProject || scratchProject) {
        const query = params.toString();
        return `${root}${query ? `?${query}` : ''}#${platformProject ? `mw-${platformProject}` : scratchProject}`;
    }
    if (starter) params.set('starter', starter);
    if (restore) params.set('restore', String(restore));
    if (clone) params.set('clone', clone);
    if (projectJson) params.set('project_url', projectJson);
    if (assets) params.set('mw_assets', assets);
    if (extension) params.set('extension', extension);
    if (chat) params.set('chat', '1');
    const query = params.toString();
    return `${root}${query ? `?${query}` : ''}`;
};

const readStored = key => local.readString(key);


const storageForProject = projectId => {
    if (!projectId) return null;
    const id = String(projectId);
    const seed = {};
    let size = 0;
    const blockedPrefixes = [
        'mw:',
        'tw:'
    ];
    const isBlockedStorageKey = key => blockedPrefixes.some(prefix => key.startsWith(prefix));
    const prefix = `${EMBED_STORAGE_PREFIX}${id}:`;
    for (const key of local.keys()) {
        if (!key.startsWith(prefix)) continue;
        const name = key.slice(prefix.length);
        if (isBlockedStorageKey(name)) continue;
        const value = readStored(key);
        if (value === null) continue;
        const nextSize = size + storedSize(name, value);
        if (nextSize > EMBED_STORAGE_SEED_LIMIT) return null;
        seed[name] = value;
        size = nextSize;
    }
    return Object.keys(seed).length ? seed : null;
};

const activeCustomThemes = (theme, library) => {
    try {
        const uuid = JSON.parse(theme).customThemeUuid;
        const parsed = JSON.parse(library);
        const active = Array.isArray(parsed) ? parsed.filter(entry => entry.uuid === uuid) : [];
        return active.length ? JSON.stringify(active) : '';
    } catch {
        return '';
    }
};

let themeCustomCacheKey;
let themeCustomCacheValue = '';
export const themeCustomFor = theme => {
    const library = readStored('tw:custom-themes') || '[]';
    const cacheKey = `${theme}\n${library}`;
    if (cacheKey !== themeCustomCacheKey) {
        themeCustomCacheKey = cacheKey;
        themeCustomCacheValue = activeCustomThemes(theme, library);
    }
    return themeCustomCacheValue;
};

export const embedUrl = (project, {
    applyProjectTheme = true,
    bridge = true,
    profilePreview = false,
    persistStorage = false,
    isolated = true
} = {}) => {
    const params = new URLSearchParams();
    params.set('project_url', bridge ? withoutViewKey(project.projectJsonUrl) : project.projectJsonUrl);
    params.set('mw_assets', project.assetsBase);
    if (project.assetsMirrorBase) params.set('mw_assets_mirror', project.assetsMirrorBase);
    if (bridge) params.set('mw_bridge', '1');
    if (profilePreview) params.set('mw_profile_preview', '1');
    if (project.id) params.set('platform_project', project.id);
    if (persistStorage && project.id) {
        params.set('mw_storage', '1');
        if (isolated) params.set('mw_data', '1');
        const seed = storageForProject(project.id);
        if (seed) params.set('mw_storage_seed', encodeSeed(seed));
    }
    if (!applyProjectTheme) {
        params.set('apply_project_theme', '0');
    }
    const theme = readStored('tw:theme');
    if (theme) {
        params.set('theme', theme);
        if (theme.includes('custom')) {
            const themeCustom = themeCustomFor(theme);
            if (themeCustom) params.set('theme_custom', themeCustom);
        }
    }
    const path = playerPath(
        {account: ACCOUNT_ORIGIN, player: PLAYER_ORIGIN, current: currentOrigin()},
        isolated
    );
    return `${path}?${params.toString()}`;
};

export const embedSandbox = src => playerSandbox(src, PLAYER_ORIGIN);

const normalizeVanitySlug = slug => {
    if (typeof slug !== 'string') return '';
    const trimmed = slug.trim();
    if (!trimmed) return '';
    if (/^[A-Za-z0-9-]{3,40}$/.test(trimmed)) return trimmed;
    return '';
};

export const projectUrl = (idOrProject, maybeSlug) => {
    let id = idOrProject;
    let slug = maybeSlug;
    if (idOrProject && typeof idOrProject === 'object') {
        id = idOrProject.id ?? idOrProject.projectId ?? idOrProject.project_id;
        slug = idOrProject.vanitySlug ?? idOrProject.slug ?? maybeSlug;
    }
    const vanity = normalizeVanitySlug(slug);
    if (vanity) return `/p/${encodeURIComponent(vanity)}`;
    return `/project/${id}`;
};
