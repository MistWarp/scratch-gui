import {cachedFetchJson, clearContentCache} from './cached-fetch.js';
import {isGalleryExtensionUrl} from '../trusted-extension.js';
import {trackApiSuccess} from '../../community/analytics.js';
import {setMinorAccount} from '../minor-account.js';
import {sharedCredentials} from '../account/shared-credentials.js';
import {
    createApiError, createNetworkError, createTimeoutError, friendlyError
} from '../../community/api-errors.js';
import {reportActionableError} from '../error-reporter.js';
import {cloudServerOf, metaWithCloudServer, withoutSavedCloudId} from '../../modules/cloud-server';
import {createPlatformApi, staleCacheTest} from '../../modules/platform-api';
import {fileSizes, uploadLimitError, uploadProjectForm} from '../../modules/project-upload';
import {session as sessionStore} from '../../modules/storage';
import {importWithRetry} from '../import-with-retry.js';

const API_BASE = process.env.MW_API_BASE || 'https://api.mistwarp.org/v1';

let authInvalidHandler = null;
let bannedHandler = null;

const platformApi = createPlatformApi({
    baseUrl: API_BASE,
    credentials: sharedCredentials,
    cacheStore: sessionStore,
    errors: {
        response: createApiError,
        network: createNetworkError,
        timeout: createTimeoutError
    },
    onSuccess: trackApiSuccess,
    onError: (error, {method, path}) => reportActionableError(error, {context: 'api', method, path})
});

platformApi.session.setEvents({
    onSignedIn: auth => setMinorAccount(auth.minor === true),
    onAuthInvalid: () => authInvalidHandler && authInvalidHandler(),
    onBanned: (message, redirectUrl) => bannedHandler && bannedHandler(message, redirectUrl)
});

const {session} = platformApi;

const setSessionProvider = provider => session.setProvider(provider);
const setRoturTokenGetter = getter => session.setRoturTokenGetter(getter);
const loadSession = () => session.load();
const storeSession = token => session.store(token);
const requestValidator = (roturToken, key) => session.requestValidator(roturToken, key);
const exchangeValidator = roturToken => session.exchangeValidator(roturToken);
const runExchange = roturToken => session.runExchange(roturToken);
const refreshSession = () => session.refresh();

const onAuthInvalid = handler => {
    authInvalidHandler = handler;
};

const onBanned = handler => {
    bannedHandler = handler;
};

const clearApiCache = (test = null) => platformApi.cache.invalidate(test);

const request = (path, {raw = false, ...options} = {}) => (raw ?
    platformApi.requestRaw(path, options) :
    platformApi.request(path, options));

const logout = () => platformApi.logout();

const uploadXhr = (path, form, onUploadProgress, signal) => platformApi.upload(path, form, onUploadProgress, signal);

let sessionReplacement = null;

const replaceSession = rejected => {
    const current = loadSession();
    if (rejected && current && current !== rejected) return Promise.resolve(current);
    if (!sessionReplacement) {
        storeSession(null);
        sessionReplacement = refreshSession().finally(() => {
            sessionReplacement = null;
        });
    }
    return sessionReplacement;
};

const uploadWithSessionRefresh = async (path, form, onUploadProgress, signal) => {
    const token = loadSession();
    try {
        return await uploadXhr(path, form, onUploadProgress, signal);
    } catch (e) {
        if (e.status !== 401 || !(await replaceSession(token))) throw e;
        return uploadXhr(path, form, onUploadProgress, signal);
    }
};

const createProject = payload => request('/projects', {method: 'POST', body: payload});

const getCustomExtensionUrls = project => {
    const urls = {...(project.extensionURLs || {})};
    for (const target of project.targets || []) {
        Object.assign(urls, (target && target.extensionURLs) || {});
    }
    return [...new Set(Object.values(urls).filter(url => typeof url === 'string' && !isGalleryExtensionUrl(url)))];
};

const hashExtensionUrl = async url => {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url)));
    return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
};

