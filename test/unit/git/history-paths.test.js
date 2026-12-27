import 'fake-indexeddb/auto';
import LightningFS from '@isomorphic-git/lightning-fs';
import JSZip from '@turbowarp/jszip';
import {deserialize, serialize} from 'v8';

if (!global.structuredClone) global.structuredClone = value => deserialize(serialize(value));

jest.mock('../../../src/lib/git/fractch-tree.js', () => ({
    buildSb3FromFractchTree: jest.fn(), writeProjectToFractchTree: jest.fn()
}));
jest.mock('../../../src/lib/rotur/identity.js', () => ({getMistWarpAuthor: jest.fn()}));

const {
    collectExportableObjectOids, deleteRepo, ensureParentDir, getFs, git, importRepoFromSb3, REPO_DIR
} = require('../../../src/lib/git/browser-git.js');
const {createMwp, exportCurrentMwp, importMwp} = require('../../../src/lib/git/mwp.js');

const author = {name: 'Test', email: 'test@example.com', timestamp: 1000};
const bytes = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
});
const commit = async text => {
    const fs = getFs();
    await fs.promises.writeFile(`${REPO_DIR}/file.txt`, text);
    await git.add({fs, dir: REPO_DIR, filepath: 'file.txt'});
    return git.commit({fs, dir: REPO_DIR, message: text, author});
};
const save = async () => bytes((await createMwp({commitChanges: false, compact: true})).blob);
const archive = async (extra, folder = '') => {
    const from = await JSZip.loadAsync(await bytes((await exportCurrentMwp({})).blob));
    const to = new JSZip();
    if (folder) to.file('project.json', '{}');
    for (const [path, data] of extra) to.file(`${folder}${path}`, data, {createFolders: false});
    for (const file of Object.values(from.files)) {
        if (file.dir) continue;
        to.file(`${folder}${file.name}`, await file.async('uint8array'), {createFolders: false});
    }
    return to.generateAsync({type: 'uint8array'});
};

let head = '';
beforeEach(async () => {
    await deleteRepo();
    await getFs().promises.mkdir(REPO_DIR);
    await git.init({fs: getFs(), dir: REPO_DIR, defaultBranch: 'main'});
    head = await commit('one');
});

const shapes = [
    ['the folder of an object', () => `.git/objects/${head.slice(0, 2)}`],
    ['a folder no object uses yet', () => `.git/objects/${head.startsWith('00') ? '01' : '00'}`],
    ['the folder of all objects', () => '.git/objects'],
    ['the folder of all branches', () => '.git/refs'],
    ['an object', () => `.git/objects/${head.slice(0, 2)}/${head.slice(2)}/file`]
];

test.each(shapes)('a file in place of %s is refused and the open project stays', async (_name, path) => {
    const file = await archive([[path(), 'x']]);
    await expect(importMwp(file)).rejects.toThrow('damaged');
    await expect(git.resolveRef({fs: getFs(), dir: REPO_DIR, ref: 'HEAD'})).resolves.toBe(head);
});

test.each(shapes)('embedded history with a file in place of %s is left out', async (_name, path) => {
    const file = await archive([[path(), 'x']], '.mistwarp-git/');
    await expect(importRepoFromSb3(file)).resolves.toBe(false);
});

test.each(['main', 'main/two', 'other'])('with %s open, branches inside each other all keep their work', async open => {
    const fs = getFs();
    const ref = name => git.resolveRef({fs, dir: REPO_DIR, ref: `refs/heads/${name}`});
    if (open !== 'main') {
        await git.renameBranch({fs, dir: REPO_DIR, oldref: 'main', ref: 'free', checkout: true});
        await git.renameBranch({fs, dir: REPO_DIR, oldref: 'free', ref: open, checkout: true});
    }
    const own = await git.commit({fs, dir: REPO_DIR, message: 'own', author, ref: 'refs/heads/own', parent: [head]});
    const around = open === 'main' ? ['main/two'] : ['main', 'main/two'].filter(name => name !== open);
    await importMwp(await archive(around.map((name, index) => (
        [`.git/refs/heads/${name}`, `${index === around.length - 1 ? own : head}\n`]
    ))));
    const next = await commit('two');
    await expect(importMwp(await save())).resolves.toMatchObject({head: next, branch: open});
    await expect(ref(open === 'main/two' ? 'main-2' : 'main-two')).resolves.toBe(own);
    if (open === 'other') await expect(ref('main')).resolves.toBe(head);
});

test('a save puts back what listing the files leaves out', async () => {
    const fs = getFs();
    await git.branch({fs, dir: REPO_DIR, ref: 'second'});
    const next = await commit('two');
    const {promises} = fs;
    fs.promises = new Proxy(promises, {
        get: (target, property) => (property === 'readdir' ?
            async path => (await target.readdir(path)).filter(name => (
                name !== next.slice(0, 2) && !(name === 'second' && path.endsWith('heads'))
            )) :
            target[property])
    });
    jest.spyOn(git, 'listBranches').mockResolvedValue(['main', 'second']);
    const file = await save().finally(() => {
        fs.promises = promises;
        git.listBranches.mockRestore();
    });
    await deleteRepo();
    await expect(importMwp(file)).resolves.toMatchObject({head: next});
    await expect(git.resolveRef({fs, dir: REPO_DIR, ref: 'refs/heads/second'})).resolves.toBe(head);
    await expect(git.log({fs, dir: REPO_DIR})).resolves.toHaveLength(2);
});

