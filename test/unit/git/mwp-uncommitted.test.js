import JSZip from '@turbowarp/jszip';

jest.mock('@isomorphic-git/lightning-fs', () => class TestFs {
    constructor () {
        const fs = require('fs');
        const os = require('os');
        const path = require('path');
        this.root = fs.mkdtempSync(path.join(os.tmpdir(), 'mistwarp-uncommitted-test-'));
        this.promises = {};
        for (const method of ['stat', 'lstat', 'readFile', 'writeFile', 'mkdir', 'rmdir', 'readdir', 'unlink', 'chmod', 'readlink']) {
            this.promises[method] = async (name, ...args) => fs.promises[method](path.join(this.root, name), ...args);
        }
        this.promises.symlink = async (target, name) => fs.promises.symlink(target, path.join(this.root, name));
        this.promises.rename = (from, to) => fs.promises.rename(path.join(this.root, from), path.join(this.root, to));
    }
});
jest.mock('../../../src/lib/rotur/identity.js', () => ({
    getMistWarpAuthor: jest.fn(() => Promise.reject(new Error('Sign in to Rotur before saving a MistWarp project')))
}));

const {git, getFs, REPO_DIR, deleteRepo} = require('../../../src/lib/git/browser-git.js');
const {getMistWarpAuthor} = require('../../../src/lib/rotur/identity.js');
const {checkHistoryBeforeSave, createMwp, importMwp, buildSb3FromCurrentRepo} = require('../../../src/lib/git/mwp.js');
const {installCloudIdentity, savedCloudOf} = require('../../../src/modules/cloud-server');
const {installProjectMetadata} = require('../../../src/modules/project-metadata');
const {setSizeQuestion} = require('../../../src/modules/project-file');
const bytes = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
});
const projectFiles = value => ({
    'project.json': JSON.stringify({
        targets: [{
            isStage: true,
            name: 'Stage',
            variables: {score: ['score', value]},
            lists: {},
            broadcasts: {},
            blocks: {},
            comments: {},
            currentCostume: 0,
            costumes: [],
            sounds: [],
            volume: 100
        }],
        monitors: [],
        extensions: [],
        meta: {semver: '3.0.0', vm: '0.2.0', agent: 'test'}
    })
});
const source = (kind, value) => {
    const sb3Files = projectFiles(value);
    if (kind === 'sb3Files') return {sb3Files};
    return {vm: {saveProjectSb3: async () => {
        const zip = new JSZip();
        for (const [name, data] of Object.entries(sb3Files)) zip.file(name, data);
        return zip.generateAsync({type: 'arraybuffer'});
    }}};
};

beforeEach(() => deleteRepo());
afterAll(() => require('fs').rmSync(getFs().root, {recursive: true, force: true}));