const extensionSourcesUrl = id => `${API_BASE}/projects/${encodeURIComponent(id)}/extensions/`;

const extensionSourceUrl = async (project, url) => {
    const params = new URLSearchParams();
    try {
        const key = new URL(project.projectJsonUrl).searchParams.get('k');
        if (key) params.set('k', key);
    } catch (e) {
        params.delete('k');
    }
    const query = params.toString();
    const hash = await hashExtensionUrl(url);
    const sourceUrl = `${extensionSourcesUrl(project.id)}${hash}/source`;
    return `${sourceUrl}${query ? `?${query}` : ''}`;
};

const checkProjectAssets = (id, assets) => request(`/projects/${id}/assets/check`, {method: 'POST', body: {assets}});

const describeExtensionUrl = url => {
    if (typeof url !== 'string') return {origin: 'unknown', label: ''};
    if (url.startsWith('data:')) return {origin: 'data', label: ''};
    if (url.startsWith('blob:')) return {origin: 'blob', label: ''};
    try {
        const parsed = new URL(url);
        const clean = `${parsed.origin}${parsed.pathname}`;
        return {
            origin: 'remote',
            label: clean.length > 140 ? `${clean.slice(0, 137)}...` : clean
        };
    } catch (e) {
        return {origin: 'unknown', label: ''};
    }
};

const createExtensionSourceError = (url, {status = 0, cause} = {}) => {
    const {origin, label} = describeExtensionUrl(url);
    let message;
    if (origin === 'remote' && label) {
        message = status ?
            `Could not load the custom extension at ${label} before saving (HTTP ${status}). ` +
                'Make sure the extension URL still works, or remove the extension from the project.' :
            `Could not load the custom extension at ${label} before saving. ` +
                'Make sure the extension URL is reachable and allows cross-origin requests, ' +
                'or remove the extension from the project.';
    } else {
        message = status ?
            `Could not read a custom extension before saving (HTTP ${status}). ` +
                'Try reloading or removing the extension before saving again.' :
            'Could not read a custom extension before saving. ' +
                'Try reloading or removing the extension before saving again.';
    }
    const error = new Error(message);
    error.code = 'extension_source_unavailable';
    error.friendly = true;
    error.extensionOrigin = origin;
    if (label) error.extensionUrl = label;
    if (status) error.httpStatus = status;
    if (cause) error.cause = cause;
    return error;
};

const loadJSZip = () => importWithRetry(() => import('@turbowarp/jszip')).then(module => module.default);

const fetchCustomExtensionSources = async urls => {
    const sources = {};
    await Promise.all(urls.map(async url => {
        let response;
        try {
            response = await fetch(url, {credentials: 'omit'});
        } catch (cause) {
            throw createExtensionSourceError(url, {cause});
        }
        if (!response.ok) throw createExtensionSourceError(url, {status: response.status});
        sources[url] = await response.text();
    }));
    return sources;
};

const collectExtensionSources = async sb3Blob => {
    const JSZip = await loadJSZip();
    const zip = await JSZip.loadAsync(sb3Blob);
    const projectFile = zip.file('project.json');
    if (!projectFile) throw new Error('Project has no project.json');
    const urls = getCustomExtensionUrls(JSON.parse(await projectFile.async('text')));
    return fetchCustomExtensionSources(urls);
};

const PROJECT_ASSET_NAME = /^[0-9a-f]{32}\.[0-9a-zA-Z]{1,5}$/;
const SPARSE_COMPRESSABLE = ['.json', '.svg', '.wav', '.ttf', '.otf'];