test('packed versions are not saved twice', async () => {
    const fs = getFs();
    const oids = Array.from(await collectExportableObjectOids(head));
    await git.packObjects({fs, dir: REPO_DIR, oids, write: true}).then(({filename}) => (
        git.indexPack({fs, dir: REPO_DIR, filepath: `.git/objects/pack/${filename}`})
    ));
    for (const oid of oids) await fs.promises.unlink(`${REPO_DIR}/.git/objects/${oid.slice(0, 2)}/${oid.slice(2)}`);
    const file = await save();
    const {files} = await JSZip.loadAsync(file);
    expect(Object.keys(files).filter(name => /objects\/..\/./.test(name))).toEqual([]);
    await deleteRepo();
    await expect(importMwp(file)).resolves.toMatchObject({head});
});

test('a project that was open before is repaired', async () => {
    const next = await commit('two');
    const {files} = await JSZip.loadAsync(await archive([]));
    const name = `opened-before-${Date.now()}`;
    const raw = new LightningFS(name, {defer: true}).promises;
    const write = async (path, data) => {
        await ensureParentDir(raw, path);
        await raw.writeFile(path, data);
    };
    await write(`${REPO_DIR}/file.txt`, 'two');
    await write(`${REPO_DIR}/.git/HEAD`, 'ref: refs/heads/main/two');
    for (const path of ['objects', 'refs', 'refs/heads/main']) {
        await write(`${REPO_DIR}/.git/${path}`, path.endsWith('main') ? head : 'x');
    }
    await write(`${REPO_DIR}/.git/refs/heads/main/two`, next);
    await write(`${REPO_DIR}/.git/refs/heads/a`, head);
    await write(`${REPO_DIR}/.git/refs/heads/a/b`, next);
    for (const file of Object.values(files)) {
        if (!file.dir && /^\.git\/(?:config|index|objects)/.test(file.name)) {
            await write(`${REPO_DIR}/${file.name}`, await file.async('uint8array'));
        }
    }
    await write(`${REPO_DIR}/.git/refs/heads/a/lost`, 'x');
    const lost = raw._backend._cache._lookup(`${REPO_DIR}/.git/refs/heads/a/lost`).get(0).ino;
    await raw._backend._idb.unlink(lost);
    sessionStorage.setItem('mw:git-workspace', name);
    let page;
    let mwp;
    jest.isolateModules(() => {
        page = require('../../../src/lib/git/browser-git.js');
        mwp = require('../../../src/lib/git/mwp.js');
    });
    const fs = page.getFs();
    const last = await git.commit({fs, dir: REPO_DIR, message: 'three', author});
    const file = await bytes((await mwp.createMwp({commitChanges: false, compact: true})).blob);
    await expect(mwp.importMwp(file)).resolves.toMatchObject({head: last, branch: 'main/two'});
    const heads = {'main/two': last, 'main-2': head, 'a': head, 'a-b': next};
    await expect(git.listBranches({fs, dir: REPO_DIR})).resolves.toEqual(Object.keys(heads).sort());
    for (const [branch, oid] of Object.entries(heads)) {
        await expect(git.resolveRef({fs, dir: REPO_DIR, ref: `refs/heads/${branch}`})).resolves.toBe(oid);
    }
    await expect(git.log({fs, dir: REPO_DIR})).resolves.toHaveLength(3);
});

test('embedded history keeps branches inside each other', async () => {
    const fs = getFs();
    const own = await git.commit({fs, dir: REPO_DIR, message: 'own', author, ref: 'refs/heads/own', parent: [head]});
    await git.deleteBranch({fs, dir: REPO_DIR, ref: 'own'});
    const file = await archive([
        ['.git/refs/heads/main/two', `${own}\n`],
        [`.git/objects/${own.slice(0, 2)}/${own.slice(2)}`,
            await fs.promises.readFile(`${REPO_DIR}/.git/objects/${own.slice(0, 2)}/${own.slice(2)}`)]
    ], '.mistwarp-git/');
    await expect(importRepoFromSb3(file)).resolves.toBe(true);
    await expect(git.resolveRef({fs, dir: REPO_DIR, ref: 'refs/heads/main'})).resolves.toBe(head);
    await expect(git.resolveRef({fs, dir: REPO_DIR, ref: 'refs/heads/main-two'})).resolves.toBe(own);
});

test('a compact save says which files it leaves for the reader to rebuild', async () => {
    const fs = getFs();
    const {promises} = fs;
    fs.promises = new Proxy(promises, {
        get: (target, property) => (property === 'readdir' ?
            async path => (await target.readdir(path)).filter(name => !(path.endsWith('objects') && name.length === 2)) :
            target[property])
    });
    const file = await save().finally(() => {
        fs.promises = promises;
    });
    await deleteRepo();
    await expect(importMwp(file)).resolves.toMatchObject({head});
});

test('nothing is ever written inside a file', async () => {
    const {promises} = getFs();
    await promises.writeFile(`${REPO_DIR}/name`, 'x');
    await expect(promises.writeFile(`${REPO_DIR}/name/file`, 'x')).rejects.toMatchObject({code: 'ENOTDIR'});
    await expect(promises.mkdir(`${REPO_DIR}/name/folder`)).rejects.toMatchObject({code: 'ENOTDIR'});
    await git.writeRef({fs: getFs(), dir: REPO_DIR, ref: 'refs/heads/one', value: head});
    await expect(git.writeRef({fs: getFs(), dir: REPO_DIR, ref: 'refs/heads/one/two', value: head}))
        .rejects.toMatchObject({code: 'ENOTDIR'});
});
