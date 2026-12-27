import {useEffect} from 'react';
import {
    cachedFetchBuffer, fetchWithoutKeeping, isContentAddressedFile, preloadContent
} from '../../../lib/community/cached-fetch.js';
import {isBlockedProjectStorageKey} from './embed-helpers.js';
import {createProjectStorage} from '../../embed-storage.js';
import {answerPlayer, createProjectDataStore} from '../../../modules/project-data';
import {warmProjectAssets} from '../../project-assets.js';
import {extensionSourcesUrl} from '../../../lib/community/api.js';
import {privateFileAddress, withoutViewKey} from '../../../modules/player-frame';
import {fetchPlayerFile, readPlayerSounds} from '../../../modules/player-sounds';

const parseUrl = url => {
    if (typeof url !== 'string' || !url) return null;
    try {
        return new URL(url);
    } catch (e) {
        return null;
    }
};

// Serves the project file and its assets to the player frame from this page's cache.
export const useEmbedFetchBridge = (project, stageFrame, {keepsFiles = true} = {}) => {
    const projectJsonUrl = project && project.projectJsonUrl;
    const assetsBase = project && (project.assetsMirrorBase || project.assetsBase);
    useEffect(() => {
        if (!projectJsonUrl || !keepsFiles) return;
        const playerSounds = readPlayerSounds(project.playerSounds);
        let warming = null;
        let left = false;
        preloadContent(projectJsonUrl)
            .then(buffer => {
                if (!left && buffer) warming = warmProjectAssets(buffer, assetsBase, playerSounds);
            })
            .catch(() => null);
        return () => {
            left = true;
            if (warming) warming.stop();
        };
    }, [projectJsonUrl, assetsBase, keepsFiles]);
    useEffect(() => {
        if (!project || !project.projectJsonUrl) return;
        const playerSounds = readPlayerSounds(project.playerSounds);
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
        const played = {
            projectJsonUrl: project.projectJsonUrl,
            extensionSources: project.id ? extensionSourcesUrl(project.id) : null
        };
        const realAddress = url => privateFileAddress(url, played) || (isAsset(url) ? url : null);
        const fetchUrl = url => (
            keepsFiles ? cachedFetchBuffer(url, {immutable: isImmutableAsset(url)}) : fetchWithoutKeeping(url)
        );
        const onMessage = event => {
            const frame = stageFrame.current;
            if (!frame || event.source !== frame.contentWindow) return;
            const data = event.data;
            if (!data) return;
            if (data.type === 'mw:embed-ready') {
                fetchUrl(project.projectJsonUrl)
                    .then(buffer => {
                        try {
                            const copy = buffer.slice(0);
                            event.source.postMessage({
                                type: 'mw:preload-resource',
                                url: withoutViewKey(project.projectJsonUrl),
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
            const address = realAddress(data.url);
            if (!address) {
                reply({type: 'mw:fetch-result', id: data.id});
                return;
            }
            const file = assetFile(address);
            fetchPlayerFile(playerSounds, file, name => (
                fetchUrl(name === file ? address : new URL(name, address).href)
            ))
                .then(buffer => {
                    const copy = buffer.slice(0);
                    reply({type: 'mw:fetch-result', id: data.id, buffer: copy}, [copy]);
                })
                .catch(() => reply({type: 'mw:fetch-result', id: data.id}));
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [project, keepsFiles]);
};

// Keeps the sandboxed player's saved data in this page's storage, under a prefix for the project.
export const useEmbedStorageBridge = (project, stageFrame) => {
    useEffect(() => {
        if (!project || !project.id) return;
        const projectId = String(project.id);
        const storage = createProjectStorage(projectId);
        const databases = createProjectDataStore(projectId);
        const onMessage = event => {
            const frame = stageFrame.current;
            if (!frame || event.source !== frame.contentWindow) return;
            const data = event.data;
            if (!data || typeof data.type !== 'string') return;
            if (data.storageProject && String(data.storageProject) !== projectId) return;
            if (data.type.startsWith('mw:data-')) {
                answerPlayer(databases, data, message => event.source.postMessage(message, '*'))
                    .catch(() => null);
                return;
            }
            if (data.type === 'mw:storage-clear') {
                storage.clear();
                return;
            }
            if (data.type !== 'mw:storage-set' && data.type !== 'mw:storage-remove') return;
            const key = typeof data.key === 'string' ? data.key : '';
            if (!key) return;
            if (isBlockedProjectStorageKey(key)) return;
            if (data.type === 'mw:storage-set') {
                if (!Object.prototype.hasOwnProperty.call(data, 'value')) return;
                storage.set(key, String(data.value));
                return;
            }
            storage.remove(key);
        };
        window.addEventListener('message', onMessage);
        window.addEventListener('storage', storage.refresh);
        return () => {
            window.removeEventListener('message', onMessage);
            window.removeEventListener('storage', storage.refresh);
        };
    }, [project && project.id]);
};
