import JSZip from '@turbowarp/jszip';
import {
    abortEditorMerge,
    buildRepoZip,
    commitProject,
    recallHistorySounds,
    createRepoBackup,
    collectExportableObjectOids,
    collectReachableObjectOids,
    completeEditorMerge,
    computeCommitGraph,
    ensureParentDir,
    getDefaultAuthor,
    getFs,
    getRepoChanges,
    git,
    initRepo,
    isInHistory,
    readLog,
    measureRepoHistory,
    readWorktreeFile,
    repoExists,
    stageAll,
    resolveEditorMergeBinary,
    startEditorMerge,
    writeWorktreeFile,
    REPO_DIR
} from './browser-git.js';
import {
    buildSb3FromFractchTree, projectFilesFromSb3, worktreeAssetPaths, writeProjectToFractchTree
} from './fractch-tree.js';
import {metaFromSavedCloud} from '../../modules/cloud-server';
import {
    KEPT_ROOT_FILES, MAX_MWP_UNCOMPRESSED_BYTES, MWP_COMPACT_VERSION, MWP_FORMAT, MWP_MANIFEST, MWP_VERSION, NO_LIMITS,
    checkHistoryPaths, confirmLeavingHistory, createHistoryCheck, isMwpArchive, isTooLarge, loadMwp, openAnySize,
    readEntry, safeArchivePath
} from '../../modules/project-file';
import {buildWorktreeDelta, validBranchName} from '../../modules/project-history';
import {getMistWarpAuthor} from '../rotur/identity.js';
import {findStoredAssets, listStoredAssets} from './stored-assets.js';
import {appendUnifiedHunks} from './unified-diff.js';
import {
    computeLineDiff,
    getChangedFilesBetweenCommits,
    listFilesInTree
} from './git-diff.js';

const TEXT_FILE = /\.(fractch|json|txt|md|gitignore)$/i;
const READABLE_FILE = new RegExp(
    '(?:^|/)(?:\\.gitignore|README(?:\\.[^/]*)?)$|' +
    '\\.(?:fractch|json|txt|md|js|jsx|ts|tsx|css|html|svg|xml|ya?ml|osl|oip)$',
    'i'
);
const MAX_READABLE_FILE_BYTES = 5 * 1024 * 1024;
const MAX_MEDIA_PREVIEW_BYTES = 25 * 1024 * 1024;
const MEDIA_TYPES = {
    svg: 'image/svg+xml',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    ico: 'image/x-icon',
    wav: 'audio/wav',
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    flac: 'audio/flac',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime'
};

const mediaTypeForPath = path => MEDIA_TYPES[path.split('.')
    .pop()
    .toLowerCase()] || '';

const LONGEST_HISTORY_CHECK_MS = 1500;

const removeDiffDirectory = async (pfs, path) => {
    let stat;
    try {
        stat = await pfs.stat(path);
    } catch (e) {
        return;
    }
    if (!stat.isDirectory()) {
        await pfs.unlink(path);
        return;
    }
    const entries = await pfs.readdir(path);
    await Promise.all(entries.map(entry => removeDiffDirectory(pfs, `${path}/${entry}`)));
    await pfs.rmdir(path);
};

const unpackMwp = async (input, destinationDir, anySize) => {
    const {zip, manifest, paths, derived} = await loadMwp(input, {anySize});
    const moved = checkHistoryPaths(paths, manifest.branch);
    const limits = anySize ? NO_LIMITS : {};
    const fs = getFs();
    const pfs = fs.promises;
    const staging = `${destinationDir}-import-${Date.now()}-${Math.random().toString(36)
        .slice(2)}`;
    const backup = `${staging}-previous`;
    let previousMoved = false;
    try {
        await pfs.mkdir(staging);
        const history = createHistoryCheck(limits);
        let left = anySize ? Infinity : MAX_MWP_UNCOMPRESSED_BYTES;
        for (const path of paths) {
            if (path === MWP_MANIFEST) continue;
            // Compact archives materialize their worktree from Git after validation.
            if (manifest.worktree === false && !path.startsWith('.git/')) continue;
            const data = await readEntry(zip.files[path], left);
            left -= data.byteLength;
            if (path.startsWith('.git/')) history.add(path, data);
            const destination = `${staging}/${moved.get(path) ?? path}`;
            await ensureParentDir(pfs, destination);
            await pfs.writeFile(destination, data);
        }
        await history.finish();
        if (derived && manifest.projectFolder) {
            await git.init({fs, dir: staging, defaultBranch: 'main'});
            await stageAll(fs, staging);
            await git.commit({fs, dir: staging, message: 'Open project files', author: getDefaultAuthor()});
        } else if (manifest.worktreeBlobs) {
            for (const path of paths) {
                if (path === MWP_MANIFEST || path.startsWith('.git/')) continue;
                await git.writeBlob({fs, dir: staging, blob: await pfs.readFile(`${staging}/${path}`)});
            }
        }
        const branch = await git.currentBranch({fs, dir: staging, fullname: false});
        if (!validBranchName(branch)) {
            throw new Error(derived ?
                'This MistWarp project has a detached HEAD and no saved branch' :
                'MistWarp manifest branch disagrees with HEAD');
        }
        if (!derived && branch !== manifest.branch) {
            throw new Error('MistWarp manifest branch disagrees with HEAD');
        }
        // The API serves a layered history with the newest layer's delta
        // manifest on top. That archive is complete once every ref resolves,
        // so only a bare delta without its base objects is rejected here.
        try {
            await measureRepoHistory(staging, {costOf: history.costOf, limits});
        } catch (error) {
            if (manifest.delta && !isTooLarge(error)) {
                throw new Error('A history delta must be combined with its base before importing');
            }
            throw error;
        }
        manifest.delta = false;
        manifest.baseHead = null;
        manifest.head = await git.resolveRef({fs, dir: staging, ref: 'HEAD'});
        manifest.branch = branch;
        if (manifest.worktree === false) {
            await git.checkout({fs, dir: staging, ref: branch, force: true});
        } else if (!paths.includes('.gitignore')) {
            const {tree} = await git.readTree({fs, dir: staging, oid: manifest.head});
            const ignore = tree.find(entry => entry.path === '.gitignore' && entry.type === 'blob');
            if (ignore) {
                const {blob} = await git.readBlob({fs, dir: staging, oid: ignore.oid});
                await pfs.writeFile(`${staging}/.gitignore`, blob);
                await git.resetIndex({fs, dir: staging, filepath: '.gitignore'});
            }
        }
        let existingDirectory = false;
        try {
            await pfs.stat(destinationDir);
            existingDirectory = true;
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }
        if (existingDirectory) {
            await pfs.rename(destinationDir, backup);
            previousMoved = true;
        }
        try {
            await pfs.rename(staging, destinationDir);
        } catch (error) {
            if (previousMoved) await pfs.rename(backup, destinationDir);
            previousMoved = false;
            throw error;
        }
        if (previousMoved) await removeDiffDirectory(pfs, backup);
        return manifest;
    } finally {
        await removeDiffDirectory(pfs, staging);
    }
};

