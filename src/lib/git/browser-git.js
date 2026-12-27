import LightningFS from '@isomorphic-git/lightning-fs';
import http from 'isomorphic-git/http/web';
import git, {Errors} from 'isomorphic-git';
import JSZip from '@turbowarp/jszip';
import {deflate} from 'pako';


import {
    notExactError,
    writeProjectToFractchTree,
    buildSb3FromFractchTree
} from './fractch-tree.js';
import {
    ROTUR_GIT_SYNC_AVAILABLE,
    getCommit,
    getTree,
    getBlob,
    listCommits,
    listBranches as listRemoteBranches,
    parseRepoUrl
} from '../rotur/git-api.js';
import {isStudentSession} from '../rotur/student-flag.js';
import {
    availableBranchName, mergeProjectBranches, validBranchName, withHistoryWorkspace
} from '../../modules/project-history';
import {GIT_DATABASE} from '../../modules/project-data';
import {
    MAX_MWP_UNCOMPRESSED_BYTES, NO_LIMITS, checkBranchCount, checkHistoryPaths, createHistoryCheck,
    createHistoryMeasure, createPause, createTurns, isHistoryFolder, isTooLarge, listPackedObjects, openAnySize,
    readEntry, reportDamagedHistory
} from '../../modules/project-file';
import {keepingCloudIdentity} from '../../modules/cloud-server';
import {projectSession} from '../../modules/project-session';
import {getSavedProjectFiles, recallSounds} from '../saved-sounds.js';
import {refreshProject} from '../locked-editor.js';
import {createHistorySounds} from './history-sounds.js';
import {local, session} from '../../modules/storage';

const FS_NAME = GIT_DATABASE;
const REPO_DIR = '/repo';
const SNAPSHOT_FILE = 'project.sb3';
// Folder used to carry the whole git repo (fractch working tree + .git) inside a
// saved .sb3 zip, alongside the normal top-level project.json/assets.
const GIT_EMBED_DIR = '.mistwarp-git';
const MAX_EMBEDDED_BYTES = 1024 * 1024 * 1024;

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

const projectStatusMatrix = (fs, dir, files) => {
    const promises = Object.create(fs.promises);
    promises.lstat = async path => {
        const stat = await fs.promises.lstat(path);
        if (stat.isFile() && !path.startsWith(`${dir}/.git/`)) {
            return Object.assign(Object.create(stat), {mtimeSeconds: -1, mtimeNanoseconds: 0});
        }
        return stat;
    };
    if (files) {
        promises.readFile = (path, options) => {
            const data = path?.startsWith(`${dir}/`) && files.get(path.slice(dir.length + 1));
            return data ? Promise.resolve(data) : fs.promises.readFile(path, options);
        };
    }
    return git.statusMatrix({fs: {promises}, dir, refresh: false});
};

const stageAll = async (fs, dir, {onProgress, files} = {}) => {
    if (!fs || !dir || typeof dir !== 'string') {
        throw new Error('Invalid filesystem or directory');
    }

    if (typeof onProgress === 'function') {
        onProgress({phase: 'status', message: 'Computing file status…', completed: 0, total: 1});
    }

    const matrix = await projectStatusMatrix(fs, dir, files);
    const rows = matrix.filter(row => row && row[0] !== '.gitignore' &&
        !(row[1] === 1 && row[2] === 1 && row[3] === 1));
    const total = Math.max(1, rows.length);
    let completed = 0;
    let lastReport = 0;

    const report = () => {
        if (typeof onProgress !== 'function') return;
        const now = Date.now();
        if (now - lastReport < 100 && completed < total) return;
        lastReport = now;
        onProgress({
            phase: 'stage',
            message: 'Staging files…',
            completed,
            total
        });
    };

    report();

    // Process files in batches to avoid overwhelming the system
    const batchSize = 10;
    for (let i = 0; i < rows.length; i += batchSize) {
        const batch = rows.slice(i, i + batchSize);
        const results = await Promise.allSettled(batch.map(async row => {
            if (!row || row.length < 3) return;

            const [filepath, head, workdir] = row;
            if (!filepath) return;

            if (workdir === 0) {
                if (head !== 0 || row[3] !== 0) await git.remove({fs, dir, filepath});
            } else {
                await git.add({fs, dir, filepath});
            }
            report();
        }));
        const failed = results.find(result => result.status === 'rejected');
        if (failed) throw failed.reason;
        completed += batch.length;

        // Yield control to browser between batches
        if (i + batchSize < rows.length) {
            await new Promise(resolve => setTimeout(resolve, 0));
        }
    }
};

const getDefaultAuthor = () => {
    try {
        const saved = JSON.parse(local.readString('mw:git-author') || 'null');
        if (saved && typeof saved.name === 'string' && typeof saved.email === 'string') {
            return saved;
        }
    } catch (e) {
        // ignore
    }
    return {name: 'User', email: 'user@example.com'};
};

const setDefaultAuthor = author => {
    local.writeJSON('mw:git-author', author);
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
    if (!hasLocks()) return resolve(null);
    navigator.locks.request(`${WORKSPACE_LOCK}${name}`, {ifAvailable: true}, lock => {
        if (!lock) return resolve(null);
        if (!local.remove(`${ORPHAN_KEY}${name}`)) {
            console.warn('Could not clear orphan mark for project history');
        }
        return new Promise(release => resolve(release));
    }).catch(() => resolve(null));
});

const workspaceName = () => `${FS_NAME}-${Date.now()}-${Math.random().toString(36)
    .slice(2)}`;

const readStoredWorkspace = () => session.readString(WORKSPACE_SESSION_KEY) || FS_NAME;

const storedWorkspace = readStoredWorkspace();
const storedWorkspaceClaim = storedWorkspace === FS_NAME ? Promise.resolve(null) : claimWorkspace(storedWorkspace);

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

const startEmptyWorkspace = async releasePrevious => {
    if (!hasLocks() || typeof indexedDB === 'undefined' || !indexedDB.databases) return null;
    const name = workspaceName();
    const release = await claimWorkspace(name);
    if (!release) return null;
    try {
        const raw = new LightningFS(name, {defer: true}).promises;
        await raw.stat('/');
        if (session.writeString(WORKSPACE_SESSION_KEY, name)) {
            if (releasePrevious) releasePrevious();
            deleteOrphanWorkspaces(name).catch(() => {});
            return raw;
        }
    } catch (error) {
        release();
        throw error;
    }
    release();
    return null;
};

