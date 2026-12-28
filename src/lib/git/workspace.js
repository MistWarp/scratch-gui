import LightningFS from '@isomorphic-git/lightning-fs';

import {GIT_DATABASE} from '../../modules/project-data';
import {checkHistoryPaths, createPause, createTurns, isHistoryFolder} from '../../modules/project-file';
import {local, session} from '../../modules/storage';
import {REPO_DIR} from './repo.js';

const FS_NAME = GIT_DATABASE;

let fsSingleton = null;

const pathJoin = (...parts) => parts
    .filter(Boolean)
    .join('/')
    .replace(/\/+/g, '/')
    .replace(/\/\//g, '/');

const exists = async (pfs, filePath) => {
    if (!pfs || typeof pfs.stat !== 'function') {
        throw new Error('Invalid filesystem object');
    }
    if (!filePath || typeof filePath !== 'string') {
        throw new Error('Invalid file path');
    }

    try {
        await pfs.stat(filePath);
        return true;
    } catch (e) {
        if (e.code === 'ENOENT') return false;
        throw e;
    }
};

const ensureDir = async (pfs, dirPath) => {
    if (!pfs || typeof pfs.mkdir !== 'function') {
        throw new Error('Invalid filesystem object');
    }
    if (!dirPath || typeof dirPath !== 'string') {
        throw new Error('Invalid directory path');
    }

    try {
        await pfs.mkdir(dirPath);
    } catch (e) {
        if (e.code !== 'EEXIST') {
            throw e;
        }
    }
};

const removeRecursive = async (pfs, filePath) => {
    let stat;
    try {
        stat = await pfs.stat(filePath);
    } catch (error) {
        if (error.code === 'ENOENT') return;
        throw error;
    }
    if (stat.isDirectory()) {
        const entries = await pfs.readdir(filePath);
        await Promise.all(entries.map(entry => removeRecursive(pfs, `${filePath}/${entry}`)));
        await pfs.rmdir(filePath);
    } else {
        await pfs.unlink(filePath);
    }
};

const ensureParentDir = async (pfs, filePath) => {
    const parts = filePath.split('/').filter(Boolean);
    parts.pop();
    let current = '';
    for (const part of parts) {
        current = current ? `${current}/${part}` : `/${part}`;
        await ensureDir(pfs, current);
    }
};

const listFilesRecursive = async (pfs, rootDir, skipDir = null) => {
    const out = [];
    const walk = async currentDir => {
        const entries = await pfs.readdir(currentDir);
        for (const entry of entries) {
            const full = `${currentDir}/${entry}`;
            if (full === skipDir) continue;
            const stat = await pfs.stat(full);
            if (stat.isDirectory()) {
                await walk(full);
            } else {
                out.push(full);
            }
        }
    };
    await walk(rootDir);
    return out;
};

const WORKSPACE_LOCK = 'mw:git-workspace:';
const WORKSPACE_SESSION_KEY = 'mw:git-workspace';
const ORPHAN_KEY = 'mw:git-orphan:';
const ORPHAN_GRACE_MS = 60 * 1000;

const hasLocks = () => typeof navigator !== 'undefined' && Boolean(navigator.locks);

const claimWorkspace = name => new Promise(resolve => {
    if (!hasLocks()) return resolve(false);
    navigator.locks.request(`${WORKSPACE_LOCK}${name}`, {ifAvailable: true}, lock => {
        if (lock) {
            if (!local.remove(`${ORPHAN_KEY}${name}`)) {
                console.warn('Could not clear orphan mark for project history');
            }
        }
        resolve(Boolean(lock));
        return lock && new Promise(() => {});
    }).catch(() => resolve(false));
});

const readStoredWorkspace = () => session.readString(WORKSPACE_SESSION_KEY) || FS_NAME;

const storedWorkspace = readStoredWorkspace();
const storedWorkspaceClaim = storedWorkspace === FS_NAME ? Promise.resolve(false) : claimWorkspace(storedWorkspace);

const deleteDatabase = name => new Promise(resolve => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = request.onerror = request.onblocked = resolve;
});

const deleteOrphanWorkspaces = async current => {
    if (!hasLocks() || typeof indexedDB === 'undefined' || !indexedDB.databases) return;
    const names = new Set((await indexedDB.databases())
        .map(({name}) => name.replace(/_lock$/, ''))
        .filter(name => name.startsWith(`${FS_NAME}-`) && name !== current));
    for (const name of names) {
        await navigator.locks.request(`${WORKSPACE_LOCK}${name}`, {ifAvailable: true}, async lock => {
            if (!lock) return;
            const key = `${ORPHAN_KEY}${name}`;
            const seen = Number(local.readString(key));
            if (!seen) {
                local.writeString(key, String(Date.now()));
            } else if (Date.now() - seen >= ORPHAN_GRACE_MS) {
                await Promise.all([deleteDatabase(name), deleteDatabase(`${name}_lock`)]);
                local.remove(key);
            }
        });
    }
};

const PACK_PATH = /\/objects\/pack(?:\/|$)/;
const LOOSE_OBJECT = /\/objects\/[0-9a-f]{2}\/[0-9a-f]{38}$/;

const MAX_HEAD_BYTES = 64 * 1024;
const branchOfHead = head => /^ref:\s*refs\/heads\/(\S+)/.exec(head)?.[1];