const importMwp = (input, destinationDir = REPO_DIR) => (
    openAnySize(input, anySize => unpackMwp(input, destinationDir, anySize))
);

const checkoutMwpBranch = async branch => {
    if (!validBranchName(branch)) {
        throw new Error('Invalid MistWarp branch name');
    }
    const fs = getFs();
    const branches = await git.listBranches({fs, dir: REPO_DIR});
    if (!branches.includes(branch)) throw new Error(`History is missing branch ${branch}; reload it before saving`);
    if (await git.currentBranch({fs, dir: REPO_DIR, fullname: false}) !== branch) {
        await git.checkout({fs, dir: REPO_DIR, ref: branch});
    }
};

const addMwpHistory = async (input, ref, requestedHead, anySize) => {
    const {zip, manifest, paths} = await loadMwp(input, {anySize});
    const limits = anySize ? NO_LIMITS : {};
    const fs = getFs();
    const pfs = fs.promises;
    const objectPaths = paths.filter(path => path.startsWith('.git/objects/'));
    checkHistoryPaths(objectPaths);
    const history = createHistoryCheck(limits);
    const objects = new Map();
    let left = anySize ? Infinity : MAX_MWP_UNCOMPRESSED_BYTES;
    for (const path of objectPaths) {
        const data = await readEntry(zip.files[path], left);
        left -= data.byteLength;
        history.add(path, data);
        objects.set(path, data);
    }
    await history.finish();
    const head = requestedHead || manifest.head;
    const added = [];
    try {
        for (const [path, data] of objects) {
            const destination = `${REPO_DIR}/${path}`;
            if (await pfs.stat(destination).catch(() => null)) continue;
            await ensureParentDir(pfs, destination);
            await pfs.writeFile(destination, data);
            added.push(destination);
        }
        await measureRepoHistory(REPO_DIR, {heads: [head], keepIncomplete: true, costOf: history.costOf, limits});
    } catch (error) {
        for (const destination of added) await pfs.unlink(destination);
        throw error;
    }
    await git.readCommit({fs, dir: REPO_DIR, oid: head});
    await git.writeRef({fs, dir: REPO_DIR, ref: `refs/heads/${ref}`, value: head, force: true});
    return manifest;
};

const attachMwpHistory = (input, ref, requestedHead) => (
    openAnySize(input, anySize => addMwpHistory(input, ref, requestedHead, anySize))
);

const commitSummary = item => ({
    sha: item.oid,
    message: item.commit.message,
    author: item.commit.author?.name || '',
    date: item.commit.author?.timestamp ? item.commit.author.timestamp * 1000 : 0
});

const shallowRepoMeta = async ({dir, branch, head, baseHead, baseHistory}) => {
    const local = [];
    let oid = head;
    while (oid && oid !== baseHead && local.length < 50) {
        const entry = await git.readCommit({fs: getFs(), dir, oid});
        local.push({oid, commit: entry.commit});
        oid = (entry.commit.parent || [])[0] || '';
    }
    if (oid !== baseHead) throw new Error('The shallow remix history does not reach its recorded base');

    const inheritedCommits = (baseHistory?.commits || []).filter(item =>
        !local.some(localItem => localItem.oid === (item.sha || item.oid))
    );
    const inheritedGraph = baseHistory?.graph || {branches: [], branchLogs: [], nodes: []};
    const localNodes = local.map(item => ({
        sha: item.oid,
        message: item.commit.message,
        author: item.commit.author?.name || '',
        date: item.commit.author?.timestamp ? item.commit.author.timestamp * 1000 : 0,
        parents: item.commit.parent || [],
        branches: item.oid === head ? [branch] : []
    }));
    const inheritedNodes = (inheritedGraph.nodes || []).filter(item =>
        !local.some(localItem => localItem.oid === (item.sha || item.oid))
    );
    const inheritedBranch = (inheritedGraph.branchLogs || []).find(item => item.branch === branch);
    const branchOids = [
        ...local.map(item => item.oid),
        ...((inheritedBranch && inheritedBranch.oids) || (baseHead ? [baseHead] : []))
    ].filter((item, index, items) => item && items.indexOf(item) === index);
    const branchLogs = (inheritedGraph.branchLogs || []).filter(item => item.branch !== branch);
    branchLogs.push({branch, oids: branchOids});
    const branches = [...new Set([branch, ...(inheritedGraph.branches || [])])];
    return {
        branch,
        head,
        graph: {branches, branchLogs, nodes: [...localNodes, ...inheritedNodes]},
        commits: [...local.map(commitSummary), ...inheritedCommits]
    };
};

const missingHistory = cause => Object.assign(new Error('A file is missing from the local history.'), {
    code: 'history_unavailable', cause
});