const getFs = ({startEmpty = false} = {}) => {
    if (!fsSingleton) {
        // Each page owns a separate database, held by a Web Lock while the page is open.
        // A reload reclaims its own database. A duplicated tab inherits sessionStorage
        // but finds the lock taken, so it copies the workspace instead of sharing it.
        const next = new LightningFS();
        const ready = (async () => {
            const previousName = storedWorkspace;
            const reused = await storedWorkspaceClaim;
            if (startEmpty) {
                const fresh = await startEmptyWorkspace(reused);
                if (fresh) return fresh;
            }
            const name = reused ? previousName : workspaceName();
            if (!reused) await claimWorkspace(name);
            // Without defer, LightningFS starts an unawaited operation from its constructor,
            // so storage that will not open reports an unhandled rejection. Deferred, the
            // first real operation opens it and its caller receives the error.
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
                        // LightningFS returns undefined when the browser evicted a file's
                        // contents but kept its metadata. Skip it rather than failing the copy.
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
        // Reads below still reject on copy failure, even if nobody has requested one yet.
        ready.catch(() => {});
        // Git and the editor only see methods that wait for the workspace to be ready.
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

const findHistorySound = createHistorySounds({getFs, dir: REPO_DIR});

const recallHistorySounds = vm => recallSounds(vm, findHistorySound).catch(error => {
    console.warn('Could not look up the sounds in the project history', error);
});

const clearWorkdirExceptGit = async pfs => {
    let entries;
    try {
        entries = await pfs.readdir(REPO_DIR);
    } catch (e) {
        return;
    }
    for (const entry of entries) {
        if (entry === '.git') continue;
        await removeRecursive(pfs, `${REPO_DIR}/${entry}`);
    }
};

const initRepo = async ({
    dir = REPO_DIR, defaultBranch = 'main', vm = null, sb3Files = null,
    initialMessage = 'Initial version', initialParent = '',
    initialParents = null, author, onProgress, allowLoss = true, ignoreRules = null
} = {}) => {
    if (!validBranchName(defaultBranch)) {
        throw new Error('Invalid default branch name');
    }

    const fs = getFs();
    const pfs = fs.promises;
    await ensureDir(pfs, dir);

    const already = await repoExists(dir);
    if (!already) {
        if (typeof onProgress === 'function') {
            onProgress({phase: 'init', message: 'Initializing repository…', completed: 0, total: 1});
        }

        try {
            await git.init({fs, dir, defaultBranch});
            await pfs.writeFile(pathJoin(dir, '.gitignore'), '');
            await git.add({fs, dir, filepath: '.gitignore'});

            if (vm || sb3Files) {
                if (typeof onProgress === 'function') {
                    onProgress({phase: 'snapshot', message: 'Saving project snapshot…', completed: 0, total: 1});
                }

                if (!sb3Files && (!vm || typeof vm.saveProjectSb3 !== 'function')) {
                    throw new Error('VM does not support saveProjectSb3');
                }

                const written = await writeProjectToFractchTree({
                    vm, sb3Files, fs: pfs, dir, onProgress, verify: !allowLoss
                });
                if (written && written.differences.length) throw notExactError(written.differences);
                await stageAll(fs, dir, {onProgress, files: written?.files});
            }
            if (ignoreRules) {
                await pfs.writeFile(pathJoin(dir, '.gitignore'), ignoreRules);
                await git.add({fs, dir, filepath: '.gitignore'});
            }

            const commitOptions = {
                fs,
                dir,
                message: initialMessage,
                author: author || getDefaultAuthor()
            };
            const parents = Array.isArray(initialParents) ?
                [...new Set(initialParents.filter(Boolean))] : initialParent ? [initialParent] : [];
            if (parents.length) commitOptions.parent = parents;
            await git.commit(commitOptions);
        } catch (e) {
            // Clean up partial initialization on error
            try {
                await removeRecursive(pfs, dir);
            } catch (cleanupError) {
                console.warn('Failed to clean up after initialization error:', cleanupError);
            }
            throw e;
        }
    }

    return {
        fs,
        dir
    };
};

const readSnapshot = async () => {
    const fs = getFs();
    const pfs = fs.promises;
    const snapshotPath = pathJoin(REPO_DIR, SNAPSHOT_FILE);

    if (!(await exists(pfs, snapshotPath))) {
        throw new Error('Project snapshot not found');
    }

    try {
        const data = await pfs.readFile(snapshotPath);
        const view = data instanceof Uint8Array ? data : new Uint8Array(data);
        return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
    } catch (e) {
        throw new Error(`Failed to read project snapshot: ${e.message}`);
    }
};

const buildSb3FromCommit = async oid => {
    const fs = getFs();
    const pfs = fs.promises;
    const tmpDir = `${REPO_DIR}-export-${Date.now()}`;
    try {
        await ensureDir(pfs, tmpDir);
        const files = await git.listFiles({fs, dir: REPO_DIR, ref: oid});
        for (const filepath of files) {
            if (filepath === '.gitignore' || filepath === SNAPSHOT_FILE) continue;
            const {blob} = await git.readBlob({fs, dir: REPO_DIR, oid, filepath});
            const dest = pathJoin(tmpDir, filepath);
            await ensureParentDir(pfs, dest);
            await pfs.writeFile(dest, blob instanceof Uint8Array ? blob : new Uint8Array(blob));
        }
        const bytes = await buildSb3FromFractchTree({fs: pfs, dir: tmpDir});
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    } finally {
        await removeRecursive(pfs, tmpDir);
    }
};

const readSnapshotAtCommit = async oid => {
    if (!oid || typeof oid !== 'string') {
        throw new Error('Invalid commit OID');
    }

    const fs = getFs();
    try {
        const {blob} = await git.readBlob({fs, dir: REPO_DIR, oid, filepath: SNAPSHOT_FILE});
        const view = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
        return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
    } catch (e) {
        // New fractch-only commits have no project.sb3 blob; rebuild from the text tree.
        try {
            return await buildSb3FromCommit(oid);
        } catch (rebuildError) {
            throw new Error(`Failed to read snapshot at commit ${oid}: ${rebuildError.message}`);
        }
    }
};

const restoreProjectFromCurrentRef = async vm => {
    if (!vm) throw new Error('VM not provided');
    if (!(await repoExists())) throw new Error('Repository not initialized');

    try {
        const fs = getFs();
        const pfs = fs.promises;
        const snapshotPath = pathJoin(REPO_DIR, SNAPSHOT_FILE);

        // Old commits carry a binary project.sb3 snapshot; new commits are
        // fractch-only, so repack the text tree into an sb3.
        let snapshot;
        if (await exists(pfs, snapshotPath)) {
            snapshot = await readSnapshot();
        } else {
            const bytes = await buildSb3FromFractchTree({fs: pfs, dir: REPO_DIR});
            snapshot = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        }

        if (typeof vm.quit !== 'function') {
            throw new Error('VM does not support quit method');
        }
        if (typeof vm.loadProject !== 'function') {
            throw new Error('VM does not support loadProject method');
        }

        vm.quit();
        await keepingCloudIdentity(vm, () =>
            vm.loadProject(snapshot, {skipGitImport: true, mwPreserveProjectSource: true}));
    } catch (e) {
        throw new Error(`Failed to restore project: ${e.message}`);
    }
};

const describeRepoChange = ([, head, workdir, stage]) => {
    if (head === workdir) return 'unmodified';
    if (workdir === 0) return 'deleted';
    if (head === 0) return 'untracked';
    return stage === 2 ? 'staged' : 'modified';
};

const getRepoChanges = vm => withHistoryWorkspace(async () => {
    if (!(await repoExists())) {
        throw new Error('Repository not initialized');
    }
    const fs = getFs();
    const pfs = fs.promises;
    const dir = REPO_DIR;
    await recallHistorySounds(vm);
    const written = await writeProjectToFractchTree({vm, fs: pfs, dir});
    const status = await projectStatusMatrix(fs, dir, written?.files);
    return status.map(row => {
        const [filepath] = row;
        const description = describeRepoChange(row);
        return {
            filepath,
            description
        };
    })
        .filter(v => v.description !== 'unmodified');
});

const insertSorted = (list, item, compare) => {
    let start = 0;
    let end = list.length;
    while (start < end) {
        const middle = Math.floor((start + end) / 2);
        if (compare(item, list[middle]) < 0) end = middle;
        else start = middle + 1;
    }
    list.splice(start, 0, item);
};
const timeOf = person => person?.timestamp || 0;
const oldestFirst = (a, b) => timeOf(a.commit.committer) - timeOf(b.commit.committer);

const createCommitReader = async dir => {
    const fs = getFs();
    const shallow = new Set(String(
        await fs.promises.readFile(`${dir}/.git/shallow`, 'utf8').catch(() => '')
    ).split('\n'));
    const cache = {};
    const known = new Map();
    const pause = createPause();
    const readCommit = async oid => {
        if (!known.has(oid)) {
            await pause();
            const found = await git.readCommit({fs, dir, oid, cache});
            known.set(oid, known.get(found.oid) || {oid: found.oid, commit: found.commit});
        }
        return known.get(oid);
    };
    return {pause, readCommit, parentsOf: ({oid, commit}) => (shallow.has(oid) ? [] : commit.parent)};
};

const createCommitLog = async (dir = REPO_DIR) => {
    const {pause, readCommit, parentsOf} = await createCommitReader(dir);
    return async (head, depth) => {
        const tips = [await readCommit(head)];
        const listed = new Set([tips[0].oid]);
        const commits = [];
        while (tips.length) {
            await pause();
            const next = tips.pop();
            commits.push(next);
            if (commits.length >= depth) break;
            for (const oid of parentsOf(next)) {
                if (listed.has(oid)) continue;
                listed.add(oid);
                insertSorted(tips, await readCommit(oid), oldestFirst);
                if (tips.length > depth - commits.length) tips.shift();
            }
        }
        return commits;
    };
};

const readLog = async ({dir = REPO_DIR, ref = 'HEAD', depth}) => {
    const log = await createCommitLog(dir);
    return log(await git.resolveRef({fs: getFs(), dir, ref}), depth);
};

const isInHistory = async (ancestor, head) => {
    const {readCommit, parentsOf} = await createCommitReader(REPO_DIR);
    if (head === ancestor) return true;
    const listed = new Set([head]);
    for (const oid of listed) {
        const found = await readCommit(oid);
        if (found.commit.parent.includes(ancestor)) return true;
        for (const parent of parentsOf(found)) listed.add(parent);
    }
    return false;
};

const getBranchLogs = async ({depth = 50} = {}) => {
    const fs = getFs();
    const branches = await git.listBranches({fs, dir: REPO_DIR});
    const log = await createCommitLog();
    const lists = new Map();
    const out = [];
    for (const branch of branches) {
        const head = await git.resolveRef({fs, dir: REPO_DIR, ref: `refs/heads/${branch}`}).catch(() => null);
        if (!head) continue;
        if (!lists.has(head)) lists.set(head, await log(head, depth));
        out.push({branch, commits: lists.get(head)});
    }
    return out;
};

const getRepoStatus = async vm => {
    const fs = getFs();
    const pfs = fs.promises;
    const initialized = await exists(pfs, pathJoin(REPO_DIR, '.git'));
    if (!initialized) {
        return {
            initialized: false,
            currentBranch: null,
            branches: [],
            commits: [],
            changes: []
        };
    }

    const currentBranch = await git.currentBranch({fs, dir: REPO_DIR, fullname: false});
    const branches = await git.listBranches({fs, dir: REPO_DIR});
    const commits = await readLog({depth: 20});
    const changes = await getRepoChanges(vm);

    return {
        initialized: true,
        currentBranch,
        branches,
        commits,
        changes
    };
};

const getCurrentProjectBranch = async fallback => {
    const fs = getFs();
    if (!await exists(fs.promises, pathJoin(REPO_DIR, '.git'))) return fallback || 'main';
    // A detached commit is not a branch and must not join a live branch room.
    return git.currentBranch({fs, dir: REPO_DIR, fullname: false});
};

const createBranch = async ({ref, checkout = false} = {}) => {
    if (!ref || typeof ref !== 'string') {
        throw new Error('Invalid branch name');
    }

    if (!validBranchName(ref)) {
        throw new Error('Invalid branch name format');
    }

    const fs = getFs();
    const pfs = fs.promises;

    if (!(await exists(pfs, pathJoin(REPO_DIR, '.git')))) {
        throw new Error('Repository not initialized');
    }

    try {
        await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'});
    } catch (e) {
        throw new Error('Cannot create branch: HEAD is missing. Initialize or check out a commit.');
    }

    if (!availableBranchName(ref, await git.listBranches({fs, dir: REPO_DIR}))) {
        throw new Error('This name conflicts with an existing branch.');
    }
    if (checkout) window.dispatchEvent(new Event('mw:branch-changing'));
    try {
        await git.branch({fs, dir: REPO_DIR, ref, checkout});
    } catch (e) {
        throw new Error(`Failed to create branch ${ref}: ${e.message}`);
    } finally {
        if (checkout) window.dispatchEvent(new Event('mw:branch-changed'));
    }
    return 'ok';
};

const checkoutBranch = async ref => {
    if (!ref || typeof ref !== 'string') {
        throw new Error('Invalid branch reference');
    }

    const fs = getFs();
    try {
        await clearWorkdirExceptGit(fs.promises);
        await git.checkout({fs, dir: REPO_DIR, ref, force: true});
    } catch (e) {
        throw new Error(`Failed to checkout branch ${ref}: ${e.message}`);
    }
    return 'ok';
};

const checkoutBranchAndRestore = async ({vm, ref}) => {
    window.dispatchEvent(new Event('mw:branch-changing'));
    try {
        await checkoutBranch(ref);
        await restoreProjectFromCurrentRef(vm);
    } finally {
        window.dispatchEvent(new Event('mw:branch-changed'));
    }
    return 'ok';
};

const restoreCommitChanges = async ({vm, oid}) => {
    const snapshot = await readSnapshotAtCommit(oid);
    vm.quit();
    await keepingCloudIdentity(vm, () =>
        vm.loadProject(snapshot, {skipGitImport: true, mwPreserveProjectSource: true}));
};

const assertRemotesAllowed = () => {
    if (isStudentSession()) {
        throw new Error('Remote repositories are not available for class accounts.');
    }
};

const addRemote = async ({vm, name, url}) => {
    if (!vm) {
        throw new Error('VM is required');
    }
    assertRemotesAllowed();

    const fs = getFs();

    if (!(await repoExists())) {
        await initRepo({defaultBranch: 'main', vm: vm});
    }

    await git.addRemote({fs, dir: REPO_DIR, remote: name, url});
    const openProject = projectSession(vm);
    if (openProject.requireExplicitPush) openProject.approvedRemotes.add(url);
};

const removeRemote = async ({vm, name}) => {
    if (!vm) {
        throw new Error('VM is required');
    }

    const fs = getFs();

    if (!(await repoExists())) throw new Error('Repository not initialized');

    assertRemotesAllowed();
    const remotes = await git.listRemotes({fs, dir: REPO_DIR});
    const connection = remotes.find(item => item.remote === name);
    await git.deleteRemote({fs, dir: REPO_DIR, remote: name});
    if (connection && !remotes.some(item => item.remote !== name && item.url === connection.url)) {
        projectSession(vm).approvedRemotes.delete(connection.url);
    }
};

const getRemotes = async vm => {
    if (!vm) {
        throw new Error('VM is required');
    }

    const fs = getFs();

    if (!(await repoExists())) return [];

    const remotes = await git.listRemotes({fs, dir: REPO_DIR});

    // isomorphic-git returns {remote, url}; expose it as {name, url}.
    return remotes.map(remote => ({
        name: remote.remote || remote.name,
        url: remote.url
    }));
};

const DEFAULT_CORS_PROXY = 'https://cors.isomorphic-git.org';
const DIRECT_CORS_HOSTS = [];
const ROTUR_GIT_HOSTNAME = 'git.rotur.dev';
const ROTUR_GIT_SYNC_PAUSED = 'Pushing, pulling and cloning Rotur Git repositories from the browser is ' +
    'turned off for now. You can still create, open and delete them.';

const hostnameOf = url => {
    try {
        return new URL(url).hostname.toLowerCase();
    } catch (e) {
        return '';
    }
};

const corsProxyForUrl = url => {
    const hostname = hostnameOf(url);
    if (hostname === ROTUR_GIT_HOSTNAME) {
        if (!ROTUR_GIT_SYNC_AVAILABLE) {
            throw new Error(ROTUR_GIT_SYNC_PAUSED);
        }
        return null;
    }
    if (DIRECT_CORS_HOSTS.includes(hostname)) {
        return null;
    }
    return DEFAULT_CORS_PROXY;
};

const corsProxyForRemote = async (fs, remoteName) => {
    let url = '';
    try {
        const remotes = await git.listRemotes({fs, dir: REPO_DIR});
        const match = remotes.find(r => (r.remote || r.name) === remoteName);
        url = (match && match.url) || '';
    } catch (e) {
        // ignore
    }
    return url ? corsProxyForUrl(url) : DEFAULT_CORS_PROXY;
};

const push = async ({vm, remote, branch, ref, setUpstream = true, onProgress, ...options}) => {
    if (!vm) {
        throw new Error('VM is required');
    }
    assertRemotesAllowed();

    const fs = getFs();

    if (!(await repoExists())) throw new Error('Repository not initialized');

    // isomorphic-git's push uses `ref`/`remoteRef`, not `branch`. Default to the
    // current branch, and create the same-named branch on the remote.
    let localRef = ref || branch;
    if (!localRef) {
        localRef = await git.currentBranch({fs, dir: REPO_DIR, fullname: false});
    }
    if (!localRef) {
        throw new Error('No branch to push. Check out a branch first.');
    }

    // Make sure the repo identity (name + email) is configured so it travels
    // with the pushed history.
    try {
        const author = getDefaultAuthor();
        if (author.name) {
            await git.setConfig({fs, dir: REPO_DIR, path: 'user.name', value: author.name});
        }
        if (author.email) {
            await git.setConfig({fs, dir: REPO_DIR, path: 'user.email', value: author.email});
        }
    } catch (e) {
        // Non-fatal.
    }

    const result = await git.push({
        fs,
        http,
        corsProxy: await corsProxyForRemote(fs, remote),
        dir: REPO_DIR,
        remote,
        ref: localRef,
        remoteRef: localRef,
        onProgress: evt => {
            if (typeof onProgress === 'function' && evt) {
                onProgress({
                    phase: 'push',
                    message: `Pushing… ${evt.phase || ''}`.trim(),
                    completed: evt.loaded,
                    total: evt.total
                });
            }
        },
        ...options
    });

    // Emulate `git push -u`: record the upstream so future pulls/pushes track it.
    if (setUpstream) {
        try {
            await git.setConfig({fs, dir: REPO_DIR, path: `branch.${localRef}.remote`, value: remote});
            await git.setConfig({fs, dir: REPO_DIR, path: `branch.${localRef}.merge`, value: `refs/heads/${localRef}`});
        } catch (e) {
            // Non-fatal: the push itself succeeded.
            console.warn('Failed to set upstream tracking:', e);
        }
    }

    return result;
};

const pull = async ({vm, remote, ref, author, onAuth, onProgress} = {}) => {
    if (!vm) {
        throw new Error('VM is required');
    }
    assertRemotesAllowed();
    const fs = getFs();
    if (!(await repoExists())) {
        throw new Error('Repository not initialized');
    }

    let localRef = ref;
    if (!localRef) {
        localRef = await git.currentBranch({fs, dir: REPO_DIR, fullname: false});
    }
    if (!localRef) {
        throw new Error('No branch checked out to pull into');
    }

    await git.pull({
        fs,
        http,
        corsProxy: await corsProxyForRemote(fs, remote || 'origin'),
        dir: REPO_DIR,
        ref: localRef,
        remote: remote || 'origin',
        singleBranch: true,
        fastForward: true,
        author: author || getDefaultAuthor(),
        onAuth,
        onProgress: evt => {
            if (typeof onProgress === 'function' && evt) {
                onProgress({
                    phase: 'pull',
                    message: `Pulling… ${evt.phase || ''}`.trim(),
                    completed: evt.loaded,
                    total: evt.total
                });
            }
        }
    });

    return 'ok';
};

const commitProject = async ({
    vm, sb3Files, message, author, rememberAuthor = true, onProgress, allowLoss = true, onRollback, dir = REPO_DIR
} = {}) => {
    if (!message || typeof message !== 'string' || !message.trim()) {
        throw new Error('Commit message is required');
    }

    if (!vm && !sb3Files) {
        throw new Error('VM is required');
    }

    const fs = getFs();
    const pfs = fs.promises;
    const effectiveAuthor = author || getDefaultAuthor();

    if (!(await repoExists(dir))) {
        if (author && rememberAuthor) setDefaultAuthor(author);
        await initRepo({
            dir,
            defaultBranch: 'main',
            vm,
            sb3Files,
            initialMessage: message.trim(),
            author: effectiveAuthor,
            onProgress,
            allowLoss
        });
        return git.resolveRef({fs, dir, ref: 'HEAD'});
    }

    if (!sb3Files && (!vm || typeof vm.saveProjectSb3 !== 'function')) {
        throw new Error('VM does not support save/load project');
    }

    let sb3ArrayBuffer;
    let projectFiles = sb3Files;

    try {
        if (!projectFiles && typeof vm.saveProjectSb3DontZip === 'function') {
            await refreshProject(vm);
            await recallHistorySounds(vm);
            projectFiles = getSavedProjectFiles(vm);
        } else if (!projectFiles) {
            sb3ArrayBuffer = await vm.saveProjectSb3('arraybuffer');
            if (!sb3ArrayBuffer || sb3ArrayBuffer.byteLength === 0) {
                throw new Error('Failed to save project');
            }
        }
    } catch (e) {
        throw new Error(`Failed to save project: ${e.message}`);
    }

    if (typeof onProgress === 'function') {
        onProgress({phase: 'snapshot', message: 'Saving project snapshot…', completed: 0, total: 1});
    }

    const ref = await git.currentBranch({fs, dir, fullname: true});
    if (!ref) throw Object.assign(new Error('Choose a branch before committing.'), {code: 'history_diverged'});
    const previous = onRollback ? await git.resolveRef({fs, dir, ref}) : null;
    const indexPath = `${dir}/.git/index`;
    const index = onRollback && await exists(pfs, indexPath) ? await pfs.readFile(indexPath) : null;
    const restoreIndex = async () => {
        if (index) await pfs.writeFile(indexPath, index);
        else if (await exists(pfs, indexPath)) await pfs.unlink(indexPath);
    };
    try {
        const written = await writeProjectToFractchTree({
            vm, sb3ArrayBuffer, sb3Files: projectFiles, fs: pfs, dir, onProgress, verify: !allowLoss
        });
        if (written && written.differences.length) throw notExactError(written.differences);

        // Ensure any new files are discoverable by isomorphic-git (it uses callback fs,
        // but LightningFS mirrors state).
        await stageAll(fs, dir, {onProgress, files: written?.files});

        // After staging, ensure there are changes to commit.
        // If there are no differences, abort the commit.
        const matrixAfter = await git.statusMatrix({fs, dir});
        const rowsAfter = matrixAfter.filter(row => row && row[0] !== '.gitignore');
        const hasChanges = rowsAfter.some(row => {
            // statusMatrix rows can be [path, HEAD, WORKDIR] or [path, HEAD, WORKDIR, STAGE]
            const head = row[1];
            if (row.length >= 4) {
                const stage = row[3];
                return head !== stage;
            }
            const workdir = row[2];
            return head !== workdir;
        });

        if (!hasChanges) {
            throw new Error('No changes to commit');
        }

        if (author && rememberAuthor) setDefaultAuthor(author);

        if (typeof onProgress === 'function') {
            onProgress({phase: 'commit', message: 'Creating commit…', completed: 1, total: 1});
        }


        const ret = await git.commit({
            fs,
            dir,
            message: message.trim(),
            author: effectiveAuthor
        });
        if (onRollback) {
            onRollback(async () => {
                if (await git.resolveRef({fs, dir, ref}) !== ret) return;
                await git.writeRef({fs, dir, ref, value: previous, force: true});
                await restoreIndex();
            });
        }
        return ret;
    } catch (e) {
        if (onRollback) await restoreIndex();
        if (e.code === 'project_not_exact') throw e;
        throw Object.assign(new Error(`Failed to commit: ${e.message}`), {code: e.code, cause: e});
    }
};

const deleteRepo = async ({startEmpty = false} = {}) => {
    const fs = getFs({startEmpty});
    const pfs = fs.promises;
    let found;
    try {
        found = await exists(pfs, REPO_DIR);
    } catch (error) {
        // Safari private browsing and full disks refuse to open IndexedDB. No history
        // can be read from storage that will not open, so loading the project continues.
        console.warn('Project history storage is unavailable', error);
        return;
    }
    if (!found) return;
    await removeRecursive(pfs, REPO_DIR);
};

// Capture every file, including uncommitted work and refs, before a destructive operation.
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


const deleteBranch = async ref => {
    if (!ref || typeof ref !== 'string') {
        throw new Error('Invalid branch name');
    }

    const fs = getFs();
    try {
        const currentBranch = await git.currentBranch({fs, dir: REPO_DIR, fullname: false});
        if (currentBranch && currentBranch === ref) {
            throw new Error('Cannot delete the currently checked out branch');
        }
        const branches = await git.listBranches({fs, dir: REPO_DIR});
        const tip = branch => git.resolveRef({fs, dir: REPO_DIR, ref: `refs/heads/${branch}`});
        const ancestor = await tip(ref);
        let merged = false;
        for (const name of branches) {
            if (name === ref) continue;
            const oid = await tip(name);
            if (await isInHistory(ancestor, oid)) {
                merged = true;
                break;
            }
        }
        if (!merged) throw new Error('Merge this branch first to keep its unique commits.');
        await git.deleteBranch({fs, dir: REPO_DIR, ref});
    } catch (e) {
        throw new Error(`Failed to delete branch ${ref}: ${e.message}`);
    }
};

const listBranches = async () => {
    const fs = getFs();
    try {
        return await git.listBranches({fs, dir: REPO_DIR});
    } catch (e) {
        throw new Error(`Failed to list branches: ${e.message}`);
    }
};

const TEXT_MERGE_RE = /\.(fractch|json|svg|txt|md)$/i;

const mergeBranchesPreview = ({ours, theirs}) => mergeProjectBranches({
    fs: getFs(), dir: REPO_DIR, ours, theirs
});

const mergeBranchesApply = async ({ours, theirs, resolutions, author, preview}) => {
    if (!preview) throw new Error('Preview this merge before applying it.');
    const fs = getFs();
    const result = await mergeProjectBranches({
        fs,
        dir: REPO_DIR,
        ours,
        theirs,
        apply: {preview, resolutions, author: author || getDefaultAuthor()}
    });
    await checkoutBranch(ours);
    return result;
};

const CONFLICT_MARKER_RE = /^(?:<{7}|={7}|>{7})/m;

let pendingMerge = null;

const getPendingMerge = () => (pendingMerge ? {...pendingMerge} : null);

const setPendingMerge = value => {
    pendingMerge = value;
};

const startEditorMerge = async ({ours, theirs, author} = {}) => {
    if (!ours || !theirs || typeof ours !== 'string' || typeof theirs !== 'string') {
        throw new Error('Invalid branches for merge');
    }
    const fs = getFs();
    const oursOid = await git.resolveRef({fs, dir: REPO_DIR, ref: ours});
    const theirsOid = await git.resolveRef({fs, dir: REPO_DIR, ref: theirs});
    const message = `Merge branch '${theirs}' into ${ours}`;
    try {
        const result = await git.merge({
            fs,
            dir: REPO_DIR,
            ours,
            theirs,
            abortOnConflict: false,
            author: author || getDefaultAuthor(),
            message
        });
        setPendingMerge(null);
        return {conflicts: [], merged: true, result};
    } catch (e) {
        if (!(Errors && e instanceof Errors.MergeConflictError)) throw e;
        const data = e.data || {};
        const conflicts = Array.isArray(data.filepaths) ? data.filepaths : [];
        const text = conflicts.filter(filepath => TEXT_MERGE_RE.test(filepath));
        const binary = conflicts.filter(filepath => !TEXT_MERGE_RE.test(filepath));
        setPendingMerge({
            binary,
            binaryResolved: [],
            conflicts: text,
            message,
            ours,
            oursOid,
            theirs,
            theirsOid
        });
        return {conflicts: text, binaryConflicts: binary, merged: false};
    }
};

const resolveEditorMergeBinary = async (filepath, choice) => {
    if (!pendingMerge || !pendingMerge.binary.includes(filepath)) {
        throw new Error('This file is not an active binary conflict');
    }
    const fs = getFs();
    const pfs = fs.promises;
    const sideOid = choice === 'theirs' ? pendingMerge.theirsOid : pendingMerge.oursOid;
    const destination = pathJoin(REPO_DIR, filepath);
    try {
        const {blob} = await git.readBlob({fs, dir: REPO_DIR, oid: sideOid, filepath});
        await ensureParentDir(pfs, destination);
        await pfs.writeFile(destination, blob instanceof Uint8Array ? blob : new Uint8Array(blob));
        await git.add({fs, dir: REPO_DIR, filepath});
    } catch (e) {
        try {
            await pfs.unlink(destination);
        } catch (unlinkError) {
            // already absent
        }
        await git.remove({fs, dir: REPO_DIR, filepath});
    }
    if (!pendingMerge.binaryResolved.includes(filepath)) pendingMerge.binaryResolved.push(filepath);
};

const abortEditorMerge = async () => {
    if (!pendingMerge) return;
    const fs = getFs();
    const {ours} = pendingMerge;
    setPendingMerge(null);
    await clearWorkdirExceptGit(fs.promises);
    await git.checkout({fs, dir: REPO_DIR, ref: ours, force: true});
};

const completeEditorMerge = async ({author} = {}) => {
    if (!pendingMerge) throw new Error('No merge in progress');
    const fs = getFs();
    const pfs = fs.promises;
    const unresolved = [];
    const unresolvedBinary = pendingMerge.binary.filter(path => !pendingMerge.binaryResolved.includes(path));
    if (unresolvedBinary.length) {
        throw new Error(`Choose a version for: ${unresolvedBinary.join(', ')}`);
    }
    for (const filepath of pendingMerge.conflicts) {
        const data = await pfs.readFile(pathJoin(REPO_DIR, filepath), 'utf8');
        if (CONFLICT_MARKER_RE.test(String(data))) unresolved.push(filepath);
    }
    if (unresolved.length > 0) {
        throw new Error(`Still has conflict markers: ${unresolved.join(', ')}`);
    }
    for (const filepath of pendingMerge.conflicts) {
        await git.add({fs, dir: REPO_DIR, filepath});
    }
    const oid = await git.commit({
        fs,
        dir: REPO_DIR,
        message: pendingMerge.message,
        author: author || getDefaultAuthor(),
        parent: [pendingMerge.oursOid, pendingMerge.theirsOid]
    });
    setPendingMerge(null);
    return oid;
};

const computeCommitGraph = async ({depth = 50} = {}) => {
    const fs = getFs();
    const branches = await git.listBranches({fs, dir: REPO_DIR});
    const logs = await getBranchLogs({depth});
    const map = new Map();
    for (const entry of logs) {
        for (const c of entry.commits) {
            const key = c.oid;
            if (!map.has(key)) {
                const parents = Array.isArray(c.commit.parent) ?
                    c.commit.parent :
                    (Array.isArray(c.commit.parents) ?
                        c.commit.parents : []);
                map.set(key, {oid: c.oid, commit: c.commit, branches: new Set(), parents});
            }
            map.get(key).branches.add(entry.branch);
        }
    }
    const allNodes = Array.from(map.values())
        .map(n => ({oid: n.oid, commit: n.commit, branches: Array.from(n.branches), parents: n.parents}));
    const nodeOf = new Map(allNodes.map(node => [node.oid, node]));
    const childrenRemaining = new Map(allNodes.map(node => [node.oid, 0]));
    for (const node of allNodes) {
        for (const parent of node.parents) {
            if (childrenRemaining.has(parent)) {
                childrenRemaining.set(parent, childrenRemaining.get(parent) + 1);
            }
        }
    }
    const newestFirst = (a, b) => timeOf(b.commit.author) - timeOf(a.commit.author);
    const ready = allNodes.filter(node => childrenRemaining.get(node.oid) === 0).sort(newestFirst);
    const nodes = [];
    const pause = createPause();
    while (ready.length) {
        await pause();
        const node = ready.shift();
        nodes.push(node);
        for (const parent of node.parents) {
            if (!childrenRemaining.has(parent)) continue;
            const remaining = childrenRemaining.get(parent) - 1;
            childrenRemaining.set(parent, remaining);
            if (remaining === 0) {
                insertSorted(ready, nodeOf.get(parent), newestFirst);
            }
        }
    }
    if (nodes.length < allNodes.length) {
        const included = new Set(nodes.map(node => node.oid));
        nodes.push(...allNodes.filter(node => !included.has(node.oid)).sort(newestFirst));
    }
    const branchLogs = logs.map(l => ({branch: l.branch, oids: l.commits.map(c => c.oid)}));
    return {branches, nodes, branchLogs};
};

const collectReachableObjectOids = async (head, known = new Set(), dir = REPO_DIR, {verifyBlobs = true} = {}) => {
    // Verify objects on every export/import. A prior traversal cannot establish
    // that objects still exist after another checkout or import.
    const fs = getFs();
    const found = new Set();
    const pause = createPause();
    const visitTree = async oid => {
        if (known.has(oid) || found.has(oid)) return;
        found.add(oid);
        await pause();
        const {tree} = await git.readTree({fs, dir, oid});
        for (const entry of tree) {
            if (entry.type === 'tree') await visitTree(entry.oid);
            else if (!known.has(entry.oid) && !found.has(entry.oid)) {
                await pause();
                if (verifyBlobs) await git.readBlob({fs, dir, oid: entry.oid});
                else await git.readObject({fs, dir, oid: entry.oid, format: 'deflated'});
                found.add(entry.oid);
            }
        }
    };
    const pending = [head];
    while (pending.length) {
        const oid = pending.pop();
        if (!oid || known.has(oid) || found.has(oid)) continue;
        found.add(oid);
        await pause();
        const {commit} = await git.readCommit({fs, dir, oid});
        await visitTree(commit.tree);
        pending.push(...(commit.parent || []));
    }
    return found;
};

const measureRepoHistory = async (dir, {heads = null, keepIncomplete = false, costOf, limits} = {}) => {
    const fs = getFs();
    const cache = {};
    const measure = createHistoryMeasure(
        oid => git.readObject({fs, dir, oid, cache}), {keepIncomplete, costOf, limits}
    );
    if (heads) {
        for (const head of heads) await measure.add(head);
        return;
    }
    const branches = new Set(await git.listBranches({fs, dir}));
    const current = await git.currentBranch({fs, dir}).catch(() => null);
    if (current) branches.add(current);
    checkBranchCount(branches.size, limits);
    for (const ref of ['HEAD', ...Array.from(branches).flatMap(name => [`refs/heads/${name}`, name])]) {
        const head = await git.resolveRef({fs, dir, ref}).catch(error => {
            if (keepIncomplete) return '';
            throw error;
        });
        if (head) await measure.add(head);
    }
};

const STORED_EXTENSIONS = /\.(?:png|jpe?g|gif|webp|bmp|ico|wav|mp3|ogg|m4a|flac|aac|mp4|webm|mov|woff2?|zip|sb3|mwp)$/i;

const zipCompressionFor = relPath => (
    relPath.startsWith('.git/objects/') || STORED_EXTENSIONS.test(relPath) ? 'STORE' : 'DEFLATE'
);

const addCloudObjects = async (zip, fs, dir, oids) => {
    const cache = {};
    const pause = createPause();
    for (const oid of oids) {
        await pause();
        const path = `.git/objects/${oid.slice(0, 2)}/${oid.slice(2)}`;
        if (zip.file(path)) continue;
        const {type, object, format} = await git.readObject({fs, dir, oid, format: 'deflated', cache});
        let data = object;
        if (format === 'content') {
            const header = new TextEncoder().encode(`${type} ${object.byteLength}\0`);
            data = new Uint8Array(header.length + object.byteLength);
            data.set(header);
            data.set(object, header.length);
        }
        zip.file(path, format === 'deflated' ? data : deflate(data), {compression: 'STORE'});
    }
};

const REPLACEABLE = /^\.git\/(?:config$|index$|objects\/|refs\/(?!heads\/))/;

const findUnsaved = async (zip, oids, omitted) => {
    const loose = Array.from(oids).filter(oid => (
        !omitted?.has(oid) && !zip.file(`.git/objects/${oid.slice(0, 2)}/${oid.slice(2)}`)
    ));
    if (!loose.length) return loose;
    const packed = await Promise.all(zip.file(/^\.git\/objects\/pack\/[^/]+\.idx$/)
        .filter(index => zip.file(index.name.replace(/\.idx$/, '.pack')))
        .map(async index => listPackedObjects(await index.async('uint8array'))));
    return loose.filter(oid => !packed.some(names => names.has(oid)));
};

const completeHistory = async (zip, {fs, dir, heads, requiredObjects, omitted}) => {
    await addCloudObjects(zip, fs, dir, await findUnsaved(zip, requiredObjects, omitted));
    for (const [branch, oid] of heads) {
        const path = `.git/refs/heads/${branch}`;
        if (!zip.file(path)) zip.file(path, `${oid}\n`);
    }
    checkHistoryPaths(Object.values(zip.files).filter(file => !file.dir)
        .map(file => file.name));
    if (!zip.file('.git/HEAD') || (await findUnsaved(zip, requiredObjects, omitted)).length) {
        throw Object.assign(new Error('A file is missing from the local history.'), {code: 'history_unavailable'});
    }
};

const buildRepoZip = async ({
    dir = REPO_DIR, cloud = false, includeGitDir = true, includeWorktree = true, includeObjectOids = null,
    worktreeAssetRefs = null, referencedAssets = null, omitWorktreeBlobs = false, report = null, heads = null,
    requiredObjects = null
} = {}) => {
    const fs = getFs();
    const pfs = fs.promises;

    if (!(await repoExists(dir))) {
        throw new Error('Repository not initialized');
    }

    const zip = new JSZip();
    const root = dir;

    const noObjects = cloud && includeObjectOids?.size === 0;
    const files = await listFilesRecursive(pfs, root, noObjects ? `${root}/.git/objects` : null);
    const compact = omitWorktreeBlobs && includeWorktree && !includeObjectOids;
    const omitted = compact ? new Set() : null;
    const zipped = new Set();
    let omittedCount = 0;
    if (compact) {
        for (const absPath of files) {
            if (absPath.startsWith(`${root}/.git/`)) continue;
            const relPath = absPath.replace(`${root}/`, '');
            const data = await pfs.readFile(absPath);
            const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
            zip.file(relPath, bytes, {compression: zipCompressionFor(relPath)});
            zipped.add(absPath);
            omitted.add((await git.hashBlob({object: bytes})).oid);
        }
    }

    const selected = files.filter(absPath => {
        if (zipped.has(absPath)) return false;
        if (!includeGitDir && absPath.startsWith(`${root}/.git/`)) {
            return false;
        }
        if (!includeWorktree && !absPath.startsWith(`${root}/.git/`)) return false;
        const relPath = absPath.replace(`${root}/`, '');
        if (relPath.startsWith('.git/logs/')) return false;
        if (cloud && relPath.startsWith('.git/refs/') && !relPath.startsWith('.git/refs/heads/')) return false;
        if (cloud && relPath === '.git/packed-refs') return false;
        if (worktreeAssetRefs && referencedAssets && worktreeAssetRefs.has(relPath)) {
            referencedAssets[relPath] = worktreeAssetRefs.get(relPath);
            return false;
        }
        if (includeObjectOids && relPath.startsWith('.git/objects/')) {
            const parts = relPath.split('/');
            if (parts.length !== 4) return false;
            return includeObjectOids.has(`${parts[2]}${parts[3]}`);
        }
        if (omitted && relPath.startsWith('.git/objects/')) {
            const parts = relPath.split('/');
            if (parts.length === 4 && parts[2].length === 2 && omitted.has(`${parts[2]}${parts[3]}`)) {
                omittedCount += 1;
                return false;
            }
        }
        return true;
    });
    if (report) report.omittedBlobs = omittedCount;

    const batchSize = 32;
    for (let i = 0; i < selected.length; i += batchSize) {
        const batch = selected.slice(i, i + batchSize);
        await Promise.all(batch.map(async absPath => {
            const relPath = absPath.replace(`${root}/`, '');
            try {
                const data = await pfs.readFile(absPath);
                if (!data) throw new Error(`Missing file: ${relPath}`);
                const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
                zip.file(relPath, bytes, {
                    // Loose Git objects are already zlib-compressed. Deflating them again
                    // burns CPU without making the upload meaningfully smaller.
                    compression: zipCompressionFor(relPath)
                });
            } catch (e) {
                if (heads && REPLACEABLE.test(relPath)) return;
                throw Object.assign(new Error(`Could not read ${relPath} while saving: ${e.message}`), {
                    code: 'history_unavailable'
                });
            }
        }));
        if (i + batchSize < selected.length) await new Promise(resolve => setTimeout(resolve, 0));
    }

    if (cloud) {
        if (includeObjectOids) await addCloudObjects(zip, fs, dir, includeObjectOids);
        for (const branch of heads?.keys() ?? await git.listBranches({fs, dir})) {
            if (!validBranchName(branch)) throw new Error(`Invalid branch name: ${branch}`);
            const ref = `refs/heads/${branch}`;
            const oid = heads?.get(branch) ?? await git.resolveRef({fs, dir, ref});
            zip.file(`.git/${ref}`, `${oid}\n`);
        }
    }
    if (heads) {
        await completeHistory(zip, {fs, dir, heads, requiredObjects, omitted});
        if (omitted && report) {
            const rebuilt = await findUnsaved(zip, Array.from(requiredObjects).filter(oid => omitted.has(oid)));
            report.omittedBlobs = Math.max(report.omittedBlobs, rebuilt.length);
        }
    }
    return zip;
};

const collectExportableObjectOids = (head, known = new Set()) => (
    collectReachableObjectOids(head, known, REPO_DIR, {verifyBlobs: false})
);

const exportRepoToZip = async options => {
    const zip = await buildRepoZip(options);
    return zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: {level: 6}
    });
};

const downloadRepoZip = async options => {
    const blob = await exportRepoToZip(options);

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'project-repo.zip';
    a.click();
    URL.revokeObjectURL(url);
};

const commitSb3 = async ({
    sb3ArrayBuffer,
    message,
    author,
    onProgress,
    vm
} = {}) => {
    if (!sb3ArrayBuffer || !(sb3ArrayBuffer instanceof ArrayBuffer)) {
        throw new Error('Invalid SB3 buffer');
    }
    if (!message || !message.trim()) {
        throw new Error('Commit message is required');
    }

    const fs = getFs();
    const pfs = fs.promises;

    if (!(await repoExists())) {
        await initRepo({defaultBranch: 'main'});
    }

    if (typeof onProgress === 'function') {
        onProgress({phase: 'snapshot', message: 'Converting project to fractch…'});
    }

    const written = await writeProjectToFractchTree({
        sb3ArrayBuffer,
        fs: pfs,
        dir: REPO_DIR,
        onProgress,
        vm: vm
    });

    await stageAll(fs, REPO_DIR, {onProgress, files: written?.files});

    const authorUsed = author || getDefaultAuthor();
    if (author) setDefaultAuthor(author);

    const oid = await git.commit({
        fs,
        dir: REPO_DIR,
        message: message.trim(),
        author: authorUsed
    });

    return oid;
};

const pickSb3File = () => new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.sb,.sb2,.sb3,.json';

    input.onchange = () => {
        const file = input.files && input.files[0];
        if (!file) return reject(new Error('No file selected'));
        resolve(file);
    };

    input.click();
});