test.each(['vm', 'sb3Files'])('repeated MWP saves preserve uncommitted %s edits when reopened', async kind => {
    const initial = await createMwp({...source(kind, 0), commitChanges: false});
    const head = initial.manifest.head;
    const fs = getFs();
    await git.branch({fs, dir: REPO_DIR, ref: 'other'});

    for (const value of [42, 99]) {
        const index = await fs.promises.readFile(`${REPO_DIR}/.git/index`);
        const saved = await createMwp({...source(kind, value), commitChanges: false});
        expect(saved.manifest.head).toBe(head);
        expect(saved.manifest.worktree).toBe(true);
        expect(await fs.promises.readFile(`${REPO_DIR}/.git/index`)).toEqual(index);

        // Open the file with no existing repository, as on another computer.
        await deleteRepo();
        await importMwp(await bytes(saved.blob));
        const zip = await JSZip.loadAsync(await bytes(await buildSb3FromCurrentRepo()));
        const project = JSON.parse(await zip.file('project.json').async('text'));
        expect(Object.values(project.targets[0].variables)).toContainEqual(['score', value]);
        expect(await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'})).toBe(head);
        expect(await git.resolveRef({fs, dir: REPO_DIR, ref: 'other'})).toBe(head);
        expect(await git.log({fs, dir: REPO_DIR})).toHaveLength(1);
        const status = await git.statusMatrix({fs, dir: REPO_DIR});
        expect(status.some(([, committed, worktree]) => committed !== worktree)).toBe(true);
    }
});

test('MWP files retain uncommitted scripts and costume bytes, and remove deleted sprites', async () => {
    const initial = await createMwp({sb3Files: projectFiles(0), commitChanges: false});
    for (const message of ['first edit', 'second edit', null]) {
        const files = projectFiles(0);
        const project = JSON.parse(files['project.json']);
        let costume;
        if (message) {
            costume = `<svg xmlns="http://www.w3.org/2000/svg"><text>${message}</text></svg>`;
            const assetId = require('crypto').createHash('md5')
                .update(costume)
                .digest('hex');
            project.targets.push({
                isStage: false,
                name: 'New sprite',
                variables: {},
                lists: {},
                broadcasts: {},
                comments: {},
                currentCostume: 0,
                costumes: [{
                    assetId,
                    md5ext: `${assetId}.svg`,
                    dataFormat: 'svg',
                    name: 'New costume',
                    rotationCenterX: 0,
                    rotationCenterY: 0,
                    bitmapResolution: 1
                }],
                sounds: [],
                volume: 100,
                visible: true,
                x: 10,
                y: 20,
                size: 100,
                direction: 90,
                draggable: false,
                rotationStyle: 'all around',
                blocks: {
                    start: {opcode: 'event_whenflagclicked',
                        next: 'say',
                        parent: null,
                        inputs: {},
                        fields: {},
                        shadow: false,
                        topLevel: true,
                        x: 0,
                        y: 0},
                    say: {opcode: 'looks_say',
                        next: null,
                        parent: 'start',
                        inputs: {MESSAGE: [1, [10, message]]},
                        fields: {},
                        shadow: false,
                        topLevel: false}
                }
            });
            files[`${assetId}.svg`] = costume;
        }
        files['project.json'] = JSON.stringify(project);
        const saved = await createMwp({sb3Files: files, commitChanges: false});
        await deleteRepo();
        await importMwp(await bytes(saved.blob));
        const zip = await JSZip.loadAsync(await bytes(await buildSb3FromCurrentRepo()));
        const reopened = JSON.parse(await zip.file('project.json').async('text'));
        expect(reopened.targets).toHaveLength(message ? 2 : 1);
        if (message) {
            const sprite = reopened.targets.find(target => target.name === 'New sprite');
            expect(Object.values(sprite.blocks)).toEqual(expect.arrayContaining([
                expect.objectContaining({opcode: 'event_whenflagclicked'}),
                expect.objectContaining({opcode: 'looks_say', inputs: {MESSAGE: [1, [10, message]]}})
            ]));
            expect(await zip.file(sprite.costumes[0].md5ext).async('text')).toBe(costume);
        } else {
            expect(Object.keys(zip.files).filter(path => path.endsWith('.svg') &&
                path !== 'c3d7ff782edb43ba0e0a79849362613c.svg')).toHaveLength(0);
        }
        expect(saved.manifest.head).toBe(initial.manifest.head);
    }
});

test('MWP files preserve embedded custom extension source', async () => {
    const files = projectFiles(0);
    const project = JSON.parse(files['project.json']);
    const extensionSource = 'const extensionSource = true;';
    project.extensions = ['custom'];
    project.extensionURLs = {
        custom: `data:application/javascript,${encodeURIComponent(extensionSource)}`
    };
    files['project.json'] = JSON.stringify(project);

    const saved = await createMwp({sb3Files: files, commitChanges: false});
    const archive = await JSZip.loadAsync(await bytes(saved.blob));
    expect(await archive.file('extensions/custom.js').async('text')).toBe(extensionSource);

    await deleteRepo();
    await importMwp(await bytes(saved.blob));
    const rebuilt = await JSZip.loadAsync(await bytes(await buildSb3FromCurrentRepo()));
    const reopened = JSON.parse(await rebuilt.file('project.json').async('text'));
    const savedUrl = reopened.extensionURLs.custom;
    const reopenedSource = savedUrl.includes(';base64,') ?
        Buffer.from(savedUrl.slice(savedUrl.indexOf(',') + 1), 'base64').toString('utf8') :
        decodeURIComponent(savedUrl.slice(savedUrl.indexOf(',') + 1));
    expect(reopenedSource).toBe(extensionSource);
});

test('browsing another project preserves uncommitted files and incomplete repositories', async () => {
    const {inspectMwpFiles} = require('../../../src/lib/git/mwp.js');
    const archive = await createMwp({sb3Files: projectFiles(0), commitChanges: false});
    const workspace = await bytes(archive.blob);
    const fs = getFs();
    const scratchFile = `${REPO_DIR}/unsaved.txt`;
    await fs.promises.writeFile(scratchFile, 'Uncommitted work');
    const head = await fs.promises.readFile(`${REPO_DIR}/.git/HEAD`);
    const index = await fs.promises.readFile(`${REPO_DIR}/.git/index`);
    await inspectMwpFiles({workspace});
    expect(String(await fs.promises.readFile(scratchFile))).toBe('Uncommitted work');
    expect(await fs.promises.readFile(`${REPO_DIR}/.git/HEAD`)).toEqual(head);
    expect(await fs.promises.readFile(`${REPO_DIR}/.git/index`)).toEqual(index);

    // A half-initialized repo cannot be exported as an MWP, but must still survive inspection.
    await deleteRepo();
    await fs.promises.mkdir(REPO_DIR);
    await fs.promises.writeFile(scratchFile, 'Work before the first commit');
    await inspectMwpFiles({workspace});
    expect(String(await fs.promises.readFile(scratchFile))).toBe('Work before the first commit');
    expect(await fs.promises.readdir(REPO_DIR)).toEqual(['unsaved.txt']);
});

test('saving a cloud project to the computer does not need a Rotur sign-in', async () => {
    const saved = await createMwp({sb3Files: projectFiles(0), projectId: 'p1', commitChanges: false});
    expect(saved.manifest.projectId).toBe('p1');
    const [entry] = await git.log({fs: getFs(), dir: REPO_DIR, depth: 1});
    expect(entry.commit.author.name).toBe('User');
    await expect(createMwp({sb3Files: projectFiles(1), projectId: 'p1'})).rejects.toThrow('Sign in to Rotur');
});

const signedIn = () => require('../../../src/lib/rotur/identity.js').getMistWarpAuthor
    .mockResolvedValueOnce({name: 'Ana', email: 'ana@example.org'});

test.each([false, true])('saving before history loads leaves the open repository alone, commit %s', async commitChanges => {
    const {manifest: initial} = await createMwp({sb3Files: projectFiles(0)});
    const remoteHead = '1'.repeat(40);
    const fs = getFs();
    const index = await fs.promises.readFile(`${REPO_DIR}/.git/index`);
    if (commitChanges) signedIn();
    const saved = await createMwp({
        projectId: 'p1',
        sb3Files: projectFiles(9),
        branch: 'art/draft',
        remoteHead,
        shallow: true,
        cloud: true,
        commitChanges,
        message: 'New level'
    });
    const zip = await JSZip.loadAsync(await bytes(saved.blob));
    expect(saved.manifest).toMatchObject({
        worktree: !commitChanges, baseHead: remoteHead, branch: 'art/draft', delta: true
    });
    expect(await zip.file('.git/HEAD').async('text')).toContain('ref: refs/heads/art/draft');
    expect(await zip.file('.git/refs/heads/art/draft').async('text')).toContain(saved.manifest.head);
    if (commitChanges) {
        expect(saved.manifest.head).not.toBe(remoteHead);
        expect(saved.manifest.commits[0]).toMatchObject({message: expect.stringContaining('New level')});
        expect(saved.manifest.graph.nodes[0].parents).toEqual([remoteHead]);
    } else {
        expect(saved.manifest.head).toBe(remoteHead);
        expect(Object.keys(zip.files).some(name => name.startsWith('.git/objects/'))).toBe(false);
        expect(Object.keys(zip.files).some(name => name.endsWith('.fractch'))).toBe(true);
    }
    expect(await fs.promises.readFile(`${REPO_DIR}/.git/index`)).toEqual(index);
    expect(await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'})).toBe(initial.head);
    expect(await fs.promises.readdir('/')).toEqual(['repo']);
});

test('previous partial saves missing the generated ignore file open without a phantom deletion', async () => {
    const {getRepoChanges} = require('../../../src/lib/git/browser-git.js');
    const saved = await createMwp({sb3Files: projectFiles(1), commitChanges: false});
    const archive = await JSZip.loadAsync(await bytes(saved.blob));
    archive.remove('.gitignore');
    await importMwp(await archive.generateAsync({type: 'arraybuffer'}));
    expect(await getRepoChanges({saveProjectSb3DontZip: () => projectFiles(1)})).toEqual([]);
    expect(await getFs().promises.readFile(`${REPO_DIR}/.gitignore`, 'utf8')).toBe('');
});

test('a cold commit preserves project notes without importing the saved repository into the editor', async () => {
    const fs = getFs();
    const {writeReadme} = require('../../../src/lib/git/browser-git.js');
    await createMwp({sb3Files: projectFiles(1)});
    await writeReadme('Keep my notes');
    const base = await createMwp({sb3Files: projectFiles(2)});
    await deleteRepo();
    const editor = await createMwp({sb3Files: projectFiles(7)});
    const loadBaseWorkspace = jest.fn(async () => base.blob);
    signedIn();
    const saved = await createMwp({
        projectId: 'with-notes',
        sb3Files: projectFiles(3),
        remoteHead: base.manifest.head,
        branch: base.manifest.branch,
        shallow: true,
        cloud: true,
        loadBaseWorkspace
    });
    expect(loadBaseWorkspace).toHaveBeenCalledTimes(1);
    expect(await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'})).toBe(editor.manifest.head);
    expect(await fs.promises.readdir('/')).toEqual(['repo']);
    const merged = await JSZip.loadAsync(await bytes(base.blob));
    const delta = await JSZip.loadAsync(await bytes(saved.blob));
    for (const [path, entry] of Object.entries(delta.files)) {
        if (!entry.dir) merged.file(path, await entry.async('uint8array'));
    }
    await importMwp(await merged.generateAsync({type: 'arraybuffer'}));
    expect(await fs.promises.readFile(`${REPO_DIR}/README.md`, 'utf8')).toBe('Keep my notes');
    const [tip] = await git.log({fs, dir: REPO_DIR, depth: 1});
    expect(tip.commit.parent).toEqual([base.manifest.head]);
});

test('a failed initial upload on an empty cloud project leaves the first commit retryable', async () => {
    let rollback;
    const options = {
        projectId: 'empty',
        sb3Files: projectFiles(8),
        cloud: true,
        requireChanges: true,
        message: 'First level',
        onRollback: undo => {
            rollback = undo;
        }
    };
    signedIn();
    await createMwp(options);
    expect(rollback).toEqual(expect.any(Function));
    await rollback();
    signedIn();
    const saved = await createMwp(options);
    expect(saved.manifest.graph.nodes).toHaveLength(1);
    expect(saved.manifest.graph.nodes[0].parents).toEqual([]);
    expect(saved.manifest.commits[0].message.trim()).toBe('First level');
});

test('missing tree data during commit staging is recoverable from the save window', async () => {
    const {manifest} = await createMwp({sb3Files: projectFiles(0)});
    const fs = getFs();
    const {commit: {tree}} = await git.readCommit({fs, dir: REPO_DIR, oid: manifest.head});
    await fs.promises.unlink(`${REPO_DIR}/.git/objects/${tree.slice(0, 2)}/${tree.slice(2)}`);
    signedIn();
    await expect(createMwp({
        projectId: 'p1',
        sb3Files: projectFiles(5),
        remoteHead: manifest.head,
        cloud: true
    })).rejects.toMatchObject({code: 'history_unavailable'});
});

test('an index rewritten later cannot hide same-size worktree edits made in one second', async () => {
    const {getRepoChanges} = require('../../../src/lib/git/browser-git.js');
    const fs = getFs();
    const original = fs.promises;
    fs.promises = Object.create(original);
    const timestamp = 1700000000000;
    fs.promises.lstat = async path => {
        const info = await original.lstat(path);
        if (info.isFile() && !path.includes('/.git/')) {
            Object.assign(info, {mtimeMs: timestamp, ctimeMs: timestamp});
        }
        return info;
    };
    fs.promises.stat = async path => {
        const info = await original.stat(path);
        if (path.endsWith('/.git/index')) info.mtimeMs = timestamp + 2000;
        return info;
    };
    try {
        const {manifest} = await createMwp({sb3Files: projectFiles(0)});
        const vm = {saveProjectSb3DontZip: () => projectFiles(5)};
        expect(await getRepoChanges(vm)).toContainEqual(expect.objectContaining({description: 'modified'}));
        signedIn();
        const retry = await createMwp({
            sb3Files: projectFiles(5),
            commitChanges: true,
            requireChanges: true,
            message: 'Change score'
        });
        expect(retry.manifest.head).not.toBe(manifest.head);
        expect(await getRepoChanges(vm)).toEqual([]);
    } finally {
        fs.promises = original;
    }
});

test('a failed upload restores the old ref and index without losing edits or breaking retry', async () => {
    const {manifest: initial} = await createMwp({sb3Files: projectFiles(0)});
    const fs = getFs();
    const index = await fs.promises.readFile(`${REPO_DIR}/.git/index`);
    let rollback;
    const options = {
        projectId: 'p1',
        sb3Files: projectFiles(5),
        branch: 'main',
        remoteHead: initial.head,
        cloud: true,
        commitChanges: true,
        requireChanges: true,
        message: 'First level',
        onRollback: undo => {
            rollback = undo;
        }
    };
    signedIn();
    const saved = await createMwp(options);
    expect(saved.manifest.head).not.toBe(initial.head);
    await rollback();
    expect(await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'})).toBe(initial.head);
    expect(await fs.promises.readFile(`${REPO_DIR}/.git/index`)).toEqual(index);
    const {getRepoChanges} = require('../../../src/lib/git/browser-git.js');
    const status = await getRepoChanges({saveProjectSb3DontZip: () => projectFiles(5)});
    expect(status).toEqual(expect.arrayContaining([expect.objectContaining({description: 'modified'})]));
    signedIn();
    const retry = await createMwp(options);
    expect(retry.manifest.graph.nodes.find(node => node.sha === retry.manifest.head).parents).toEqual([initial.head]);
    expect(await git.log({fs, dir: REPO_DIR})).toHaveLength(2);
});

test('restoring an older snapshot makes a forward commit on the active branch', async () => {
    const {restoreCommitChanges} = require('../../../src/lib/git/browser-git.js');
    const {manifest: first} = await createMwp({sb3Files: projectFiles(1)});
    const {manifest: second} = await createMwp({sb3Files: projectFiles(2)});
    const vm = {quit: jest.fn(), loadProject: jest.fn()};
    await restoreCommitChanges({vm, oid: first.head});
    const fs = getFs();
    expect(await git.currentBranch({fs, dir: REPO_DIR})).toBe('main');
    expect(await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'})).toBe(second.head);
    const zip = await JSZip.loadAsync(vm.loadProject.mock.calls[0][0]);
    const restored = JSON.parse(await zip.file('project.json').async('text'));
    expect(Object.values(restored.targets[0].variables)).toContainEqual(['score', 1]);
    const {manifest} = await createMwp({
        cloud: true, remoteHead: second.head, branch: 'main', sb3Files: projectFiles(1), message: 'Restore score'
    });
    expect(manifest.graph.nodes.find(node => node.sha === manifest.head).parents).toEqual([second.head]);
    expect(await git.log({fs, dir: REPO_DIR})).toHaveLength(3);
});

test('a detached or rewound branch cannot masquerade as another saved branch', async () => {
    const {manifest: first} = await createMwp({sb3Files: projectFiles(1)});
    const {manifest: second} = await createMwp({sb3Files: projectFiles(2)});
    const fs = getFs();
    await git.writeRef({fs, dir: REPO_DIR, ref: 'refs/heads/main', value: first.head, force: true});
    const options = {
        cloud: true, remoteHead: second.head, branch: 'main', sb3Files: projectFiles(3), commitChanges: false
    };
    await expect(createMwp(options)).rejects.toMatchObject({code: 'history_diverged'});
    await git.writeRef({fs, dir: REPO_DIR, ref: 'HEAD', value: first.head, force: true});
    await expect(createMwp(options)).rejects.toMatchObject({code: 'history_diverged'});
});

test('cloud exports expand packed objects and refs without uploading tracking refs or losing a branch', async () => {
    const {collectReachableObjectOids} = require('../../../src/lib/git/browser-git.js');
    const {manifest: original} = await createMwp({sb3Files: projectFiles(0)});
    const fs = getFs();
    const dir = REPO_DIR;
    const head = original.head;
    const oids = [...await collectReachableObjectOids(head)];
    const {filename} = await git.packObjects({fs, dir, oids, write: true});
    await git.indexPack({fs, dir, filepath: `.git/objects/pack/${filename}`});
    for (const oid of oids) {
        await fs.promises.unlink(`${dir}/.git/objects/${oid.slice(0, 2)}/${oid.slice(2)}`);
    }
    await fs.promises.writeFile(`${dir}/.git/packed-refs`, `${head} refs/heads/art\n${head} refs/tags/v1\n`);
    await git.writeRef({fs, dir, ref: 'refs/remotes/origin/main', value: head});
    const saved = await createMwp({sb3Files: projectFiles(3), cloud: true, commitChanges: false});
    const archive = await JSZip.loadAsync(await bytes(saved.blob));
    expect(archive.file('.git/packed-refs')).toBeNull();
    expect(archive.file('.git/refs/remotes/origin/main')).toBeNull();
    expect(archive.file('.git/refs/tags/v1')).toBeNull();
    expect(archive.file('.git/refs/heads/art')).not.toBeNull();
    expect(Object.keys(archive.files).some(path => path.startsWith('.git/objects/pack/'))).toBe(false);
    await deleteRepo();
    await importMwp(await bytes(saved.blob));
    expect(await git.resolveRef({fs, dir, ref: 'art'})).toBe(head);
    expect(await git.resolveRef({fs, dir, ref: 'main'})).toBe(head);
});

test('switching to a sibling branch never rewrites main and deleting unique work is blocked', async () => {
    const {createBranch, deleteBranch} = require('../../../src/lib/git/browser-git.js');
    const {manifest: initial} = await createMwp({sb3Files: projectFiles(1)});
    const fs = getFs();
    const dir = REPO_DIR;
    await createBranch({ref: 'sprite'});
    await createBranch({ref: 'merged'});
    const {manifest: main} = await createMwp({sb3Files: projectFiles(2)});
    await git.checkout({fs, dir, ref: 'sprite', force: true});
    const options = {
        sb3Files: projectFiles(3), branch: 'main', cloud: true, completeRefs: true, remoteHead: main.head
    };
    const {manifest} = await createMwp(options);
    expect(manifest.branch).toBe('sprite');
    expect(manifest.graph.nodes.find(node => node.sha === manifest.head).parents).toEqual([initial.head]);
    await expect(deleteBranch('main')).rejects.toThrow('unique commits');
    await deleteBranch('merged');
    const saved = await createMwp({...options, commitChanges: false});
    expect(saved.manifest.completeRefs).toBe(true);
    const archive = await JSZip.loadAsync(await bytes(saved.blob));
    expect(archive.file('.git/refs/heads/merged')).toBeNull();
    expect((await archive.file('.git/refs/heads/main').async('text')).trim()).toBe(main.head);
    expect((await archive.file('.git/refs/heads/sprite').async('text')).trim()).toBe(manifest.head);
});

const makeCommit = async (files, message) => {
    const {stageAll} = require('../../../src/lib/git/browser-git.js');
    const fs = getFs();
    const dir = REPO_DIR;
    for (const [path, value] of Object.entries(files)) {
        if (value === null) await fs.promises.unlink(`${dir}/${path}`);
        else await fs.promises.writeFile(`${dir}/${path}`, value);
    }
    await stageAll(fs, dir);
    return git.commit({fs, dir, message, author: {name: 'Ana', email: 'ana@example.org'}});
};

test('merge previews protect independent edits, nested conflicts, deletions and exact binary content', async () => {
    const {checkoutBranch, createBranch, mergeBranchesApply, mergeBranchesPreview} =
        require('../../../src/lib/git/browser-git.js');
    const fs = getFs();
    const dir = REPO_DIR;
    await git.init({fs, dir, defaultBranch: 'main'});
    await fs.promises.mkdir(`${dir}/scripts`);
    const base = await makeCommit({
        'scripts/common.txt': 'start\ncenter\nend\n',
        'scripts/conflict.txt': 'same\n',
        'obsolete.txt': 'present\n',
        'image.png': new Uint8Array([128, 0, 1])
    }, 'base');
    await createBranch({ref: 'art'});
    const main = await makeCommit({
        'scripts/common.txt': 'main\ncenter\nend\n',
        'scripts/conflict.txt': 'ours\n',
        'obsolete.txt': null,
        'image.png': new Uint8Array([129, 0, 2])
    }, 'main changes');
    await checkoutBranch('art');
    const art = await makeCommit({
        'scripts/common.txt': 'start\ncenter\nart\n',
        'scripts/conflict.txt': 'theirs\n',
        'obsolete.txt': 'edit\n',
        'image.png': new Uint8Array([130, 0, 3]),
        'new.txt': 'art only'
    }, 'art changes');
    await checkoutBranch('main');
    const branches = {ours: 'main', theirs: 'art'};
    const preview = await mergeBranchesPreview(branches);
    expect(preview.baseOid).toBe(base);
    expect(preview.deletedBy).toEqual({'obsolete.txt': 'ours'});
    expect(preview.conflicts.sort()).toEqual(['image.png', 'obsolete.txt', 'scripts/conflict.txt']);
    await expect(mergeBranchesApply({...branches, preview, resolutions: {}})).rejects.toThrow('Choose');
    expect(await git.resolveRef({fs, dir, ref: 'HEAD'})).toBe(main);
    const resolutions = {'scripts/conflict.txt': 'theirs', 'obsolete.txt': 'ours', 'image.png': 'theirs'};
    await mergeBranchesApply({...branches, preview, resolutions});
    const [merged] = await git.log({fs, dir, depth: 1});
    expect(merged.commit.parent).toEqual([main, art]);
    const read = path => fs.promises.readFile(`${dir}/${path}`);
    expect(String(await read('scripts/common.txt'))).toBe('main\ncenter\nart\n');
    expect(String(await read('scripts/conflict.txt'))).toBe('theirs\n');
    expect(String(await read('new.txt'))).toBe('art only');
    expect([...await read('image.png')]).toEqual([130, 0, 3]);
    await expect(read('obsolete.txt')).rejects.toMatchObject({code: 'ENOENT'});
    await expect(mergeBranchesPreview(branches)).resolves.toMatchObject({alreadyMerged: true});
});

test('a merge must match its preview and a fast forward creates no extra commit', async () => {
    const {checkoutBranch, createBranch, mergeBranchesApply, mergeBranchesPreview} =
        require('../../../src/lib/git/browser-git.js');
    const fs = getFs();
    const dir = REPO_DIR;
    await git.init({fs, dir, defaultBranch: 'main'});
    await makeCommit({'file.txt': 'version 1'}, 'base');
    await createBranch({ref: 'art', checkout: true});
    await makeCommit({'file.txt': 'version 2'}, 'edit');
    await checkoutBranch('main');
    const branches = {ours: 'main', theirs: 'art'};
    const stale = await mergeBranchesPreview(branches);
    expect(stale.fastForward).toBe(true);
    await checkoutBranch('art');
    const latest = await makeCommit({'file.txt': 'version 3'}, 'edit again');
    await checkoutBranch('main');
    await expect(mergeBranchesApply({...branches, preview: stale})).rejects.toThrow('Preview the merge again');
    const preview = await mergeBranchesPreview(branches);
    await mergeBranchesApply({...branches, preview});
    expect(await git.resolveRef({fs, dir, ref: 'HEAD'})).toBe(latest);
    expect(String(await fs.promises.readFile(`${dir}/file.txt`))).toBe('version 3');
});

test('removing a connection updates Git config and drops approval for that URL', async () => {
    const {addRemote, getRemotes, removeRemote} = require('../../../src/lib/git/browser-git.js');
    const {projectSession} = require('../../../src/modules/project-session');
    const vm = {};
    const state = projectSession(vm);
    state.requireExplicitPush = true;
    await createMwp({sb3Files: projectFiles(0), commitChanges: false});
    const url = 'https://git.rotur.dev/sam/firefly.git';
    await addRemote({vm, name: 'origin', url});
    await addRemote({vm, name: 'backup', url});
    expect(state.approvedRemotes.has(url)).toBe(true);
    await removeRemote({vm, name: 'origin'});
    expect(await getRemotes(vm)).toEqual([{name: 'backup', url}]);
    expect(state.approvedRemotes.has(url)).toBe(true);
    await removeRemote({vm, name: 'backup'});
    expect(await getRemotes(vm)).toEqual([]);
    expect(state.approvedRemotes.has(url)).toBe(false);
});

test('creating a branch only changes the live branch room when it also checks out', async () => {
    const {createBranch} = require('../../../src/lib/git/browser-git.js');
    await createMwp({sb3Files: projectFiles(0), commitChanges: false});
    const events = [];
    const record = event => events.push(event.type);
    window.addEventListener('mw:branch-changing', record);
    window.addEventListener('mw:branch-changed', record);
    try {
        await createBranch({ref: 'other'});
        expect(events).toEqual([]);
        await createBranch({ref: 'dusk', checkout: true});
        expect(events).toEqual(['mw:branch-changing', 'mw:branch-changed']);
        expect(await git.currentBranch({fs: getFs(), dir: REPO_DIR})).toBe('dusk');
    } finally {
        window.removeEventListener('mw:branch-changing', record);
        window.removeEventListener('mw:branch-changed', record);
    }
});

test('plain saves skip the object store when the server has every tip, but include new branch objects', async () => {
    const {manifest: initial} = await createMwp({sb3Files: projectFiles(1)});
    const fs = getFs();
    await git.branch({fs, dir: REPO_DIR, ref: 'dusk'});
    const {manifest: next} = await createMwp({sb3Files: projectFiles(2)});
    const options = {
        cloud: true, remoteHead: next.head, branch: 'main', sb3Files: projectFiles(3), commitChanges: false
    };
    const readdir = jest.spyOn(require('fs').promises, 'readdir');
    try {
        const saved = await createMwp({...options, savedHeads: [initial.head]});
        expect(readdir).toHaveBeenCalledWith(expect.stringMatching(/\/repo\/\.git$/));
        expect(readdir).not.toHaveBeenCalledWith(expect.stringMatching(/\/repo\/\.git\/objects$/));
        const zip = await JSZip.loadAsync(await bytes(saved.blob));
        expect(Object.keys(zip.files).some(path => path.startsWith('.git/objects/'))).toBe(false);
        expect(await zip.file('.git/refs/heads/dusk').async('text')).toContain(initial.head);
    } finally {
        readdir.mockRestore();
    }
    await git.checkout({fs, dir: REPO_DIR, ref: 'dusk', force: true});
    const {manifest: dusk} = await createMwp({sb3Files: projectFiles(4)});
    const updated = await createMwp({...options, savedHeads: [initial.head]});
    const delta = await JSZip.loadAsync(await bytes(updated.blob));
    expect(delta.file(`.git/objects/${dusk.head.slice(0, 2)}/${dusk.head.slice(2)}`)).toBeTruthy();
});

test('a missing local branch object routes cloud saves to recovery', async () => {
    const {manifest} = await createMwp({sb3Files: projectFiles(1)});
    const path = `${REPO_DIR}/.git/objects/${manifest.head.slice(0, 2)}/${manifest.head.slice(2)}`;
    await getFs().promises.unlink(path);
    await expect(createMwp({
        cloud: true, remoteHead: manifest.head, branch: 'main', sb3Files: projectFiles(2), commitChanges: false
    })).rejects.toMatchObject({code: 'history_unavailable'});
});

describe('the cloud server in a file saved to the computer', () => {
    const id = 'a'.repeat(20);
    const vmWith = meta => {
        const handlers = new Map();
        const vm = {registerProjectMetadata: (key, handler) => handlers.set(key, handler)};
        installProjectMetadata(vm);
        installCloudIdentity(vm);
        handlers.forEach((handler, key) => handler.deserialize?.(meta[key], {...meta}));
        return vm;
    };
    const save = (meta, options) => createMwp({
        ...source('sb3Files', 1), commitChanges: false, compact: true, savedCloud: savedCloudOf(vmWith(meta)), ...options
    });
    const reopen = async (blob, change = manifest => manifest) => {
        const archive = await JSZip.loadAsync(await bytes(blob));
        archive.file('mwp.json', JSON.stringify(change(JSON.parse(await archive.file('mwp.json').async('text')))));
        await deleteRepo();
        const manifest = await importMwp(await archive.generateAsync({type: 'arraybuffer'}));
        const zip = await JSZip.loadAsync(await bytes(await buildSb3FromCurrentRepo(manifest)));
        return JSON.parse(await zip.file('project.json').async('text')).meta;
    };

    test('a project on our server keeps its server and ID', async () => {
        const {blob} = await save({cloudServer: 'mistwarp', cloudId: id});
        const meta = await reopen(blob);
        expect(meta).toMatchObject({semver: '3.0.0', cloudServer: 'mistwarp', cloudId: id});
        expect(savedCloudOf(vmWith(meta))).toEqual({server: 'mistwarp', id});
    });

    test('an older project gains nothing', async () => {
        const {blob, manifest} = await save({});
        expect(manifest).not.toHaveProperty('savedCloud');
        const meta = await reopen(blob);
        expect(meta).not.toHaveProperty('cloudServer');
        expect(meta).not.toHaveProperty('cloudId');
    });

    test('an upload never carries it', async () => {
        const {blob, manifest} = await save({cloudServer: 'mistwarp', cloudId: id}, {cloud: true});
        expect(manifest).not.toHaveProperty('savedCloud');
        const archive = await JSZip.loadAsync(await bytes(blob));
        expect(await archive.file('mwp.json').async('text')).not.toContain(id);
    });

    test.each([
        ['another address', {server: 'wss://example.com', id}, {}],
        ['another name', {server: 'constructor', id}, {}],
        ['text', 'mistwarp', {}],
        ['nothing', null, {}],
        ['a list', ['mistwarp', id], {}],
        ['an invalid ID', {server: 'mistwarp', id: '../../other'}, {cloudServer: 'mistwarp'}],
        ['an ID that is not text', {server: 'mistwarp', id: {length: 20}}, {cloudServer: 'mistwarp'}],
        ['extra fields', {server: 'mistwarp', id, targets: []}, {cloudServer: 'mistwarp', cloudId: id}]
    ])('a changed file with %s is not believed', async (_name, savedCloud, expected) => {
        const {blob} = await save({cloudServer: 'mistwarp', cloudId: id});
        const {semver, vm, agent, ...cloud} = await reopen(blob, manifest => ({...manifest, savedCloud}));
        expect([semver, vm, agent].every(value => typeof value === 'string')).toBe(true);
        expect(cloud).toEqual(expected);
    });
});

describe('a project whose older versions are damaged', () => {
    const fs = getFs();
    const objectPath = oid => `${REPO_DIR}/.git/objects/${oid.slice(0, 2)}/${oid.slice(2)}`;
    const readScore = async () => {
        const zip = await JSZip.loadAsync(await bytes(await buildSb3FromCurrentRepo()));
        return Object.values(JSON.parse(await zip.file('project.json').async('text')).targets[0].variables);
    };
    let head = '';
    let stopAsking = () => {};
    beforeEach(async () => {
        const {manifest} = await createMwp({...source('sb3Files', 0), commitChanges: false});
        head = await git.commit({
            fs, dir: REPO_DIR, message: 'two', author: {name: 'Test', email: 'test@example.com'}
        });
        await fs.promises.unlink(objectPath(manifest.head));
    });
    afterEach(() => stopAsking());

    test('is not saved when nobody can be asked', async () => {
        await expect(createMwp({...source('sb3Files', 42), commitChanges: false}))
            .rejects.toMatchObject({code: 'history_unavailable', message: 'A file is missing from the local history.'});
    });

    test('is not saved after a cancel, and nothing changes', async () => {
        const ask = jest.fn(() => Promise.resolve(false));
        stopAsking = setSizeQuestion(ask);
        await expect(createMwp({...source('sb3Files', 42), commitChanges: false}))
            .rejects.toMatchObject({name: 'AbortError'});
        expect(ask.mock.calls).toEqual([['unsaved-history']]);
        expect(await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'})).toBe(head);
    });

    test.each([
        ['this computer', {commitChanges: false, compact: true}],
        ['MistWarp', {commitChanges: false, cloud: true}]
    ])('is saved to %s without them when told to', async (_place, options) => {
        const ask = jest.fn(() => Promise.resolve(true));
        stopAsking = setSizeQuestion(ask);
        const saved = await createMwp({...source('sb3Files', 42), ...options});
        expect(ask).toHaveBeenCalledTimes(1);
        expect(saved).toMatchObject({withoutHistory: true, shallow: true, manifest: {branch: 'main', delta: false}});
        expect(await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'})).toBe(head);
        expect((await fs.promises.readdir('/')).filter(name => name.includes('-save-'))).toEqual([]);
        await deleteRepo();
        await importMwp(await bytes(saved.blob));
        expect(await readScore()).toContainEqual(['score', 42]);
        expect(await git.log({fs, dir: REPO_DIR})).toHaveLength(1);
    });

    test.each([
        {remoteHead: '1'.repeat(40)}, {replaceHistory: true}
    ])('is never saved over history on MistWarp: %j', async options => {
        const ask = jest.fn(() => Promise.resolve(true));
        stopAsking = setSizeQuestion(ask);
        await expect(createMwp({...source('sb3Files', 42), commitChanges: false, cloud: true, ...options}))
            .rejects.toMatchObject({code: expect.stringMatching(/^history_/)});
        expect(ask).not.toHaveBeenCalled();
    });

    test('keeps the files that only the history folder holds', async () => {
        stopAsking = setSizeQuestion(() => Promise.resolve(true));
        await fs.promises.writeFile(`${REPO_DIR}/README.md`, 'About it');
        await fs.promises.writeFile(`${REPO_DIR}/.gitignore`, '*.tmp');
        const saved = await createMwp({...source('sb3Files', 42), commitChanges: false, compact: true});
        await deleteRepo();
        await importMwp(await bytes(saved.blob));
        for (const [name, text] of [['README.md', 'About it'], ['.gitignore', '*.tmp']]) {
            expect(await fs.promises.readFile(`${REPO_DIR}/${name}`, 'utf8')).toBe(text);
            const {blob} = await git.readBlob({
                fs, dir: REPO_DIR, oid: saved.manifest.head, filepath: name
            });
            expect(new TextDecoder().decode(blob)).toBe(text);
        }
    });

    test('keeps every project file, even those that its ignore rules name', async () => {
        stopAsking = setSizeQuestion(() => Promise.resolve(true));
        await fs.promises.writeFile(`${REPO_DIR}/.gitignore`, 'Stage/');
        const saved = await createMwp({...source('sb3Files', 42), commitChanges: false, compact: true});
        await deleteRepo();
        await importMwp(await bytes(saved.blob));
        expect(await git.listFiles({fs, dir: REPO_DIR, ref: 'HEAD'})).toEqual(['.gitignore', 'Stage/main.fractch']);
        expect(await fs.promises.readFile(`${REPO_DIR}/.gitignore`, 'utf8')).toBe('Stage/');
    });

    test.each([
        ['the newest version', async () => {
            await fs.promises.unlink(objectPath((await git.readCommit({fs, dir: REPO_DIR, oid: head})).commit.tree));
        }],
        ['the name of the open branch', () => fs.promises.unlink(`${REPO_DIR}/.git/HEAD`)]
    ])('also asks on MistWarp when %s is missing', async (_name, damage) => {
        await damage();
        const ask = jest.fn(() => Promise.resolve(true));
        stopAsking = setSizeQuestion(ask);
        getMistWarpAuthor.mockResolvedValueOnce({name: 'Test', email: 'test@example.com'})
            .mockResolvedValueOnce({name: 'Test', email: 'test@example.com'});
        await expect(createMwp({...source('sb3Files', 42), projectId: 'new', commitChanges: true, cloud: true}))
            .resolves.toMatchObject({withoutHistory: true});
        expect(ask).toHaveBeenCalledTimes(1);
    });

    test('can be settled before a place to save is picked', async () => {
        const ask = jest.fn(() => Promise.resolve(true));
        stopAsking = setSizeQuestion(ask);
        await expect(checkHistoryBeforeSave()).resolves.toBe(true);
        await expect(createMwp({...source('sb3Files', 42), commitChanges: false, leaveHistory: true}))
            .resolves.toMatchObject({withoutHistory: true});
        expect(ask).toHaveBeenCalledTimes(1);
        stopAsking = setSizeQuestion(() => Promise.resolve(false));
        await expect(checkHistoryBeforeSave()).rejects.toMatchObject({name: 'AbortError'});
    });
});

describe('a project whose history can still be read', () => {
    const fs = getFs();
    const {promises} = fs;
    const ask = jest.fn(() => Promise.resolve(true));
    let stopAsking = () => {};
    beforeEach(async () => {
        ask.mockClear();
        stopAsking = setSizeQuestion(ask);
        await createMwp({...source('sb3Files', 0), commitChanges: false});
    });
    afterEach(() => {
        fs.promises = promises;
        stopAsking();
    });
    const failing = (matches, error) => {
        fs.promises = new Proxy(promises, {
            get: (target, property) => (property === 'readFile' ? (path = '', ...args) => (
                matches(path) ? Promise.reject(error()) : target.readFile(path, ...args)
            ) : target[property])
        });
    };

    test('is saved with it when an object that no version uses cannot be read', async () => {
        const unused = await git.writeBlob({fs, dir: REPO_DIR, blob: new Uint8Array([1, 2, 3])});
        failing(path => path.endsWith(unused.slice(2)), () => new Error('evicted'));
        const saved = await createMwp({...source('sb3Files', 42), commitChanges: false});
        expect(saved.withoutHistory).toBeUndefined();
        expect(ask).not.toHaveBeenCalled();
        await expect(checkHistoryBeforeSave()).resolves.toBe(false);
    });

    test('is saved with it even after an early answer to leave it out', async () => {
        const saved = await createMwp({...source('sb3Files', 42), commitChanges: false, leaveHistory: true});
        expect(saved.withoutHistory).toBeUndefined();
    });

    test.each(['index', 'config', 'refs/tags/v1'])('is saved with it when .git/%s cannot be read', async name => {
        const head = await git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'});
        await git.writeRef({fs, dir: REPO_DIR, ref: 'refs/tags/v1', value: head, force: true});
        failing(path => path.endsWith(`.git/${name}`), () => new Error('evicted'));
        const saved = await createMwp({...source('sb3Files', 42), commitChanges: false, compact: true});
        fs.promises = promises;
        expect(ask).not.toHaveBeenCalled();
        await deleteRepo();
        await expect(importMwp(await bytes(saved.blob))).resolves.toMatchObject({head});
        const next = await createMwp({
            ...source('sb3Files', 43), commitChanges: true, message: 'next'
        });
        expect(await git.listFiles({fs, dir: REPO_DIR, ref: next.manifest.head})).toContain('Stage/main.fractch');
    });

    test('is not saved without it because of a brief storage problem', async () => {
        let left = 1;
        failing(path => /objects\/..\//.test(path) && left-- > 0, () => new DOMException('lost', 'UnknownError'));
        await expect(createMwp({...source('sb3Files', 42), commitChanges: false})).rejects.toThrow();
        expect(ask).not.toHaveBeenCalled();
        await expect(createMwp({...source('sb3Files', 42), commitChanges: false})).resolves.toBeTruthy();
    });

    test('is not called damaged while storage is out of reach', async () => {
        failing(path => path.includes('/.git/'), () => new DOMException('lost', 'UnknownError'));
        await expect(createMwp({...source('sb3Files', 42), commitChanges: false})).rejects.toThrow();
        expect(ask).not.toHaveBeenCalled();
    });
});