const readingHistory = async read => {
    try {
        return await read();
    } catch (error) {
        if (error.code === 'history_diverged' || error instanceof DOMException) throw error;
        throw missingHistory(error);
    }
};

const currentRepoMeta = async ({dir, baseHead = '', baseHistory = null}) => {
    const fs = getFs();
    const branch = await git.currentBranch({fs, dir, fullname: false});
    if (!validBranchName(branch)) {
        throw Object.assign(new Error('Choose a branch in Project history before saving.'), {code: 'history_diverged'});
    }
    const head = await git.resolveRef({fs, dir, ref: 'HEAD'});
    if (baseHead || dir !== REPO_DIR) return shallowRepoMeta({dir, branch, head, baseHead, baseHistory});
    const log = await readLog({dir, ref: `refs/heads/${branch}`, depth: 50});
    const rawGraph = await computeCommitGraph({depth: 100});
    const graph = {
        branches: rawGraph.branches,
        branchLogs: rawGraph.branchLogs,
        nodes: rawGraph.nodes.map(item => ({
            sha: item.oid,
            message: item.commit.message,
            author: item.commit.author?.name || '',
            date: item.commit.author?.timestamp ? item.commit.author.timestamp * 1000 : 0,
            parents: item.parents || [],
            branches: item.branches || []
        }))
    };
    return {
        branch,
        head,
        graph,
        commits: log.map(commitSummary)
    };
};

const collectHistory = async ({
    dir, cloud = false, baseHead = '', assumeBaseKnown = false, baseHistory = null, knownBaseHeads = []
}) => {
    const repo = await currentRepoMeta({
        dir,
        baseHead: assumeBaseKnown ? baseHead : '',
        baseHistory
    });
    const delta = Boolean(baseHead);
    const fs = getFs();
    const branches = new Set([...await git.listBranches({fs, dir}), repo.branch]);
    const heads = new Map();
    for (const branch of branches) heads.set(branch, await git.resolveRef({fs, dir, ref: `refs/heads/${branch}`}));
    const savedHeads = new Set([baseHead, ...knownBaseHeads].filter(Boolean));
    const reuseHistory = cloud && delta && Array.from(heads.values()).every(oid => savedHeads.has(oid));
    const known = assumeBaseKnown || reuseHistory ? savedHeads :
        (delta ? await collectExportableObjectOids(baseHead) : new Set());
    const requiredObjects = new Set();
    for (const head of heads.values()) {
        if (known.has(head)) continue;
        const objects = dir === REPO_DIR ?
            await collectExportableObjectOids(head, known) :
            await collectReachableObjectOids(head, known, dir, {verifyBlobs: false});
        for (const oid of objects) {
            requiredObjects.add(oid);
            known.add(oid);
        }
    }
    return {repo, heads, requiredObjects};
};

const exportCurrentMwp = async (metadata, {
    baseHead = '', includeWorktree = false, assumeBaseKnown = false, baseHistory = null, knownBaseHeads = [],
    worktreeAssetRefs = null, compact = false, cloud = false, completeRefs = false, savedCloud = null, dir = REPO_DIR,
    storedFiles = null
} = {}) => {
    const delta = Boolean(baseHead);
    const {repo, heads, requiredObjects} = await readingHistory(() => collectHistory({
        dir, cloud, baseHead, assumeBaseKnown, baseHistory, knownBaseHeads
    }));
    const leftOut = cloud && storedFiles ? await findStoredAssets(
        storedFiles, requiredObjects,
        includeWorktree && !delta ? await worktreeAssetPaths(storedFiles) : new Map()
    ) : new Map();
    const referencedAssets = {};
    const report = {omittedBlobs: 0};
    const zip = await buildRepoZip({
        dir,
        cloud,
        includeGitDir: true,
        includeWorktree,
        includeObjectOids: delta || cloud ? requiredObjects : null,
        worktreeAssetRefs: delta && includeWorktree ? worktreeAssetRefs : null,
        referencedAssets,
        omitWorktreeBlobs: compact && !delta,
        report,
        heads,
        requiredObjects,
        leftOut
    });
    listStoredAssets(zip, leftOut);
    if (cloud && assumeBaseKnown) zip.remove('.git/config');
    const manifest = {
        format: MWP_FORMAT,
        ...(delta && completeRefs && !assumeBaseKnown ? {completeRefs: true} : {}),
        version: report.omittedBlobs ? MWP_COMPACT_VERSION : MWP_VERSION,
        ...(report.omittedBlobs ? {worktreeBlobs: true} : {}),
        createdWith: 'MistWarp',
        ...(savedCloud && !cloud ? {savedCloud} : {}),
        projectId: metadata.projectId || null,
        remixParent: metadata.remixParent || null,
        baseCommit: metadata.baseCommit || null,
        branch: repo.branch,
        head: repo.head,
        worktree: includeWorktree,
        baseHead: delta ? baseHead : null,
        delta,
        commits: repo.commits,
        graph: repo.graph
    };
    zip.file(MWP_MANIFEST, JSON.stringify(Object.keys(referencedAssets).length ?
        {...manifest, worktreeAssets: referencedAssets} : manifest, null, 2));
    const blob = await zip.generateAsync({
        type: 'blob',
        mimeType: 'application/x-mistwarp-project',
        compression: 'DEFLATE',
        compressionOptions: {level: 6}
    });
    return {blob, manifest, leftOut};
};

// Inspection must preserve uncommitted files and incomplete repositories too.
const preserveCurrentRepo = () => createRepoBackup();