const README_FILE = 'README.md';

const readReadme = async () => {
    const fs = getFs();
    const pfs = fs.promises;
    if (!(await repoExists())) return '';
    try {
        const data = await pfs.readFile(pathJoin(REPO_DIR, README_FILE), 'utf8');
        return typeof data === 'string' ? data : new TextDecoder().decode(data);
    } catch (e) {
        return '';
    }
};

const writeReadme = async content => {
    const fs = getFs();
    const pfs = fs.promises;
    if (!(await repoExists())) {
        throw new Error('Initialize a repository first');
    }
    const text = content === null || typeof content === 'undefined' ? '' : String(content);
    if (text.length === 0) {
        // Empty README: remove the file so it doesn't linger as an empty blob.
        try {
            await pfs.unlink(pathJoin(REPO_DIR, README_FILE));
        } catch (e) {
            // not present, nothing to do
        }
        return;
    }
    await pfs.writeFile(pathJoin(REPO_DIR, README_FILE), text);
};

// Clone a git repository into LightningFS, replacing any existing repo. After
// this, the working tree holds the cloned files (fractch source + .git).
const moveDir = async (pfs, from, to) => {
    try {
        await pfs.rename(from, to);
        return;
    } catch (e) {
        // fall back to copy
    }
    await ensureDir(pfs, to);
    const entries = await pfs.readdir(from);
    for (const entry of entries) {
        const src = `${from}/${entry}`;
        const dest = `${to}/${entry}`;
        const stat = await pfs.stat(src);
        if (stat.isDirectory()) {
            await moveDir(pfs, src, dest);
        } else {
            const data = await pfs.readFile(src);
            await pfs.writeFile(dest, data instanceof Uint8Array ? data : new Uint8Array(data));
        }
    }
    await removeRecursive(pfs, from);
};