const repairHistory = async (raw, dir) => {
    const head = await raw.readFile(`${dir}/.git/HEAD`, 'utf8').catch(() => '');
    const backend = raw._backend;
    const find = path => path.split('/').filter(Boolean)
        .reduce((folder, name) => folder?.get(name), backend?._cache?._root?.get('/'));
    const root = find(`${dir}/.git`);
    if (!root) return;
    const branches = [];
    let repaired = false;
    const visit = (folder, path) => {
        for (const [name, item] of folder) {
            if (typeof name !== 'string') continue;
            const itemPath = `${path}/${name}`;
            const stat = item.get(0);
            if (stat.type === 'file' && isHistoryFolder(itemPath)) {
                stat.type = 'dir';
                repaired = true;
            }
            if (stat.type === 'file' && itemPath.startsWith('.git/refs/heads/')) branches.push(itemPath);
            if (item.size > 1) visit(item, itemPath);
        }
    };
    visit(root, '.git');
    const moved = checkHistoryPaths(branches, branchOfHead(head));
    for (const [path, name] of moved) {
        const oid = await raw.readFile(`${dir}/${path}`).catch(() => null);
        if (oid) await raw.writeFile(`${dir}/${name}`, oid);
        else moved.delete(path);
    }
    for (const path of moved.keys()) {
        const item = find(`${dir}/${path}`);
        if (item.size > 1) item.get(0).type = 'dir';
        else find(`${dir}/${path.slice(0, path.lastIndexOf('/'))}`).delete(path.slice(path.lastIndexOf('/') + 1));
    }
    if (repaired || moved.size) backend.saveSuperblock();
};

const reportRepair = error => console.warn('Could not check the project history', error);

const getFs = () => {
    if (!fsSingleton) {
        const next = new LightningFS();
        const ready = (async () => {
            const previousName = storedWorkspace;
            const reused = await storedWorkspaceClaim;
            const name = reused ? previousName : `${FS_NAME}-${Date.now()}-${Math.random().toString(36)
                .slice(2)}`;
            if (!reused) await claimWorkspace(name);
            const raw = new LightningFS(name, {defer: true}).promises;
            if (reused) {
                await repairHistory(raw, REPO_DIR).catch(reportRepair);
            } else {
                const source = new LightningFS(previousName, {defer: true}).promises;
                let found = false;
                try {
                    await source.stat(REPO_DIR);
                    found = true;
                } catch (error) {
                    if (error.code !== 'ENOENT') throw error;
                }
                if (found) {
                    await repairHistory(source, REPO_DIR).catch(reportRepair);
                    for (const path of await listFilesRecursive(source, REPO_DIR)) {
                        const data = await source.readFile(path);
                        if (!data) continue;
                        await ensureParentDir(raw, path);
                        await raw.writeFile(path, data);
                    }
                }
                session.writeString(WORKSPACE_SESSION_KEY, name);
            }
            deleteOrphanWorkspaces(name).catch(() => {});
            return raw;
        })();
        ready.catch(() => {});
        const pause = createPause();
        const packReads = new Set();
        const takeTurn = createTurns(packReads);
        const run = async (property, args) => (await ready)[property](...args);
        const checkFolder = async path => {
            const folder = path.slice(0, path.lastIndexOf('/'));
            const stat = folder && await run('stat', [folder]).catch(() => null);
            if (stat && !stat.isDirectory()) {
                throw Object.assign(new Error(`ENOTDIR: ${folder} is a file`), {code: 'ENOTDIR'});
            }
        };
        const readPack = async (property, args) => {
            const reading = run(property, args);
            packReads.add(reading);
            try {
                return await reading;
            } finally {
                packReads.delete(reading);
            }
        };
        const readLooseObject = async args => {
            let data = null;
            try {
                data = await run('readFile', args);
            } finally {
                if (!data) await takeTurn();
            }
            return data;
        };
        next.promises = new Proxy(next.promises, {
            get: (target, property) => (typeof target[property] === 'function' ?
                async (...args) => {
                    if (property === 'writeFile' || property === 'mkdir') await checkFolder(args[0]);
                    if (PACK_PATH.test(args[0])) return readPack(property, args);
                    await pause();
                    return property === 'readFile' && LOOSE_OBJECT.test(args[0]) ?
                        readLooseObject(args) : run(property, args);
                } :
                target[property])
        });
        fsSingleton = next;
    }
    return fsSingleton;
};

const repoExists = (dir = REPO_DIR) => {
    const fs = getFs();
    const pfs = fs.promises;
    return exists(pfs, pathJoin(dir, '.git'));
};

const deleteRepo = async () => {
    const fs = getFs();
    const pfs = fs.promises;
    let found;
    try {
        found = await exists(pfs, REPO_DIR);
    } catch (error) {
        console.warn('Project history storage is unavailable', error);
        return;
    }
    if (!found) return;
    await removeRecursive(pfs, REPO_DIR);
};

const createRepoBackup = async () => {
    const pfs = getFs().promises;
    const files = new Map();
    if (await exists(pfs, REPO_DIR)) {
        for (const path of await listFilesRecursive(pfs, REPO_DIR)) {
            files.set(path, new Uint8Array(await pfs.readFile(path)));
        }
    }
    return async () => {
        await deleteRepo();
        for (const [path, data] of files) {
            await ensureParentDir(pfs, path);
            await pfs.writeFile(path, data);
        }
    };
};

export {
    MAX_HEAD_BYTES,
    branchOfHead,
    createRepoBackup,
    deleteRepo,
    ensureDir,
    ensureParentDir,
    exists,
    getFs,
    listFilesRecursive,
    pathJoin,
    removeRecursive,
    repoExists
};