const packageMwp = async ({
    vm, sb3Files, projectId, remixParent, baseCommit, remoteHead, branch = 'main', additionalParents = [],
    message = 'Save project', commitChanges = true, requireChanges = false, baseHistory = null,
    referenceStoredAssets = false, leaveOutStoredAssets = false, allowLoss = true, compact = false, cloud = false,
    completeRefs = false,
    dir = REPO_DIR, onRollback, savedHeads = [], savedCloud = null, leaveHistory = false,
    ignoreRules = null
}) => {
    // Cloud history records the Rotur account. A save to the user's computer
    // uploads nothing, so it falls back to the local author when signed out.
    const resolveAuthor = () => {
        if (!projectId) return getDefaultAuthor();
        if (commitChanges) return getMistWarpAuthor();
        return getMistWarpAuthor().catch(() => getDefaultAuthor());
    };
    let shallowBase = dir !== REPO_DIR && Boolean(remoteHead);
    let includeWorktree = !commitChanges;
    if (!(await repoExists(dir))) {
        if (remixParent && !remoteHead && !leaveHistory) {
            throw new Error('Remix history is unavailable; reload its inherited history before saving');
        }
        const restore = onRollback && dir === REPO_DIR ? await createRepoBackup() : null;
        const initialParent = remoteHead || '';
        const initialParents = [initialParent, ...additionalParents].filter(Boolean);
        await initRepo({
            dir,
            defaultBranch: branch,
            vm,
            sb3Files,
            initialMessage: message,
            initialParent,
            initialParents,
            author: await resolveAuthor(),
            allowLoss: allowLoss || !commitChanges,
            ignoreRules
        });
        if (restore) {
            const fs = getFs();
            const head = await git.resolveRef({fs, dir, ref: 'HEAD'});
            onRollback(async () => {
                if (await git.resolveRef({fs, dir, ref: 'HEAD'}) === head &&
                    (await git.listBranches({fs, dir})).length === 1) await restore();
            });
        }
        shallowBase = Boolean(initialParent);
    } else if ((vm || sb3Files) && commitChanges) {
        try {
            await commitProject({
                vm, dir, sb3Files, message, author: await resolveAuthor(), rememberAuthor: false, allowLoss, onRollback
            });
        } catch (error) {
            if (!/No changes to commit/.test(error.message || '')) throw error;
            if (requireChanges) {
                const noChanges = new Error('No files changed in this commit.');
                noChanges.code = 'no_changes';
                throw noChanges;
            }
            if (remoteHead) includeWorktree = true;
        }
    } else if (vm || sb3Files) {
        // A non-committing save still needs the current editor snapshot. Keep
        // HEAD and the index intact so these edits remain uncommitted on import.
        if (!sb3Files) await recallHistorySounds(vm);
        await writeProjectToFractchTree({vm, sb3Files, fs: getFs().promises, dir: REPO_DIR});
    }
    return exportCurrentMwp(
        {projectId, remixParent, baseCommit},
        {
            dir,
            cloud,
            completeRefs,
            baseHead: remoteHead,
            includeWorktree,
            assumeBaseKnown: shallowBase,
            baseHistory,
            knownBaseHeads: shallowBase ? [...additionalParents, ...savedHeads] : savedHeads,
            worktreeAssetRefs: referenceStoredAssets && !commitChanges && remoteHead && sb3Files ?
                await worktreeAssetPaths(sb3Files) : null,
            compact,
            savedCloud,
            storedFiles: leaveOutStoredAssets ? sb3Files : null
        }
    );
};

const prepareMwp = async (options = {}) => {
    const {vm, sb3Files, projectId, remoteHead, branch = 'main', remixParent, baseCommit, shallow, cloud} = options;
    if (remoteHead && (shallow || !(await repoExists()))) {
        if (options.commitChanges === false) {
            const {files} = await projectFilesFromSb3({vm, sb3Files});
            const delta = await buildWorktreeDelta({
                projectId,
                branch,
                remoteHead,
                remixParent,
                baseCommit,
                files,
                assetRefs: options.referenceStoredAssets && sb3Files ? await worktreeAssetPaths(sb3Files) : null
            });
            return {...delta, shallow: true};
        }
        if (shallow || cloud) {
            const dir = `${REPO_DIR}-save-${Date.now()}`;
            try {
                let savedHeads = [];
                if (options.loadBaseWorkspace) {
                    const manifest = await importMwp(await options.loadBaseWorkspace(), dir);
                    if (manifest.head !== remoteHead || manifest.branch !== branch) {
                        throw Object.assign(new Error('The saved history changed before the commit.'), {
                            code: 'head_changed'
                        });
                    }
                    savedHeads = (manifest.graph?.branchLogs || []).map(entry => entry?.oids?.[0]).filter(Boolean);
                }
                const result = await packageMwp({...options, dir, savedHeads, onRollback: null});
                return {...result, shallow: true};
            } finally {
                await removeDiffDirectory(getFs().promises, dir);
            }
        }
    }
    if (cloud && await repoExists()) {
        const fs = getFs();
        const current = await git.currentBranch({fs, dir: REPO_DIR, fullname: false});
        if (!validBranchName(current)) {
            throw Object.assign(new Error('Choose a branch in Project history before saving.'),
                {code: 'history_diverged'});
        }
        if (remoteHead && current === branch) {
            const oid = await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'});
            if (!await isInHistory(remoteHead, oid)) {
                throw Object.assign(new Error('This branch is missing saved commits.'), {code: 'history_diverged'});
            }
        }
    }
    return packageMwp(options);
};

const packageWithoutHistory = async options => {
    const {promises} = getFs();
    const branch = await git.currentBranch({fs: getFs(), dir: REPO_DIR, fullname: false}).catch(() => '');
    const dir = `${REPO_DIR}-save-${Date.now()}`;
    try {
        await promises.mkdir(dir);
        const kept = {};
        for (const name of KEPT_ROOT_FILES) {
            const path = `${REPO_DIR}/${name}`;
            const found = await promises.stat(path).catch(error => {
                if (error.code !== 'ENOENT') throw error;
            });
            if (!found) continue;
            const data = await promises.readFile(path);
            if (!data) throw new Error(`Could not read ${name}`);
            kept[name] = data;
        }
        if (kept['README.md']) await promises.writeFile(`${dir}/README.md`, kept['README.md']);
        const result = await packageMwp({
            ...options,
            dir,
            branch: validBranchName(branch) ? branch : 'main',
            baseCommit: null,
            savedHeads: [],
            onRollback: null,
            leaveHistory: true,
            ignoreRules: kept['.gitignore']
        });
        return {...result, shallow: true, withoutHistory: true};
    } finally {
        await removeDiffDirectory(promises, dir);
    }
};

