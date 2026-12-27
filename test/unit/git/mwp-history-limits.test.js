import JSZip from '@turbowarp/jszip';

jest.mock('@isomorphic-git/lightning-fs', () => class TestFs {
    constructor () {
        const fs = require('fs');
        const os = require('os');
        const path = require('path');
        this.root = fs.mkdtempSync(path.join(os.tmpdir(), 'mistwarp-git-test-'));
        this.promises = {};
        for (const method of ['stat', 'lstat', 'readFile', 'writeFile', 'mkdir', 'rmdir', 'readdir', 'unlink', 'chmod', 'readlink']) {
            this.promises[method] = async (name, ...args) => fs.promises[method](path.join(this.root, name), ...args);
        }
        this.promises.symlink = async (target, name) => fs.promises.symlink(target, path.join(this.root, name));
        this.promises.rename = (from, to) => fs.promises.rename(path.join(this.root, from), path.join(this.root, to));
    }
});
jest.mock('../../../src/lib/git/fractch-tree.js', () => ({
    buildSb3FromFractchTree: jest.fn(), writeProjectToFractchTree: jest.fn()
}));
jest.mock('../../../src/lib/rotur/identity.js', () => ({getMistWarpAuthor: jest.fn()}));

const mockLimits = {};
jest.mock('../../../src/modules/project-file/history-limits', () => {
    const actual = jest.requireActual('../../../src/modules/project-file/history-limits');
    return {...actual, createFolderSize: depth => actual.createFolderSize(depth, mockLimits)};
});

const {git, getFs, REPO_DIR, deleteRepo, importRepoFromSb3, repoExists} = require('../../../src/lib/git/browser-git.js');
const {exportCurrentMwp, importMwp} = require('../../../src/lib/git/mwp.js');
const {HISTORY_LIMIT_CODE} = require('../../../src/modules/project-file');
const author = {name: 'Test', email: 'test@example.com', timestamp: 1000};
const bytes = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
});
const commit = async (name, text) => {
    const fs = getFs();
    await fs.promises.writeFile(`${REPO_DIR}/${name}`, text);
    await git.add({fs, dir: REPO_DIR, filepath: name});
    return git.commit({fs, dir: REPO_DIR, message: name, author});
};
const embedded = async mwp => {
    const zip = await JSZip.loadAsync(mwp);
    const project = new JSZip();
    project.file('project.json', '{}');
    for (const file of Object.values(zip.files)) {
        if (!file.dir) project.file(`.mistwarp-git/${file.name}`, await file.async('uint8array'));
    }
    return project.generateAsync({type: 'uint8array'});
};

beforeEach(async () => {
    delete mockLimits.snapshotFiles;
    delete mockLimits.snapshot;
    await deleteRepo();
    await getFs().promises.mkdir(REPO_DIR);
    await git.init({fs: getFs(), dir: REPO_DIR, defaultBranch: 'main'});
});
afterAll(() => require('fs').rmSync(getFs().root, {recursive: true, force: true}));

test.each([{snapshotFiles: 2}, {snapshot: 898}])('history over %p is refused and the open project stays', async limits => {
    await commit('one.txt', 'first');
    await commit('two.txt', 'second');
    const head = await commit('three.txt', 'third');
    const saved = await bytes((await exportCurrentMwp({})).blob);
    Object.assign(mockLimits, limits);
    await expect(importMwp(saved)).rejects.toMatchObject({code: HISTORY_LIMIT_CODE});
    expect(await git.resolveRef({fs: getFs(), dir: REPO_DIR, ref: 'HEAD'})).toBe(head);
    Object.assign(mockLimits, {snapshotFiles: 3, snapshot: 899});
    await expect(importMwp(saved)).resolves.toMatchObject({head});
});

