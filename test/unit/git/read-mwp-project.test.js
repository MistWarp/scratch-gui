import JSZip from '@turbowarp/jszip';

jest.mock('@isomorphic-git/lightning-fs', () => class TestFs {
    constructor () {
        const fs = require('fs');
        const os = require('os');
        const path = require('path');
        this.root = fs.mkdtempSync(path.join(os.tmpdir(), 'mistwarp-read-test-'));
        this.promises = {};
        for (const method of ['stat', 'lstat', 'readFile', 'writeFile', 'mkdir', 'rmdir', 'readdir', 'unlink', 'chmod', 'readlink']) {
            this.promises[method] = async (name, ...args) => fs.promises[method](path.join(this.root, name), ...args);
        }
        this.promises.symlink = async (target, name) => fs.promises.symlink(target, path.join(this.root, name));
        this.promises.rename = (from, to) => fs.promises.rename(path.join(this.root, from), path.join(this.root, to));
    }
});
jest.mock('../../../src/lib/rotur/identity.js', () => ({getMistWarpAuthor: jest.fn()}));

const {git, getFs, REPO_DIR, deleteRepo} = require('../../../src/lib/git/browser-git.js');
const {createMwp} = require('../../../src/lib/git/mwp.js');
const {readMwpProject} = require('../../../src/modules/project-file');

const bytes = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
});
const files = {
    'project.json': JSON.stringify({
        targets: [{
            isStage: true,
            name: 'Stage',
            variables: {score: ['score', 42]},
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
};
const projectIn = async input => {
    const zip = await JSZip.loadAsync(await readMwpProject(input));
    return JSON.parse(await zip.file('project.json').async('text'));
};
const editArchive = async (input, edit) => {
    const zip = await JSZip.loadAsync(input);
    const manifest = JSON.parse(await zip.file('mwp.json').async('text'));
    edit(zip, manifest);
    zip.file('mwp.json', JSON.stringify(manifest));
    return zip.generateAsync({type: 'arraybuffer'});
};
const id = 'abcdefghij0123456789';

let saved;
let head;
beforeEach(async () => {
    await deleteRepo();
    saved = await bytes((await createMwp({
        sb3Files: files, commitChanges: false, compact: true, savedCloud: {server: 'mistwarp', id}
    })).blob);
    head = await git.resolveRef({fs: getFs(), dir: REPO_DIR, ref: 'HEAD'});
});
afterAll(() => require('fs').rmSync(getFs().root, {recursive: true, force: true}));

test('reads a project saved to the computer with its cloud identity', async () => {
    const project = await projectIn(saved);
    expect(project.targets[0].variables.score).toEqual(['score', 42]);
    expect(project.meta).toMatchObject({cloudServer: 'mistwarp', cloudId: id});
});

test('leaves the project open in the editor alone', async () => {
    await getFs().promises.writeFile(`${REPO_DIR}/open.txt`, 'mine');
    await readMwpProject(saved);
    expect(await getFs().promises.readFile(`${REPO_DIR}/open.txt`, 'utf8')).toBe('mine');
    expect(await git.resolveRef({fs: getFs(), dir: REPO_DIR, ref: 'HEAD'})).toBe(head);
});

test('reads the last commit when the file holds only history', async () => {
    const full = await bytes((await createMwp({sb3Files: files, commitChanges: false})).blob);
    const historyOnly = await editArchive(full, (zip, manifest) => {
        manifest.worktree = false;
        for (const path of Object.keys(zip.files)) {
            if (path !== 'mwp.json' && !path.startsWith('.git/')) zip.remove(path);
        }
    });
    expect((await projectIn(historyOnly)).targets[0].variables.score).toEqual(['score', 42]);
});

test('reads a zipped project folder', async () => {
    const folder = await editArchive(saved, zip => {
        for (const path of Object.keys(zip.files)) if (path.startsWith('.git')) zip.remove(path);
    });
    const zip = await JSZip.loadAsync(folder);
    zip.remove('mwp.json');
    const project = await projectIn(await zip.generateAsync({type: 'arraybuffer'}));
    expect(project.targets[0].name).toBe('Stage');
});

test.each([
    ['an unknown version', (zip, manifest) => Object.assign(manifest, {version: 99}), 'Unsupported'],
    ['a path outside the project', zip => zip.file('..\\evil.txt', 'x'), 'Unsafe']
])('refuses %s', async (name, edit, message) => {
    await expect(readMwpProject(await editArchive(saved, edit))).rejects.toThrow(message);
});

test('stops at trees that repeat each other', async () => {
    const objects = new Map();
    const missing = () => Promise.reject(Object.assign(new Error('missing'), {code: 'ENOENT'}));
    const fs = {promises: {
        readFile: missing,
        writeFile: async (path, data) => objects.set(path, Buffer.from(data)),
        mkdir: async () => {},
        rmdir: missing,
        unlink: missing,
        stat: missing,
        lstat: missing,
        readdir: async () => [],
        readlink: missing,
        symlink: missing
    }};
    const repo = {fs, gitdir: '.git'};
    let oid = await git.writeBlob({...repo, blob: new Uint8Array()});
    const names = Array.from({length: 150}, (_, index) => `f${index}`).sort();
    for (const [mode, type] of [['100644', 'blob'], ['040000', 'tree'], ['040000', 'tree']]) {
        const entry = {mode, type, oid};
        oid = await git.writeTree({...repo, tree: names.map(path => ({...entry, path}))});
    }
    const author = {name: 'a', email: 'a', timestamp: 0, timezoneOffset: 0};
    const commit = await git.writeCommit({
        ...repo, commit: {message: 'x', tree: oid, parent: [], author, committer: author}
    });
    const bomb = await editArchive(saved, (zip, manifest) => {
        manifest.worktree = false;
        manifest.head = commit;
        for (const [path, data] of objects) zip.file(path, data);
        zip.file('.git/HEAD', `${commit}\n`);
    });
    await expect(readMwpProject(bomb)).rejects.toThrow('very large');
    await expect(readMwpProject(bomb, {signal: AbortSignal.abort()})).rejects.toThrow();
}, 30000);

test('stops unpacking a file that is larger than it says it may be', async () => {
    const {loadMwp} = require('../../../src/modules/project-file');
    const zip = new JSZip();
    zip.file('mwp.json', ' '.repeat(17 * 1024 * 1024));
    const bomb = await zip.generateAsync({type: 'arraybuffer', compression: 'DEFLATE'});
    expect(bomb.byteLength).toBeLessThan(100000);
    await expect(loadMwp(bomb)).rejects.toThrow('very large');
});

test('checks the project inside an old file as well', async () => {
    const inner = new JSZip();
    inner.file('project.json', '{"targets":[]}');
    inner.file('large.wav', new Uint8Array(1000));
    const sb3 = await inner.generateAsync({type: 'uint8array', compression: 'DEFLATE'});
    const project = await editArchive(saved, zip => zip.file('project.sb3', sb3));
    await expect(readMwpProject(project)).resolves.toHaveLength(sb3.length);
    const view = new DataView(sb3.buffer, sb3.byteOffset, sb3.byteLength);
    const entry = Buffer.from(sb3).lastIndexOf('PK\x01\x02', undefined, 'latin1');
    view.setUint32(entry + 24, 0x7fffffff, true);
    const large = await editArchive(saved, zip => zip.file('project.sb3', sb3));
    await expect(readMwpProject(large)).rejects.toMatchObject({code: 'project_too_large'});
});
