import {useEffect} from 'react';
import {cachedFetchBuffer, isContentAddressedFile, preloadContent} from '../../../lib/community/cached-fetch.js';
import {clearProjectStorage, EMBED_STORAGE_PREFIX, isBlockedProjectStorageKey} from './embed-helpers.js';
import {warmProjectAssets} from '../../project-assets.js';
import {local} from '../../../modules/storage';

const parseUrl = url => {
    if (typeof url !== 'string' || !url) return null;
    try {
        return new URL(url);
    } catch (e) {
        return null;
    }
};

// Serves the project file and its assets to the player frame from this page's cache.
export const useEmbedFetchBridge = (project, stageFrame) => {
    const projectJsonUrl = project && project.projectJsonUrl;
    const assetsBase = project && (project.assetsMirrorBase || project.assetsBase);
    useEffect(() => {
        if (!projectJsonUrl) return;
        let warming = null;
        let left = false;
        preloadContent(projectJsonUrl)
            .then(buffer => {
                if (!left && buffer) warming = warmProjectAssets(buffer, assetsBase);
            })
            .catch(() => null);
        return () => {
            left = true;
            if (warming) warming.stop();
        };
    }, [projectJsonUrl, assetsBase]);
    useEffect(() => {
        if (!project || !project.projectJsonUrl) return;
        const assetBases = [project.assetsBase, project.assetsMirrorBase]
            .map(parseUrl)
            .filter(Boolean)
            .map(base => ({origin: base.origin, path: `${base.pathname.replace(/\/+$/, '')}/`}));
        const assetFile = url => {
            const parsed = parseUrl(url);
            if (!parsed) return null;
            const file = parsed.pathname.split('/').pop();
            const inBase = assetBases.some(base => parsed.origin === base.origin &&
                parsed.pathname === `${base.path}${file}`);
            return inBase && file ? file : null;
        };
        const isAsset = url => assetFile(url) !== null;
        const isImmutableAsset = url => {
            const file = assetFile(url);
            return Boolean(file) && !parseUrl(url).search && isContentAddressedFile(file);
        };
        const allowed = url => typeof url === 'string' && (url === project.projectJsonUrl || isAsset(url));
        const onMessage = event => {
            const frame = stageFrame.current;
            if (!frame || event.source !== frame.contentWindow) return;
            const data = event.data;
            if (!data) return;
            if (data.type === 'mw:embed-ready') {
                cachedFetchBuffer(project.projectJsonUrl)
                    .then(buffer => {
                        try {
                            const copy = buffer.slice(0);
                            event.source.postMessage({
                                type: 'mw:preload-resource',
                                url: project.projectJsonUrl,
                                buffer: copy
                            }, '*', [copy]);
                        } catch (e) {
                            // ignore
                        }
                    })
                    .catch(() => null);
                return;
            }
            if (data.type !== 'mw:fetch') return;
            const reply = (message, transfer) => {
                try {
                    event.source.postMessage(message, '*', transfer);
                } catch (e) {
                    // ignore
                }
            };
            if (!allowed(data.url)) {
                reply({type: 'mw:fetch-result', id: data.id});
                return;
            }
            cachedFetchBuffer(data.url, {immutable: isImmutableAsset(data.url)})
                .then(buffer => {
                    const copy = buffer.slice(0);
                    reply({type: 'mw:fetch-result', id: data.id, buffer: copy}, [copy]);
                })
                .catch(() => reply({type: 'mw:fetch-result', id: data.id}));
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [project]);
};

// Keeps the sandboxed player's saved data in this page's storage, under a prefix for the project.
export const useEmbedStorageBridge = (project, stageFrame) => {
    useEffect(() => {
        if (!project || !project.id) return;
        const projectId = String(project.id);
        const onMessage = event => {
            const frame = stageFrame.current;
            if (!frame || event.source !== frame.contentWindow) return;
            const data = event.data;
            if (!data || typeof data.type !== 'string') return;
            if (data.storageProject && String(data.storageProject) !== projectId) return;
            if (data.type === 'mw:storage-clear') {
                clearProjectStorage(projectId);
                return;
            }
            if (data.type !== 'mw:storage-set' && data.type !== 'mw:storage-remove') return;
            const key = typeof data.key === 'string' ? data.key : '';
            if (!key) return;
            if (isBlockedProjectStorageKey(key)) return;
            const storageKey = `${EMBED_STORAGE_PREFIX}${projectId}:${key}`;
            if (data.type === 'mw:storage-set') {
                if (!Object.prototype.hasOwnProperty.call(data, 'value')) return;
                local.writeString(storageKey, String(data.value));
                return;
            }
            local.remove(storageKey);
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [project && project.id]);
};