const cloneRepo = async ({url, ref, onAuth, onProgress} = {}) => {
    if (!url || typeof url !== 'string') {
        throw new Error('Repository URL is required');
    }
    assertRemotesAllowed();

    const corsProxy = corsProxyForUrl(url.trim());
    const fs = getFs();
    const pfs = fs.promises;
    const tmpDir = `${REPO_DIR}-clone-${Date.now()}`;

    try {
        await ensureDir(pfs, tmpDir);
        const cloneOptions = {
            fs,
            http,
            dir: tmpDir,
            url: url.trim(),
            corsProxy,
            singleBranch: false,
            onAuth,
            onProgress: evt => {
                if (typeof onProgress === 'function' && evt) {
                    onProgress({
                        phase: 'clone',
                        message: `Cloning… ${evt.phase || ''}`.trim(),
                        completed: evt.loaded,
                        total: evt.total
                    });
                }
            }
        };
        if (ref) cloneOptions.ref = ref;
        await git.clone(cloneOptions);
    } catch (e) {
        try {
            await removeRecursive(pfs, tmpDir);
        } catch (cleanupError) {
            // ignore
        }
        throw new Error(`Failed to clone: ${e.message}`);
    }

    await deleteRepo();
    await moveDir(pfs, tmpDir, REPO_DIR);

    return {fs, dir: REPO_DIR};
};