const prepareSparseProjectUpload = async (id, sb3Blob, {withExtensions = false, onStage} = {}) => {
    onStage?.('reading');
    const JSZip = await loadJSZip();
    const source = await JSZip.loadAsync(sb3Blob);
    const projectFile = source.file('project.json');
    if (!projectFile) throw new Error('Project has no project.json');
    const assetNames = Object.keys(source.files).filter(name => PROJECT_ASSET_NAME.test(name));
    onStage?.('checking');
    const checkPromise = assetNames.length ?
        checkProjectAssets(id, assetNames) :
        Promise.resolve({missing: [], limits: null});
    const rawProjectTextPromise = projectFile.async('text');
    const safeExtensionsPromise = withExtensions ?
        rawProjectTextPromise
            .then(rawText => fetchCustomExtensionSources(getCustomExtensionUrls(JSON.parse(rawText))))
            .then(value => ({ok: true, value}), error => ({ok: false, error})) :
        Promise.resolve({ok: true});
    const [{missing, limits}, rawProjectText] = await Promise.all([checkPromise, rawProjectTextPromise]);
    const missingSet = new Set(missing);
    const wanted = assetNames.filter(name => missingSet.has(name));
    const wavWanted = wanted.filter(name => name.endsWith('.wav'));
    const storedSizes = Object.fromEntries(
        assetNames.map(name => [name, Number(source.file(name)._data?.uncompressedSize) || 0])
    );

    if (wavWanted.length === 0) {
        const cleanedText = withoutSavedCloudId(rawProjectText);
        const projectJson = new TextEncoder().encode(cleanedText);
        if (wanted.length === assetNames.length && cleanedText === rawProjectText) {
            const tooLarge = uploadLimitError(cleanedText, storedSizes, wanted, limits);
            if (tooLarge) throw tooLarge;
            const extOutcome = await safeExtensionsPromise;
            if (!extOutcome.ok) throw extOutcome.error;
            const totalAssetBytes = Object.values(storedSizes).reduce((sum, size) => sum + size, 0);
            const sizeBytes = totalAssetBytes + projectJson.byteLength;
            return withExtensions ? {blob: sb3Blob, extensions: extOutcome.value, sizeBytes} : sb3Blob;
        }
        onStage?.('packing');
        const others = await Promise.all(wanted.map(async name => [name, await source.file(name).async('uint8array')]));
        const added = Object.fromEntries(others);
        const sizes = {...storedSizes, ...fileSizes(added)};
        const tooLarge = uploadLimitError(cleanedText, sizes, Object.keys(added), limits);
        if (tooLarge) throw tooLarge;
        const sparse = new JSZip();
        Object.entries({'project.json': projectJson, ...added}).forEach(([name, data]) => {
            sparse.file(name, data, {
                compression: SPARSE_COMPRESSABLE.some(ext => name.endsWith(ext)) ? 'DEFLATE' : 'STORE'
            });
        });
        const [blob, extOutcome] = await Promise.all([
            sparse.generateAsync({type: 'blob', mimeType: 'application/x.scratch.sb3'}),
            safeExtensionsPromise
        ]);
        if (!extOutcome.ok) throw extOutcome.error;
        const totalAssetBytes = Object.values(sizes).reduce((sum, size) => sum + size, 0);
        const sizeBytes = totalAssetBytes + projectJson.byteLength;
        return withExtensions ? {blob, extensions: extOutcome.value, sizeBytes} : blob;
    }

    onStage?.('packing');
    const {compressSb3Sounds} = await importWithRetry(() => import('../saved-sounds.js'));
    const {'project.json': savedJson, ...sounds} =
        await compressSb3Sounds(source, wavWanted);
    const cleanedText = withoutSavedCloudId(new TextDecoder().decode(savedJson));
    const projectJson = new TextEncoder().encode(cleanedText);
    const others = await Promise.all(wanted.filter(name => !name.endsWith('.wav'))
        .map(async name => [name, await source.file(name).async('uint8array')]));
    const added = {...sounds, ...Object.fromEntries(others)};
    const sizes = {...storedSizes, ...fileSizes(added)};
    const tooLarge = uploadLimitError(cleanedText, sizes, Object.keys(added), limits);
    if (tooLarge) throw tooLarge;
    const sparse = new JSZip();
    Object.entries({'project.json': projectJson, ...added}).forEach(([name, data]) => {
        sparse.file(name, data, {
            compression: SPARSE_COMPRESSABLE.some(ext => name.endsWith(ext)) ? 'DEFLATE' : 'STORE'
        });
    });
    const [blob, extOutcome] = await Promise.all([
        sparse.generateAsync({type: 'blob', mimeType: 'application/x.scratch.sb3'}),
        safeExtensionsPromise
    ]);
    if (!extOutcome.ok) throw extOutcome.error;
    const totalAssetBytes = Object.values(sizes).reduce((sum, size) => sum + size, 0);
    const sizeBytes = totalAssetBytes + projectJson.byteLength;
    return withExtensions ? {blob, extensions: extOutcome.value, sizeBytes} : blob;
};

