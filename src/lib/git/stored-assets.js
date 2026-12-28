import JSZip from '@turbowarp/jszip';
import {deflate} from 'pako';
import {git, objectPath} from './browser-git.js';

const LIST_PATH = '.git/mistwarp-assets.json';
const ASSET_NAME = /^[0-9a-f]{32}\.[a-z0-9]{1,8}$/;
const SMALLEST = 512;
const known = new Map();

const toBytes = data => {
    if (typeof data === 'string') return new TextEncoder().encode(data);
    return data instanceof Uint8Array ? data : new Uint8Array(data);
};

const wrapBlob = bytes => {
    const header = new TextEncoder().encode(`blob ${bytes.length}\0`);
    const wrapped = new Uint8Array(header.length + bytes.length);
    wrapped.set(header);
    wrapped.set(bytes, header.length);
    return wrapped;
};

const blobOid = async bytes => {
    if (!globalThis.crypto?.subtle) return (await git.hashBlob({object: bytes})).oid;
    const digest = await crypto.subtle.digest('SHA-1', wrapBlob(bytes));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
};

const pathsByAsset = paths => {
    const grouped = new Map();
    for (const [path, asset] of paths) grouped.set(asset, [...grouped.get(asset) || [], path]);
    return grouped;
};

const findStoredAssets = async (files, objects, paths = new Map()) => {
    const found = new Map();
    if (!objects.size && !paths.size) return found;
    const copies = pathsByAsset(paths);
    for (const [asset, data] of Object.entries(files)) {
        if (!ASSET_NAME.test(asset) || !data) continue;
        if (!known.has(asset)) {
            const bytes = toBytes(data);
            known.set(asset, {oid: await blobOid(bytes), size: bytes.length});
        }
        const {oid, size} = known.get(asset);
        const object = size >= SMALLEST && objects.has(oid);
        const copiedTo = copies.get(asset) || [];
        const same = found.get(oid);
        if (same) same.paths.push(...copiedTo);
        else if (object || copiedTo.length) found.set(oid, {asset, oid, size, object, paths: [...copiedTo]});
    }
    return found;
};

const listStoredAssets = (zip, leftOut) => {
    if (leftOut.size) zip.file(LIST_PATH, JSON.stringify({version: 1, files: Array.from(leftOut.values())}));
};

const addStoredAssets = async (blob, files, leftOut) => {
    const zip = await JSZip.loadAsync(blob);
    zip.remove(LIST_PATH);
    for (const {asset, oid, object, paths} of leftOut.values()) {
        const bytes = toBytes(files[asset]);
        if (object) zip.file(objectPath(oid), deflate(wrapBlob(bytes)), {compression: 'STORE'});
        for (const path of paths) zip.file(path, bytes);
    }
    return zip.generateAsync({type: 'blob', mimeType: blob.type, compression: 'DEFLATE'});
};

export {addStoredAssets, findStoredAssets, listStoredAssets};
