import git from 'isomorphic-git';
import {readSourceId} from '../../modules/sound-compression';

const SOUND_FILE = /\.(ogg|wav)$/i;

const listHeadSounds = async (fs, dir) => {
    const files = [];
    await git.walk({
        fs,
        dir,
        trees: [git.TREE({ref: 'HEAD'})],
        map: async (path, [entry]) => {
            if (!entry || await entry.type() === 'tree') return path;
            const match = SOUND_FILE.exec(path);
            if (match) files.push({format: match[1].toLowerCase(), oid: await entry.oid()});
            return path;
        }
    });
    return files;
};

const readHeadSounds = async (fs, dir) => {
    const stored = new Set();
    const opusBySource = new Map();
    for (const {format, oid} of await listHeadSounds(fs, dir)) {
        if (format === 'wav') {
            stored.add(oid);
            continue;
        }
        const {blob} = await git.readBlob({fs, dir, oid});
        const source = readSourceId(blob);
        if (source) opusBySource.set(source, oid);
    }
    return {stored, opusBySource};
};

const createHistorySounds = ({getFs, dir}) => {
    let head = null;
    return async ({assetId, data}) => {
        const fs = getFs();
        let oid;
        try {
            oid = await git.resolveRef({fs, dir, ref: 'HEAD'});
        } catch {
            return null;
        }
        if (head?.oid !== oid) {
            head = {
                oid,
                absent: new Set(),
                sounds: readHeadSounds(fs, dir).catch(error => {
                    head = null;
                    throw error;
                })
            };
        }
        const {absent, sounds} = head;
        if (absent.has(assetId)) return null;
        const {stored, opusBySource} = await sounds;
        const opusOid = opusBySource.get(assetId);
        if (opusOid) return {opus: new Uint8Array((await git.readBlob({fs, dir, oid: opusOid})).blob)};
        if (stored.size && stored.has((await git.hashBlob({object: data})).oid)) return {stored: true};
        absent.add(assetId);
        return null;
    };
};

export {createHistorySounds};