const withSavedCloudServer = async (id, sb3Blob) => {
    const {project} = await request(`/projects/${id}`, {cache: false});
    if (!project?.projectJsonUrl) return sb3Blob;
    const saved = cloudServerOf((await cachedFetchJson(project.projectJsonUrl)).meta);
    const JSZip = await loadJSZip();
    const zip = await JSZip.loadAsync(sb3Blob);
    const projectFile = zip.file('project.json');
    if (!projectFile) return sb3Blob;
    const projectJson = JSON.parse(await projectFile.async('text'));
    if (cloudServerOf(projectJson.meta) === saved) return sb3Blob;
    projectJson.meta = metaWithCloudServer(projectJson.meta, saved);
    zip.file('project.json', JSON.stringify(projectJson));
    return zip.generateAsync({
        type: 'blob', mimeType: 'application/x.scratch.sb3', compression: 'DEFLATE'
    });
};

const uploadProject = async (id, projectBlob, thumbnailBlob, onUploadProgress, {
    workspace,
    git,
    expectedHead,
    expectedEdited,
    expectedRevision,
    replaceHistory = false,
    replaceApproval,
    pullId,
    mergeSourceBranch,
    mergeTargetBranch,
    mergeSourceHead,
    mergeTargetHead,
    syncHead,
    restoreCommit,
    restoreMessage,
    mergeTree,
    extensions
} = {}) => {
    const sb3Blob = mergeTree || restoreCommit ? await withSavedCloudServer(id, projectBlob) : projectBlob;
    const form = new FormData();
    form.append('project', sb3Blob, 'project.sb3');
    form.append('extensions', JSON.stringify(
        typeof extensions === 'undefined' ? await collectExtensionSources(sb3Blob) : extensions
    ));
    if (workspace) form.append('workspace', workspace, 'project.mwp');
    if (git) form.append('git', JSON.stringify(git));
    if (expectedHead) form.append('expectedHead', expectedHead);
    if (expectedRevision) form.append('expectedRevision', expectedRevision);
    if (replaceHistory) form.append('replaceHistory', 'true');
    if (replaceApproval) form.append('replaceApproval', replaceApproval);
    if (typeof expectedEdited === 'number') form.append('expectedEdited', String(expectedEdited));
    if (pullId) form.append('pullId', String(pullId));
    if (mergeSourceBranch) form.append('mergeSourceBranch', mergeSourceBranch);
    if (mergeTargetBranch) form.append('mergeTargetBranch', mergeTargetBranch);
    if (mergeSourceHead) form.append('mergeSourceHead', mergeSourceHead);
    if (mergeTargetHead) form.append('mergeTargetHead', mergeTargetHead);
    if (syncHead) form.append('syncHead', syncHead);
    if (restoreCommit) form.append('restoreCommit', restoreCommit);
    if (restoreMessage) form.append('restoreMessage', restoreMessage);
    if (mergeTree) form.append('mergeTree', mergeTree, 'merged-tree.zip');
    if (thumbnailBlob) {
        form.append('thumbnail', thumbnailBlob, 'thumb.png');
    }
    try {
        return await uploadProjectForm({request: platformApi.request, upload: uploadWithSessionRefresh},
            id, form, onUploadProgress);
    } finally {
        clearApiCache();
        clearContentCache();
    }
};