const isHistoryDamaged = async () => {
    const isUnreadable = () => readingHistory(() => collectHistory({dir: REPO_DIR})).then(
        () => false, error => error.code === 'history_unavailable'
    );
    try {
        if (!(await repoExists()) || !(await isUnreadable())) return false;
        await getFs().promises.readFile(`${REPO_DIR}/.git/HEAD`);
    } catch (error) {
        if (error.code !== 'ENOENT') return false;
    }
    return isUnreadable();
};

const askToLeaveHistory = async () => {
    const leave = await confirmLeavingHistory();
    if (leave !== false) return Boolean(leave);
    throw Object.assign(missingHistory(), {name: 'AbortError'});
};

const checkHistoryBeforeSave = async () => {
    const damaged = await Promise.race([
        isHistoryDamaged(),
        new Promise(resolve => setTimeout(() => resolve(false), LONGEST_HISTORY_CHECK_MS))
    ]);
    return damaged && askToLeaveHistory();
};

const createMwp = async options => {
    const canLeaveHistory = Boolean(options?.vm || options?.sb3Files) &&
        !options.remoteHead && !options.replaceHistory;
    if (canLeaveHistory && options.leaveHistory && await isHistoryDamaged()) return packageWithoutHistory(options);
    try {
        return await prepareMwp(options);
    } catch (error) {
        if (canLeaveHistory && await isHistoryDamaged() && await askToLeaveHistory()) {
            return packageWithoutHistory(options);
        }
        if (options?.cloud && ['NotFoundError', 'ENOENT', 'ReadObjectFail'].includes(error.code)) {
            throw missingHistory(error);
        }
        throw error;
    }
};

const buildSb3FromCurrentRepo = async ({savedCloud} = {}) => {
    try {
        const legacySnapshot = await readWorktreeFile('project.sb3');
        return new Blob([legacySnapshot], {type: 'application/x.scratch.sb3'});
    } catch (e) {
        // API-generated baseline histories use the legacy binary snapshot.
    }
    const bytes = await buildSb3FromFractchTree({
        fs: getFs().promises, dir: REPO_DIR, meta: metaFromSavedCloud(savedCloud)
    });
    return new Blob([bytes], {type: 'application/x.scratch.sb3'});
};

