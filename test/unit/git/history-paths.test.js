import 'fake-indexeddb/auto';
import JSZip from '@turbowarp/jszip';
import {deserialize, serialize} from 'v8';

if (!global.structuredClone) global.structuredClone = value => deserialize(serialize(value));

jest.mock('../../../src/lib/git/fractch-tree.js', () => ({
    buildSb3FromFractchTree: jest.fn(), writeProjectToFractchTree: jest.fn()
}));
jest.mock('../../../src/lib/rotur/identity.js', () => ({getMistWarpAuthor: jest.fn()}));

const {git, getFs, REPO_DIR, deleteRepo, importRepoFromSb3} = require('../../../src/lib/git/browser-git.js');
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

test.each(['main', 'main/two'])('with %s open, a saved branch around it does not cost any work', async open => {
    if (open !== 'main') {
        await git.renameBranch({fs: getFs(), dir: REPO_DIR, oldref: 'main', ref: 'other', checkout: true});
        await git.renameBranch({fs: getFs(), dir: REPO_DIR, oldref: 'other', ref: open, checkout: true});
    }
    const around = open === 'main' ? 'main/two' : 'main';
    await importMwp(await archive([[`.git/refs/heads/${around}`, `${head}\n`]]));
    const next = await commit('two');
    await expect(importMwp(await save())).resolves.toMatchObject({head: next, branch: open});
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