// Rotur Git serves no CORS headers on its Git endpoints (info/refs,
// git-upload-pack, git-receive-pack), so a real clone cannot reach them from the
// browser. Its REST API does serve a branch as a zip with CORS open, so cloning a
// Rotur repo unpacks that archive into a fresh repository instead. The history is
// new, so the imported commit has no link to the remote's commits.
const cloneRepoFromArchive = async ({url, bytes, branch = 'main', author, onProgress} = {}) => {
    if (!url || typeof url !== 'string') {
        throw new Error('Repository URL is required');
    }
    if (!bytes) {
        throw new Error('Repository archive is required');
    }
    assertRemotesAllowed();

    const fs = getFs();
    const pfs = fs.promises;
    const tmpDir = `${REPO_DIR}-clone-${Date.now()}`;
    const report = (message, completed, total) => {
        if (typeof onProgress === 'function') {
            onProgress({phase: 'clone', message, completed, total});
        }
    };

    try {
        await ensureDir(pfs, tmpDir);
        const zip = await JSZip.loadAsync(bytes);
        const entries = Object.keys(zip.files).filter(name => !zip.files[name].dir);
        if (!entries.length) {
            throw new Error('The repository archive is empty');
        }
        // Gitea wraps everything in one folder named `<repo>-<branch>`. Strip it only
        // when it actually looks like that, so a repository whose files all live in
        // one real folder (everything under src/, say) keeps that folder.
        const roots = new Set(entries.map(name => name.split('/')[0]));
        const root = roots.size === 1 && entries.every(name => name.includes('/')) ?
            Array.from(roots)[0] : '';
        const repoName = (parseRepoUrl(url) || {}).name;
        const prefix = root && repoName &&
            (root === repoName || root.startsWith(`${repoName}-`) || root.startsWith(`${repoName}_`)) ?
            `${root}/` : '';
        // Check the names as the archive wrote them, before the wrapper folder goes,
        // so a traversal cannot hide behind the part that gets stripped.
        const unsafe = name => name.startsWith('/') || /^[A-Za-z]:/.test(name) ||
            name.split('/').some(part => part === '..' || part === '.' || part.includes('\\'));
        const total = entries.length;
        let completed = 0;
        for (const name of entries) {
            if (unsafe(name)) {
                throw new Error('The repository archive contains an unsafe path');
            }
            const relative = prefix && name.startsWith(prefix) ? name.slice(prefix.length) : name;
            if (!relative) continue;
            const target = pathJoin(tmpDir, relative);
            await ensureParentDir(pfs, target);
            await pfs.writeFile(target, await zip.files[name].async('uint8array'));
            completed += 1;
            if (completed === total || completed % 10 === 0) {
                report(`Unpacking… ${completed}/${total} files`, completed, total);
            }
        }

        await git.init({fs, dir: tmpDir, defaultBranch: branch});
        await stageAll(fs, tmpDir, {onProgress});
        await git.commit({
            fs,
            dir: tmpDir,
            message: 'Initial version',
            author: author || getDefaultAuthor()
        });
    } catch (e) {
        try {
            await removeRecursive(pfs, tmpDir);
        } catch (cleanupError) {
            // ignore
        }
        throw new Error(`Failed to clone: ${e.message}`);
    }

    await deleteRepo();
    await moveDir(pfs, tmpDir, REPO_DIR);

    try {
        await git.addRemote({fs, dir: REPO_DIR, remote: 'origin', url: url.trim()});
    } catch (e) {
        // The project still opens without origin; a later push can set it again.
        console.warn('Cloned repository has no origin remote:', e);
    }

    return {fs, dir: REPO_DIR, branch};
};