const bytesEqual = (a, b) => {
    if (!a || !b || a.byteLength !== b.byteLength) return false;
    for (let i = 0; i < a.byteLength; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
};


const buildProjectArtifactsFromFileEntries = async files => {
    const pfs = getFs().promises;
    const tempDir = `${REPO_DIR}-materialize-${Date.now()}-${Math.random().toString(36)
        .slice(2)}`;
    const treeZip = new JSZip();
    try {
        await pfs.mkdir(tempDir);
        for (const file of files || []) {
            if (!safeArchivePath(file.path) || !(file.data instanceof Uint8Array)) {
                throw new Error('The server returned an invalid project tree');
            }
            const destination = `${tempDir}/${file.path}`;
            await ensureParentDir(pfs, destination);
            await pfs.writeFile(destination, file.data);
            treeZip.file(file.path, file.data);
        }
        const legacy = (files || []).find(file => file.path === 'project.sb3');
        const bytes = legacy ? legacy.data : await buildSb3FromFractchTree({fs: pfs, dir: tempDir});
        const tree = await treeZip.generateAsync({type: 'blob', compression: 'DEFLATE'});
        return {sb3: new Blob([bytes], {type: 'application/x.scratch.sb3'}), tree};
    } finally {
        await removeDiffDirectory(pfs, tempDir);
    }
};

const buildSb3FromFileEntries = async files => (await buildProjectArtifactsFromFileEntries(files)).sb3;

const listDiffDirectory = async (pfs, root, current = root) => {
    const paths = [];
    for (const entry of await pfs.readdir(current)) {
        const fullPath = `${current}/${entry}`;
        const stat = await pfs.stat(fullPath);
        if (stat.isDirectory()) {
            paths.push(...await listDiffDirectory(pfs, root, fullPath));
        } else {
            paths.push(fullPath.slice(root.length + 1));
        }
    }
    return paths;
};

// Convert the single project.sb3 blob used by old commits into the same file
// representation as modern Fractch commits. This is intentionally exposed for
// the commit viewer's narrow legacy-bridge path, where downloading the full MWP
// archive would also transfer every unrelated Git object.
const normalizeLegacySb3Snapshot = async snapshot => {
    const fs = getFs();
    const pfs = fs.promises;
    const tempDir = `${REPO_DIR}-legacy-${Date.now()}-${Math.random().toString(36)
        .slice(2)}`;
    try {
        await pfs.mkdir(tempDir);
        const bytes = snapshot instanceof Uint8Array ? snapshot : new Uint8Array(snapshot);
        await writeProjectToFractchTree({sb3ArrayBuffer: bytes, fs: pfs, dir: tempDir});
        const files = [];
        for (const path of await listDiffDirectory(pfs, tempDir)) {
            const raw = await pfs.readFile(`${tempDir}/${path}`);
            const data = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
            const {oid} = await git.hashBlob({object: data});
            files.push({path, oid, size: data.byteLength, data});
        }
        return files;
    } finally {
        await removeDiffDirectory(pfs, tempDir);
    }
};

const commitTreeFiles = async (fs, oid) => {
    const commit = await git.readCommit({fs, dir: REPO_DIR, oid});
    return listFilesInTree({fs, dir: REPO_DIR, treeOid: commit.commit.tree});
};

// Older histories stored one project.sb3 blob. New histories store the same
// project as Fractch source files. Convert the old side before comparing them,
// otherwise the format migration makes every source line look newly added.
const normalizedLegacyChanges = async (base, head) => {
    const fs = getFs();
    const pfs = fs.promises;
    const [baseTree, headTree] = await Promise.all([
        commitTreeFiles(fs, base),
        commitTreeFiles(fs, head)
    ]);
    if (!baseTree.some(file => file.path === 'project.sb3') ||
        headTree.some(file => file.path === 'project.sb3')) return null;

    const tempDir = `${REPO_DIR}-diff-${Date.now()}-${Math.random().toString(36)
        .slice(2)}`;
    try {
        await pfs.mkdir(tempDir);
        const {blob} = await git.readBlob({fs, dir: REPO_DIR, oid: base, filepath: 'project.sb3'});
        const snapshot = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
        await writeProjectToFractchTree({sb3ArrayBuffer: snapshot, fs: pfs, dir: tempDir});

        const before = new Map();
        for (const path of await listDiffDirectory(pfs, tempDir)) {
            const data = await pfs.readFile(`${tempDir}/${path}`);
            before.set(path, data instanceof Uint8Array ? data : new Uint8Array(data));
        }
        for (const entry of baseTree) {
            if (entry.path === 'project.sb3' || before.has(entry.path)) continue;
            const {blob: data} = await git.readBlob({fs, dir: REPO_DIR, oid: base, filepath: entry.path});
            before.set(entry.path, data instanceof Uint8Array ? data : new Uint8Array(data));
        }

        const after = new Map();
        for (const entry of headTree) {
            const {blob: data} = await git.readBlob({fs, dir: REPO_DIR, oid: head, filepath: entry.path});
            after.set(entry.path, data instanceof Uint8Array ? data : new Uint8Array(data));
        }

        const changes = [];
        for (const path of new Set([...before.keys(), ...after.keys()])) {
            const oldData = before.get(path) || null;
            const newData = after.get(path) || null;
            if (oldData && newData && bytesEqual(oldData, newData)) continue;
            changes.push({
                path,
                type: oldData ? (newData ? 'modified' : 'removed') : 'added',
                oidA: oldData ? 'normalized' : null,
                oidB: newData ? 'normalized' : null,
                before: oldData,
                after: newData
            });
        }
        return changes;
    } finally {
        await removeDiffDirectory(pfs, tempDir);
    }
};

const normalizedLegacyRootChanges = async head => {
    const fs = getFs();
    const pfs = fs.promises;
    const headTree = await commitTreeFiles(fs, head);
    if (!headTree.some(file => file.path === 'project.sb3')) return null;
    const tempDir = `${REPO_DIR}-root-diff-${Date.now()}-${Math.random().toString(36)
        .slice(2)}`;
    try {
        await pfs.mkdir(tempDir);
        const {blob} = await git.readBlob({fs, dir: REPO_DIR, oid: head, filepath: 'project.sb3'});
        const snapshot = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
        await writeProjectToFractchTree({sb3ArrayBuffer: snapshot, fs: pfs, dir: tempDir});
        const changes = [];
        for (const path of await listDiffDirectory(pfs, tempDir)) {
            const data = await pfs.readFile(`${tempDir}/${path}`);
            changes.push({
                path,
                type: 'added',
                oidA: null,
                oidB: 'normalized',
                before: null,
                after: data instanceof Uint8Array ? data : new Uint8Array(data)
            });
        }
        return changes;
    } finally {
        await removeDiffDirectory(pfs, tempDir);
    }
};

const blobAtCommit = async (commitOid, filepath) => {
    try {
        const {blob} = await git.readBlob({fs: getFs(), dir: REPO_DIR, oid: commitOid, filepath});
        return blob instanceof Uint8Array ? blob : new Uint8Array(blob);
    } catch (e) {
        return null;
    }
};

const collectCommitChanges = async (base, head, {root = false} = {}) => {
    const fs = getFs();
    let changed = null;
    if (root) {
        try {
            changed = await normalizedLegacyRootChanges(head);
        } catch (error) {
            console.warn('Could not normalize the legacy root commit:', error);
        }
    }
    try {
        if (!changed && base) changed = await normalizedLegacyChanges(base, head);
    } catch (error) {
        console.warn('Could not normalize the legacy project diff:', error);
    }
    if (!changed && !base) {
        const treeOid = (await git.readCommit({fs, dir: REPO_DIR, oid: head})).commit.tree;
        changed = (await listFilesInTree({fs, dir: REPO_DIR, treeOid}))
            .map(file => ({path: file.path, type: 'added', oidA: null, oidB: file.oid}));
    }
    if (!changed) {
        changed = await getChangedFilesBetweenCommits({fs, dir: REPO_DIR, oidA: base, oidB: head});
    }
    const changes = [];
    for (const file of changed) {
        const before = file.before || (file.oidA && base ? await blobAtCommit(base, file.path) : null);
        const after = file.after || (file.oidB ? await blobAtCommit(head, file.path) : null);
        changes.push({path: file.path, type: file.type, before, after});
    }
    return changes;
};

const isTextPath = path => TEXT_FILE.test(path);

const decodeText = bytes => (bytes ? new TextDecoder().decode(bytes) : '');

const diffTextFromChanges = async changes => {
    const sections = [];
    for (const file of changes) {
        if (!isTextPath(file.path)) {
            sections.push([
                `diff --mwp a/${file.path} b/${file.path}`,
                file.type === 'added' ? '--- /dev/null' : `--- a/${file.path}`,
                file.type === 'removed' ? '+++ /dev/null' : `+++ b/${file.path}`,
                'Binary file changed'
            ].join('\n'));
            continue;
        }
        const result = await computeLineDiff(decodeText(file.before), decodeText(file.after));
        if (!(result.hunks || []).length) continue;
        const lines = [
            `diff --mwp a/${file.path} b/${file.path}`,
            file.type === 'added' ? '--- /dev/null' : `--- a/${file.path}`,
            file.type === 'removed' ? '+++ /dev/null' : `+++ b/${file.path}`
        ];
        appendUnifiedHunks(lines, result);
        sections.push(lines.join('\n'));
    }
    return sections.join('\n');
};

const diffForCommits = async (base, head, options) =>
    diffTextFromChanges(await collectCommitChanges(base, head, options));

let activeMerge = null;

const prepareMwpPull = async ({target, source, pullId, baseCommit, headCommit}) => {
    const targetManifest = await importMwp(target);
    const sourceRef = `mwp-pr-${String(pullId).replace(/[^a-zA-Z0-9._-]/g, '')}`;
    const sourceManifest = await attachMwpHistory(source, sourceRef, headCommit);
    const base = baseCommit || sourceManifest.baseCommit || targetManifest.head;
    const head = headCommit || sourceManifest.head;
    if (base && base !== targetManifest.head) {
        try {
            await git.readCommit({fs: getFs(), dir: REPO_DIR, oid: base});
        } catch (error) {
            throw new Error('The remix does not contain the recorded parent commit');
        }
    }
    const diff = await diffForCommits(base, head);
    return {diff, sourceRef, sourceManifest, targetManifest};
};

const restorePreviousRepo = previous => previous();

const restoreMwpVersionInternal = async ({workspace, oid, message} = {}) => {
    if (!workspace || !oid) throw new Error('Choose a version to restore');
    const previous = await preserveCurrentRepo();
    try {
        const manifest = await importMwp(workspace);
        const fs = getFs();
        const branch = await git.currentBranch({fs, dir: REPO_DIR, fullname: false}) || manifest.branch || 'main';
        const head = await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'});
        if (head === oid) throw new Error('This is already the current version');
        const target = await git.readCommit({fs, dir: REPO_DIR, oid});
        const author = await getMistWarpAuthor();
        const identity = {
            ...author,
            timestamp: Math.floor(Date.now() / 1000),
            timezoneOffset: new Date().getTimezoneOffset()
        };
        const restoredHead = await git.writeCommit({
            fs,
            dir: REPO_DIR,
            commit: {
                tree: target.commit.tree,
                parent: [head],
                author: identity,
                committer: identity,
                message: message || `Restored version ${oid.slice(0, 7)}`
            }
        });
        await git.writeRef({
            fs,
            dir: REPO_DIR,
            ref: `refs/heads/${branch}`,
            value: restoredHead,
            force: true
        });
        await git.checkout({fs, dir: REPO_DIR, ref: branch, force: true});
        const mwp = await exportCurrentMwp({
            projectId: manifest.projectId,
            remixParent: manifest.remixParent,
            baseCommit: manifest.baseCommit
        });
        const sb3 = await buildSb3FromCurrentRepo();
        return {mwp: mwp.blob, sb3, manifest: mwp.manifest, expectedHead: head};
    } finally {
        await restorePreviousRepo(previous);
    }
};

const inspectMwpPullInternal = async options => {
    const previous = await preserveCurrentRepo();
    try {
        return await prepareMwpPull(options);
    } finally {
        await restorePreviousRepo(previous);
    }
};

const inspectMwpCommitInternal = async ({workspace, oid, parentOid = ''}) => {
    if (!workspace || !oid) throw new Error('Choose a commit to inspect');
    const previous = await preserveCurrentRepo();
    try {
        await importMwp(workspace);
        const entry = await git.readCommit({fs: getFs(), dir: REPO_DIR, oid});
        const parents = entry.commit.parent || [];
        let parent = parentOid || parents[0] || '';
        let root = false;
        if (!parent) {
            root = true;
            const fs = getFs();
            const tree = await git.writeTree({fs, dir: REPO_DIR, tree: []});
            const identity = {
                name: 'MistWarp',
                email: 'history@mistwarp.local',
                timestamp: 1,
                timezoneOffset: 0
            };
            parent = await git.writeCommit({
                fs,
                dir: REPO_DIR,
                commit: {tree, parent: [], author: identity, committer: identity, message: 'Empty project'}
            });
        }
        const diff = await diffForCommits(parent, oid, {root});
        return {diff, oid, commit: entry.commit, parent, root};
    } finally {
        await restorePreviousRepo(previous);
    }
};

const inspectMwpFilesInternal = async ({workspace, oid = ''}) => {
    if (!workspace) throw new Error('This project does not have a saved file archive');
    const previous = await preserveCurrentRepo();
    try {
        const manifest = await importMwp(workspace);
        const head = oid || manifest.head || await git.resolveRef({fs: getFs(), dir: REPO_DIR, ref: 'HEAD'});
        const fs = getFs();
        const commit = await git.readCommit({fs, dir: REPO_DIR, oid: head});
        const entries = await listFilesInTree({fs, dir: REPO_DIR, treeOid: commit.commit.tree});
        const files = [];
        for (const entry of entries) {
            const {blob} = await git.readBlob({fs, dir: REPO_DIR, oid: head, filepath: entry.path});
            const bytes = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
            const readable = bytes.byteLength <= MAX_READABLE_FILE_BYTES &&
                (READABLE_FILE.test(entry.path) || !bytes.slice(0, 8000).includes(0));
            const mediaType = mediaTypeForPath(entry.path);
            files.push({
                path: entry.path,
                oid: entry.oid,
                size: bytes.byteLength,
                binary: !readable,
                text: readable ? new TextDecoder().decode(bytes) : null,
                mediaType,
                media: mediaType && bytes.byteLength <= MAX_MEDIA_PREVIEW_BYTES ? bytes : null
            });
        }
        return {head, files};
    } finally {
        await restorePreviousRepo(previous);
    }
};

const startMwpMergeInternal = async ({target, source, pullId, baseCommit, headCommit}) => {
    const author = await getMistWarpAuthor();
    const previous = await preserveCurrentRepo();
    try {
        const inspected = await prepareMwpPull({target, source, pullId, baseCommit, headCommit});
        const {diff, sourceRef, sourceManifest, targetManifest} = inspected;
        const result = await startEditorMerge({
            ours: targetManifest.branch,
            theirs: sourceRef,
            author
        });
        const conflicts = [];
        for (const path of result.conflicts || []) {
            const data = await readWorktreeFile(path);
            conflicts.push({path, content: new TextDecoder().decode(data)});
        }
        activeMerge = {pullId, targetManifest, sourceManifest, sourceRef, merged: result.merged, previous};
        return {
            diff,
            conflicts,
            binaryConflicts: result.binaryConflicts || [],
            merged: result.merged,
            expectedHead: targetManifest.head
        };
    } catch (error) {
        await restorePreviousRepo(previous);
        throw error;
    }
};

const updateMergeConflict = (path, content) => writeWorktreeFile(path, new TextEncoder().encode(content));
const chooseMergeBinary = (path, choice) => resolveEditorMergeBinary(path, choice);

const finishMwpMerge = async () => {
    if (!activeMerge) throw new Error('No pull request merge is active');
    let head;
    if (activeMerge.merged) {
        head = await git.resolveRef({fs: getFs(), dir: REPO_DIR, ref: 'HEAD'});
    } else {
        head = await completeEditorMerge({author: await getMistWarpAuthor()});
    }
    const mwp = await exportCurrentMwp({
        projectId: activeMerge.targetManifest.projectId,
        remixParent: activeMerge.targetManifest.remixParent,
        baseCommit: activeMerge.targetManifest.baseCommit
    });
    const sb3 = await buildSb3FromCurrentRepo();
    const result = {mwp: mwp.blob, sb3, head, manifest: mwp.manifest};
    await restorePreviousRepo(activeMerge.previous);
    // The active merge is intentionally cleared only after its repository has been restored.
    // eslint-disable-next-line require-atomic-updates
    activeMerge = null;
    return result;
};

const cancelMwpMerge = async () => {
    const merge = activeMerge;
    activeMerge = null;
    if (merge && !merge.merged) await abortEditorMerge();
    if (merge) await restorePreviousRepo(merge.previous);
};

let inspectionQueue = Promise.resolve();
const queueInspection = operation => {
    const result = inspectionQueue.then(() => {
        if (activeMerge) throw new Error('Finish or cancel the current merge before opening another history view.');
        return operation();
    });
    inspectionQueue = result.catch(() => {});
    return result;
};
const restoreMwpVersion = options => queueInspection(() => restoreMwpVersionInternal(options));
const inspectMwpPull = options => queueInspection(() => inspectMwpPullInternal(options));
const inspectMwpCommit = options => queueInspection(() => inspectMwpCommitInternal(options));
const inspectMwpFiles = options => queueInspection(() => inspectMwpFilesInternal(options));

const historyResult = async changes => {
    const fileTexts = {};
    const assets = {};
    for (const file of changes) {
        if (/\.fractch$/i.test(file.path)) {
            fileTexts[file.path] = {before: decodeText(file.before), after: decodeText(file.after)};
        }
        if (!isTextPath(file.path)) {
            assets[file.path] = {
                old: file.before,
                new: file.after,
                mediaType: mediaTypeForPath(file.path)
            };
        }
    }
    return {
        diff: await diffTextFromChanges(changes),
        fileTexts,
        assets,
        files: changes.map(({path, type}) => ({path, type}))
    };
};

const inspectHistoryCommit = ({oid, baseOid = null, isCurrent = null}) => queueInspection(async () => {
    if (isCurrent && !isCurrent()) return null;
    if (!oid) throw new Error('Choose a commit to inspect');
    const entry = await git.readCommit({fs: getFs(), dir: REPO_DIR, oid});
    const parents = entry.commit.parent || [];
    const base = baseOid === null ? (parents[0] || '') : baseOid;
    const changes = await collectCommitChanges(base, oid, {root: !base});
    return {...await historyResult(changes), oid, base};
});

const inspectHistoryWorktree = ({vm, status = null, isCurrent = null}) => queueInspection(async () => {
    if (isCurrent && !isCurrent()) return null;
    const fs = getFs();
    const head = await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'});
    const changes = [];
    for (const {filepath} of status || await getRepoChanges(vm)) {
        const before = await blobAtCommit(head, filepath);
        let after = null;
        try {
            after = await readWorktreeFile(filepath);
        } catch (e) {
            after = null;
        }
        if (!before && !after) continue;
        changes.push({
            path: filepath,
            type: before && after ? 'modified' : (after ? 'added' : 'removed'),
            before,
            after
        });
    }
    return {...await historyResult(changes), base: head};
});
const startMwpMerge = options => queueInspection(() => startMwpMergeInternal(options));

export {
    MWP_FORMAT,
    MWP_VERSION,
    attachMwpHistory,
    buildProjectArtifactsFromFileEntries,
    buildSb3FromFileEntries,
    buildSb3FromCurrentRepo,
    cancelMwpMerge,
    checkoutMwpBranch,
    chooseMergeBinary,
    checkHistoryBeforeSave,
    createMwp,
    exportCurrentMwp,
    finishMwpMerge,
    importMwp,
    inspectHistoryCommit,
    inspectHistoryWorktree,
    inspectMwpCommit,
    inspectMwpFiles,
    inspectMwpPull,
    isMwpArchive,
    loadMwp,
    normalizeLegacySb3Snapshot,
    restoreMwpVersion,
    startMwpMerge,
    updateMergeConflict
};