const fetchWorkspace = async url => {
    const path = String(url)
        .replace(/^https?:\/\/[^/]+\/(?:v1|api)/, '')
        .replace(/^\/(?:v1|api)/, '');
    const response = await request(path, {raw: true, cache: false});
    if (!response.ok) throw new Error(`Could not load MistWarp history (${response.status})`);
    return response.blob();
};

const bootstrapProjectHistory = (id, {workspace, git, expectedRevision} = {}) => {
    const form = new FormData();
    if (workspace) form.append('workspace', workspace, 'project.mwp');
    if (git) form.append('git', JSON.stringify(git));
    if (expectedRevision) form.append('expectedRevision', expectedRevision);
    return uploadXhr(`/projects/${id}/history/bootstrap`, form);
};


const updateProject = (id, patch) => request(`/projects/${id}`, {method: 'PUT', body: patch});
const publishProject = async (id, aiDisclosure = null) => {
    if (aiDisclosure) await updateProject(id, {aiDisclosure});
    return request(`/projects/${id}/publish`, {method: 'POST'});
};

const getProject = (id, {cache = true} = {}) => request(`/projects/${id}`, {cache});

const getRandomProject = exclude => request(
    exclude ? `/projects/random?exclude=${encodeURIComponent(exclude)}` : '/projects/random',
    {cache: false}
);

const getPerks = () => request('/perks');

const getEditorProject = id => request(`/projects/${id}/editor`, {cache: false});

const projectDataLocation = value => {
    try {
        const parsed = new URL(String(value || ''));
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
        return `${parsed.origin}${parsed.pathname}`;
    } catch (e) {
        return '';
    }
};

const getServerTrustedExtensions = async (id, projectJsonUrl) => {
    const loading = projectDataLocation(projectJsonUrl);
    if (!id || !loading) return [];
    const params = new URLSearchParams();
    const key = new URL(projectJsonUrl).searchParams.get('k');
    if (key) params.set('k', key);
    const query = params.toString();
    try {
        const path = `/projects/${encodeURIComponent(id)}/trusted-extensions${query ? `?${query}` : ''}`;
        const result = await request(path, {cache: false, timeoutMs: 5000});
        const served = Array.isArray(result && result.jsonUrls) ? result.jsonUrls.map(projectDataLocation) : [];
        if (!served.includes(loading)) return [];
        return Array.isArray(result.trustedExtensions) ? result.trustedExtensions : [];
    } catch (e) {
        return [];
    }
};

const getProjectCommits = (id, projectJsonUrl = '') => {
    const params = new URLSearchParams();
    try {
        const key = new URL(projectJsonUrl).searchParams.get('k');
        if (key) params.set('k', key);
    } catch (e) {
        // Public projects and relative URLs do not need an access key.
    }
    const query = params.toString();
    return request(`/projects/${id}/commits${query ? `?${query}` : ''}`);
};

const remixProject = (id, setup) => request(`/projects/${id}/remix`, {method: 'POST', body: setup});

const deleteProject = id => request(`/projects/${id}`, {method: 'DELETE'});

export {
    setSessionProvider,
    uploadXhr,
    loadSession,
    refreshSession,
    storeSession,
    exchangeValidator,
    requestValidator,
    runExchange,
    setRoturTokenGetter,
    onAuthInvalid,
    onBanned,
    logout,
    createProject,
    uploadProject,
    publishProject,
    updateProject,
    checkProjectAssets,
    getProject,
    getPerks,
    getEditorProject,
    getServerTrustedExtensions,
    getProjectCommits,
    getRandomProject,
    remixProject,
    deleteProject,
    request,
    getCustomExtensionUrls,
    collectExtensionSources,
    prepareSparseProjectUpload,
    hashExtensionUrl,
    extensionSourceUrl,
    extensionSourcesUrl,
    fetchWorkspace,
    bootstrapProjectHistory,
    clearApiCache,
    friendlyError,
    staleCacheTest
};