// A repository can be rebuilt commit for commit from Rotur Git's REST API:
// it serves every commit, its recursive tree and every blob. Object bytes are
// stable, so writing them back through isomorphic-git reproduces the original
// shas, and the clone keeps real history and a real origin instead of one
// "Initial version" commit.
const HISTORY_CLONE_LIMITS = {
    commits: 5000,
    blobs: 20000,
    blobBytes: 256 * 1024 * 1024
};

// Walks parents until every reachable commit is known. The list endpoint is only
// used to discover shas quickly; each one is then read in full, because a rebuilt
// commit needs the author, committer and message to hash back to its own sha.
const collectHistory = async ({owner, name, tips, onProgress}) => {
    const discovered = new Set();
    const report = message => {
        if (typeof onProgress === 'function') onProgress({phase: 'history', message});
    };

    for (const tip of tips) {
        if (!tip || discovered.has(tip)) continue;
        for (let page = 1; page <= Math.ceil(HISTORY_CLONE_LIMITS.commits / 100); page++) {
            const batch = await listCommits({owner, name, sha: tip, page, limit: 100});
            if (!batch.length) break;
            let added = 0;
            for (const commit of batch) {
                if (discovered.has(commit.sha)) continue;
                discovered.add(commit.sha);
                added += 1;
            }
            report(`Reading history… ${discovered.size} commits`);
            if (discovered.size > HISTORY_CLONE_LIMITS.commits) {
                throw new Error(`This repository has more than ${HISTORY_CLONE_LIMITS.commits} commits`);
            }
            // A page that adds nothing means the listing stopped short of the
            // parents; those are found by following each commit instead.
            if (!added) break;
            if (batch.length < 100) break;
        }
    }

    const known = new Map();
    const queue = [...discovered, ...tips.filter(Boolean)];
    for (let i = 0; i < queue.length; i++) {
        const sha = queue[i];
        if (known.has(sha)) continue;
        const commit = await getCommit(owner, name, sha);
        if (!commit.author.name && !commit.committer.name) {
            throw new Error(`Rotur Git did not describe commit ${sha}, so its history cannot be rebuilt`);
        }
        known.set(sha, commit);
        if (known.size > HISTORY_CLONE_LIMITS.commits) {
            throw new Error(`This repository has more than ${HISTORY_CLONE_LIMITS.commits} commits`);
        }
        report(`Reading history… ${known.size} commits`);
        for (const parent of commit.parents) {
            if (!known.has(parent)) queue.push(parent);
        }
    }

    return known;
};

