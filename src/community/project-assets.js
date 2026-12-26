import {cachedFetchBuffer, isContentAddressedFile} from '../lib/community/cached-fetch.js';
import {fetchPlayerFile} from '../modules/player-sounds';

const PARALLEL = 8;

const fileOf = asset => {
    if (!asset) return '';
    return String(asset.md5ext || `${asset.assetId}.${asset.dataFormat}`);
};

export const projectAssetFiles = buffer => {
    let project;
    try {
        project = JSON.parse(new TextDecoder().decode(buffer));
    } catch {
        return [];
    }
    const targets = Array.isArray(project && project.targets) ? project.targets : [];
    const files = targets.flatMap(target => [...(target.costumes || []), ...(target.sounds || [])].map(fileOf));
    return [...new Set(files)].filter(isContentAddressedFile);
};

export const warmProjectAssets = (buffer, base, playerSounds) => {
    const files = base ? projectAssetFiles(buffer) : [];
    const waiting = [...files];
    const work = async () => {
        while (waiting.length) {
            const file = waiting.shift();
            await fetchPlayerFile(playerSounds, file, name => (
                cachedFetchBuffer(`${base.replace(/\/+$/, '')}/${name}`, {immutable: true})
            )).catch(() => null);
        }
    };
    return {
        done: Promise.all(Array.from({length: Math.min(PARALLEL, files.length)}, work)),
        stop: () => {
            waiting.length = 0;
        }
    };
};