test('every branch counts, not only the open one', async () => {
    const fs = getFs();
    await commit('one.txt', 'first');
    await git.branch({fs, dir: REPO_DIR, ref: 'other', checkout: true});
    await commit('two.txt', 'second');
    await git.checkout({fs, dir: REPO_DIR, ref: 'main'});
    const saved = await bytes((await exportCurrentMwp({})).blob);
    mockLimits.snapshotFiles = 1;
    await expect(importMwp(saved)).rejects.toMatchObject({code: HISTORY_LIMIT_CODE});
});

test('a project with embedded history over a limit opens without the history', async () => {
    await commit('one.txt', 'first');
    await commit('two.txt', 'second');
    const project = await embedded(await bytes((await exportCurrentMwp({})).blob));
    await expect(importRepoFromSb3(project)).resolves.toBe(true);
    mockLimits.snapshotFiles = 1;
    await expect(importRepoFromSb3(project)).resolves.toBe(false);
    await expect(repoExists()).resolves.toBe(false);
});

test('embedded history with a missing object is still kept', async () => {
    const head = await commit('one.txt', 'first');
    const {tree} = await git.readTree({fs: getFs(), dir: REPO_DIR, oid: head});
    const zip = await JSZip.loadAsync(await bytes((await exportCurrentMwp({})).blob));
    zip.remove(`.git/objects/${tree[0].oid.slice(0, 2)}/${tree[0].oid.slice(2)}`);
    const project = await embedded(await zip.generateAsync({type: 'uint8array'}));
    await expect(importRepoFromSb3(project)).resolves.toBe(true);
    await expect(repoExists()).resolves.toBe(true);
});

test('the commit that opens is measured even when a tag shares the name of its branch', async () => {
    const fs = getFs();
    const first = await commit('one.txt', 'first');
    await commit('two.txt', 'second');
    await git.writeRef({fs, dir: REPO_DIR, ref: 'refs/tags/main', value: first});
    const saved = await bytes((await exportCurrentMwp({})).blob);
    const project = await embedded(saved);
    mockLimits.snapshotFiles = 1;
    await expect(importMwp(saved)).rejects.toMatchObject({code: HISTORY_LIMIT_CODE});
    await expect(importRepoFromSb3(project)).resolves.toBe(false);
});

test('the commit that opens is measured when the file of its branch is somewhere else', async () => {
    const fs = getFs();
    const first = await commit('one.txt', 'first');
    const second = await commit('two.txt', 'second');
    const zip = await JSZip.loadAsync(await bytes((await exportCurrentMwp({})).blob));
    zip.remove('.git/refs/heads/main');
    zip.file('.git/refs/heads/refs/heads/main', first);
    zip.file('.git/refs/tags/main', second);
    const saved = await zip.generateAsync({type: 'uint8array'});
    mockLimits.snapshotFiles = 1;
    await expect(importMwp(saved)).rejects.toMatchObject({code: HISTORY_LIMIT_CODE});
    await expect(git.resolveRef({fs, dir: REPO_DIR, ref: 'HEAD'})).resolves.toBe(second);
});

test('embedded history with a damaged pack is left out', async () => {
    await commit('one.txt', 'first');
    const zip = await JSZip.loadAsync(await bytes((await exportCurrentMwp({})).blob));
    const index = Buffer.alloc(1032 + 28);
    index.writeUInt32BE(0xff744f63, 0);
    index.writeUInt32BE(2, 4);
    index.writeUInt32BE(1, 1028);
    zip.file('.git/objects/pack/a.idx', index);
    zip.file('.git/objects/pack/a.pack', Buffer.alloc(40));
    const project = await embedded(await zip.generateAsync({type: 'uint8array'}));
    await expect(importRepoFromSb3(project)).resolves.toBe(false);
    await expect(repoExists()).resolves.toBe(false);
});

test('a file in place of the history folder is refused', async () => {
    const zip = new JSZip();
    zip.file('.git', 'gitdir: elsewhere');
    zip.file('mwp.json', JSON.stringify({format: 'mistwarp-project', version: 1, branch: 'main', head: ''}));
    await expect(importMwp(await zip.generateAsync({type: 'uint8array'}))).rejects.toThrow('Unsafe');
});