// Parents before children, without recursion: a deep history would otherwise
// be one stack frame per commit.
const orderHistory = history => {
    const ordered = [];
    const done = new Set();
    for (const start of history.keys()) {
        if (done.has(start)) continue;
        const stack = [{sha: start, expanded: false}];
        while (stack.length) {
            const frame = stack.pop();
            if (done.has(frame.sha)) continue;
            const commit = history.get(frame.sha);
            if (!commit) {
                throw new Error(`History references a missing commit (${frame.sha})`);
            }
            if (frame.expanded) {
                done.add(frame.sha);
                ordered.push(commit);
                continue;
            }
            stack.push({sha: frame.sha, expanded: true});
            for (const parent of commit.parents) {
                if (!done.has(parent)) stack.push({sha: parent, expanded: false});
            }
        }
    }
    return ordered;
};

const cloneRepoFromHistory = async ({url, owner, name, branch, onProgress} = {}) => {
    if (!owner || !name) {
        throw new Error('Repository owner and name are required');
    }
    assertRemotesAllowed();

    const report = (message, completed, total) => {
        if (typeof onProgress === 'function') onProgress({phase: 'clone', message, completed, total});
    };

    const branches = await listRemoteBranches(owner, name);
    if (!branches.length) {
        throw new Error('This repository has no commits yet');
    }
    const wanted = branches.find(b => b.name === branch) ||
        branches.find(b => b.name === 'main') ||
        branches.find(b => b.name === 'master') ||
        branches[0];

    const history = await collectHistory({owner, name, tips: branches.map(b => b.sha), onProgress});
    const ordered = orderHistory(history);

    const fs = getFs();
    const pfs = fs.promises;
    const tmpDir = `${REPO_DIR}-clone-${Date.now()}`;

    let commits = 0;
    try {
        await ensureDir(pfs, tmpDir);
        await git.init({fs, dir: tmpDir, defaultBranch: wanted.name});

        const writtenBlobs = new Map();
        let blobBytes = 0;
        const writeBlob = async sha => {
            if (writtenBlobs.has(sha)) return writtenBlobs.get(sha);
            if (writtenBlobs.size >= HISTORY_CLONE_LIMITS.blobs) {
                throw new Error(`This repository has more than ${HISTORY_CLONE_LIMITS.blobs} files across its history`);
            }
            const blob = await getBlob(owner, name, sha);
            blobBytes += blob.bytes.length;
            if (blobBytes > HISTORY_CLONE_LIMITS.blobBytes) {
                throw new Error('This repository is larger than 256 MB across its history');
            }
            const oid = await git.writeBlob({fs, dir: tmpDir, blob: blob.bytes});
            if (oid !== sha) {
                throw new Error(`Rotur Git served file ${sha} with different contents`);
            }
            writtenBlobs.set(sha, oid);
            return oid;
        };

        // Directories are nested from the recursive listing; anything that is not
        // a blob (a submodule pointer) is copied through untouched.
        const writeCommitTree = async commitSha => {
            const entries = await getTree(owner, name, commitSha);
            const root = {dirs: new Map(), files: []};
            for (const entry of entries) {
                if (entry.type === 'tree') continue;
                const parts = entry.path.split('/');
                let node = root;
                for (const part of parts.slice(0, -1)) {
                    if (!node.dirs.has(part)) node.dirs.set(part, {dirs: new Map(), files: []});
                    node = node.dirs.get(part);
                }
                const fileName = parts[parts.length - 1];
                if (entry.type === 'blob') {
                    node.files.push({mode: entry.mode, path: fileName, oid: await writeBlob(entry.sha), type: 'blob'});
                } else {
                    node.files.push({mode: entry.mode, path: fileName, oid: entry.sha, type: 'commit'});
                }
            }
            const writeNode = async node => {
                const tree = [...node.files];
                for (const [dirName, child] of node.dirs) {
                    tree.push({mode: '040000', path: dirName, oid: await writeNode(child), type: 'tree'});
                }
                return git.writeTree({fs, dir: tmpDir, tree});
            };
            return writeNode(root);
        };

        // A commit only hashes back to its own sha if every detail of it survived,
        // so a mismatch means the API dropped something (a signature, say). Stop
        // rather than invent history that a later push would rewrite.
        const rebuilt = new Map();
        for (const commit of ordered) {
            const tree = await writeCommitTree(commit.sha);
            const parents = [];
            for (const parent of commit.parents) {
                if (!rebuilt.has(parent)) {
                    throw new Error(`Commit ${commit.sha} was rebuilt out of order`);
                }
                parents.push(rebuilt.get(parent));
            }
            const sha = await git.writeCommit({
                fs,
                dir: tmpDir,
                commit: {
                    tree,
                    parent: parents,
                    author: commit.author,
                    committer: commit.committer,
                    message: commit.message
                }
            });
            if (sha !== commit.sha) {
                throw new Error('Rotur Git could not serve enough of this history to rebuild it exactly');
            }
            rebuilt.set(commit.sha, sha);
            commits += 1;
            report(`Rebuilding history… ${commits}/${ordered.length} commits`, commits, ordered.length);
        }

        for (const entry of branches) {
            const sha = rebuilt.get(entry.sha);
            if (sha) {
                await git.writeRef({fs, dir: tmpDir, ref: `refs/heads/${entry.name}`, value: sha, force: true});
            }
        }
        await git.writeRef({
            fs,
            dir: tmpDir,
            ref: 'HEAD',
            value: `refs/heads/${wanted.name}`,
            symbolic: true,
            force: true
        });
    } catch (e) {
        try {
            await removeRecursive(pfs, tmpDir);
        } catch (cleanupError) {
            // ignore
        }
        throw e;
    }

    await deleteRepo();
    await moveDir(pfs, tmpDir, REPO_DIR);

    try {
        await git.checkout({fs, dir: REPO_DIR, ref: wanted.name, force: true});
    } catch (e) {
        throw new Error(`Failed to clone: ${e.message}`);
    }

    try {
        await git.addRemote({fs, dir: REPO_DIR, remote: 'origin', url: url.trim()});
    } catch (e) {
        // The project still opens without origin; a later push can set it again.
        console.warn('Cloned repository has no origin remote:', e);
    }

    return {fs, dir: REPO_DIR, branch: wanted.name, commits};
};

// True if the repo working tree contains at least one .fractch source file.
const repoHasFractch = async () => {
    const fs = getFs();
    const pfs = fs.promises;
    if (!(await repoExists())) return false;
    try {
        const files = await listFilesRecursive(pfs, REPO_DIR);
        return files.some(f => /\.fractch$/i.test(f) && !f.includes('/.git/'));
    } catch (e) {
        return false;
    }
};

const normalizeWorktreePath = filepath => {
    if (!filepath || typeof filepath !== 'string' || filepath.includes('\\')) {
        throw new Error('Invalid workspace path');
    }
    const parts = filepath.replace(/^\.\//, '').split('/');
    if (filepath.startsWith('/') || parts.some(part => !part || part === '.' || part === '..') || parts[0] === '.git') {
        throw new Error('Invalid workspace path');
    }
    return parts.join('/');
};

const readWorktreeFile = async filepath => {
    const relative = normalizeWorktreePath(filepath);
    const data = await getFs().promises.readFile(pathJoin(REPO_DIR, relative));
    return data instanceof Uint8Array ? data : new TextEncoder().encode(data);
};

const writeWorktreeFile = async (filepath, data) => {
    const relative = normalizeWorktreePath(filepath);
    const destination = pathJoin(REPO_DIR, relative);
    await ensureParentDir(getFs().promises, destination);
    await getFs().promises.writeFile(destination, data);
};

// Copy the entire LightningFS repo (fractch working tree + .git) into an sb3 zip
// under GIT_EMBED_DIR, leaving the normal project.json/assets at the top level.
// Returns a new Blob; if there is no repo, the original blob is returned as-is.
const embedRepoIntoSb3Blob = async (blob, {strict = false} = {}) => {
    if (!blob) return blob;
    if (!(await repoExists())) {
        if (strict) throw new Error('The local history could not be found.');
        return blob;
    }

    const fs = getFs();
    const pfs = fs.promises;

    let zip;
    try {
        zip = await JSZip.loadAsync(blob);
    } catch (e) {
        if (strict) throw e;
        console.warn('Could not open sb3 to embed git history:', e);
        return blob;
    }

    const files = await listFilesRecursive(pfs, REPO_DIR);
    for (const absPath of files) {
        const rel = absPath.slice(REPO_DIR.length + 1);
        if (!rel) continue;
        try {
            const data = await pfs.readFile(absPath);
            if (!data && strict) throw new Error(`Could not back up ${rel}`);
            zip.file(`${GIT_EMBED_DIR}/${rel}`, data instanceof Uint8Array ? data : new Uint8Array(data));
        } catch (e) {
            if (strict) throw e;
            console.warn('Skipping repo file while embedding:', rel, e);
        }
    }

    return zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: {level: 6}
    });
};

const unpackEmbeddedRepo = async (zip, entryPaths, anySize) => {
    const pfs = getFs().promises;
    const limits = anySize ? NO_LIMITS : {};
    const headFile = zip.file(`${GIT_EMBED_DIR}/.git/HEAD`);
    const head = headFile ? await readEntry(headFile, anySize ? Infinity : MAX_HEAD_BYTES) : new Uint8Array();
    const moved = checkHistoryPaths(
        entryPaths.map(path => path.slice(GIT_EMBED_DIR.length + 1)), branchOfHead(new TextDecoder().decode(head))
    );
    await deleteRepo();
    await ensureDir(pfs, REPO_DIR);

    const history = createHistoryCheck(limits);
    let left = anySize ? Infinity : MAX_EMBEDDED_BYTES;
    for (const p of entryPaths) {
        const rel = p.slice(GIT_EMBED_DIR.length + 1);
        if (!rel) continue;
        const segments = rel.split('/');
        if (rel === '.git' || segments.some(s => s === '..' || s === '.' || s === '')) {
            console.warn('Skipping unsafe embedded repo path on import:', p);
            continue;
        }
        try {
            const data = await readEntry(zip.files[p], anySize ? Infinity : Math.min(left, MAX_MWP_UNCOMPRESSED_BYTES));
            left -= data.byteLength;
            if (rel.startsWith('.git/')) history.add(rel, data);
            const dest = pathJoin(REPO_DIR, moved.get(rel) ?? rel);
            await ensureParentDir(pfs, dest);
            await pfs.writeFile(dest, data);
        } catch (e) {
            if (isTooLarge(e)) throw e;
            console.warn('Skipping embedded repo file on import:', p, e);
        }
    }
    await history.finish();
    await measureRepoHistory(REPO_DIR, {keepIncomplete: true, costOf: history.costOf, limits});
};

// Restore a repo previously embedded by embedRepoIntoSb3Blob back into LightningFS.
// If the sb3 has no embedded repo, the existing repo is normally cleared. Keep
// it when replacing the contents of an active MistWarp project so the imported
// project becomes a new version of that project instead of a new baseline.
const importRepoFromSb3 = async (input, {preserveExisting = false} = {}) => {
    if (!input) return false;
    if (preserveExisting && await repoExists()) return false;

    let zip;
    try {
        zip = await JSZip.loadAsync(input);
    } catch (e) {
        if (!preserveExisting) {
            try {
                await deleteRepo();
            } catch (cleanupError) {
                // ignore
            }
        }
        return false;
    }

    const prefix = `${GIT_EMBED_DIR}/`;
    const entryPaths = Object.keys(zip.files).filter(p => p.startsWith(prefix) && !zip.files[p].dir);

    if (entryPaths.length === 0) {
        if (!preserveExisting) {
            try {
                await deleteRepo();
            } catch (e) {
                // ignore
            }
        }
        return false;
    }

    try {
        await openAnySize(input, anySize => unpackEmbeddedRepo(zip, entryPaths, anySize), 'embedded-history');
    } catch (error) {
        console.warn('Opening the project without its history:', error);
        await deleteRepo();
        if (!error.declined) reportDamagedHistory();
        return false;
    }

    return true;
};

const pickAndCommitSb3 = async ({
    message,
    author,
    onProgress,
    vm
}) => {
    const file = await pickSb3File();
    const buffer = await file.arrayBuffer();

    return commitSb3({
        sb3ArrayBuffer: buffer,
        message,
        author,
        onProgress,
        vm
    });
};

export {
    getDefaultAuthor,
    setDefaultAuthor,
    ensureParentDir,
    getRepoStatus,
    getCurrentProjectBranch,
    getRepoChanges,
    getFs,
    initRepo,
    repoExists,
    createBranch,
    checkoutBranch,
    checkoutBranchAndRestore,
    listBranches,
    isInHistory,
    readLog,
    restoreCommitChanges,
    restoreProjectFromCurrentRef,
    resolveEditorMergeBinary,
    readSnapshotAtCommit,
    recallHistorySounds,
    getBranchLogs,
    computeCommitGraph,
    deleteRepo,
    deleteBranch,
    commitProject,
    collectExportableObjectOids,
    collectReachableObjectOids,
    measureRepoHistory,
    mergeBranchesPreview,
    mergeBranchesApply,
    addRemote,
    removeRemote,
    getRemotes,
    push,
    pull,
    buildRepoZip,
    stageAll,
    exportRepoToZip,
    createRepoBackup,
    downloadRepoZip,
    commitSb3,
    pickAndCommitSb3,
    embedRepoIntoSb3Blob,
    importRepoFromSb3,
    cloneRepo,
    cloneRepoFromArchive,
    cloneRepoFromHistory,
    corsProxyForUrl,
    repoHasFractch,
    startEditorMerge,
    completeEditorMerge,
    abortEditorMerge,
    getPendingMerge,
    readWorktreeFile,
    writeWorktreeFile,
    readReadme,
    writeReadme,
    REPO_DIR,
    git
};
