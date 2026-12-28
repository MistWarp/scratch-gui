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

const crypto = require('crypto');
const {getFs, deleteRepo} = require('../../../src/lib/git/browser-git.js');
const {createMwp} = require('../../../src/lib/git/mwp.js');
const {addStoredAssets} = require('../../../src/lib/git/stored-assets.js');
const {worktreeAssetPaths} = require('../../../src/lib/git/fractch-tree.js');

const bytes = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
});
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';
const md5ext = `${crypto.createHash('md5').update(svg)
    .digest('hex')}.svg`;
const costume = (name, ext = md5ext) => ({
    name, md5ext: ext, assetId: ext.split('.')[0], dataFormat: 'svg', rotationCenterX: 0, rotationCenterY: 0
});
const projectFiles = (score, targets) => ({
    'project.json': JSON.stringify({
        targets: targets || [{
            isStage: true,
            name: 'Stage',
            variables: {score: ['score', score]},
            lists: {},
            broadcasts: {},
            blocks: {},
            comments: {},
            currentCostume: 0,
            costumes: [costume('backdrop1')],
            sounds: [],
            volume: 100
        }],
        monitors: [],
        extensions: [],
        meta: {semver: '3.0.0', vm: '0.2.0', agent: 'test'}
    }),
    [md5ext]: svg
});

beforeEach(() => deleteRepo());
afterAll(() => require('fs').rmSync(getFs().root, {recursive: true, force: true}));

test('maps each worktree asset path to its md5ext, using the same folders the tree writer uses', async () => {
    const other = `${'0'.repeat(32)}.svg`;
    const paths = await worktreeAssetPaths(projectFiles(0, [
        {isStage: true, name: 'Stage', costumes: [costume('backdrop1')], sounds: []},
        {isStage: false, name: 'Cat!', costumes: [costume('cat')], sounds: []},
        {isStage: false, name: 'Cat?', costumes: [costume('cat', other)], sounds: []}
    ]));
    expect([...paths]).toEqual([
        ['Stage/assets/backdrop1.svg', md5ext],
        ['Cat_/assets/cat.svg', md5ext],
        ['Cat__2/assets/cat.svg', other]
    ]);
});

test('drops worktree asset paths whose md5ext is not a plain md5 name', async () => {
    const paths = await worktreeAssetPaths(projectFiles(0, [
        {isStage: true, name: 'Stage', costumes: [costume('backdrop1')], sounds: []},
        {isStage: false, name: 'Cat', costumes: [costume('cat', 'not-an-md5.svg')], sounds: []}
    ]));
    expect([...paths]).toEqual([['Stage/assets/backdrop1.svg', md5ext]]);
});

test('delta saves reference stored assets instead of uploading them', async () => {
    const initial = await createMwp({sb3Files: projectFiles(0), commitChanges: true, message: 'Initial'});
    const save = async referenceStoredAssets => {
        const result = await createMwp({
            sb3Files: projectFiles(1),
            commitChanges: false,
            remoteHead: initial.manifest.head,
            referenceStoredAssets
        });
        const zip = await JSZip.loadAsync(await bytes(result.blob));
        return {result, zip, manifest: JSON.parse(await zip.file('mwp.json').async('text'))};
    };
    const referenced = await save(true);
    expect(referenced.zip.file('Stage/assets/backdrop1.svg')).toBeNull();
    expect(referenced.manifest.worktreeAssets).toEqual({'Stage/assets/backdrop1.svg': md5ext});
    expect(referenced.result.manifest.worktreeAssets).toBeUndefined();

    const full = await save(false);
    expect(await full.zip.file('Stage/assets/backdrop1.svg').async('text')).toBe(svg);
    expect(full.manifest.worktreeAssets).toBeUndefined();
});

describe('a history without the files the server has', () => {
    const picture = `<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1">${'<g/>'.repeat(200)}</svg>`;
    const name = `${crypto.createHash('md5').update(picture)
        .digest('hex')}.svg`;
    const objectName = content => {
        const oid = crypto.createHash('sha1').update(`blob ${content.length}\0${content}`)
            .digest('hex');
        return {oid, path: `.git/objects/${oid.slice(0, 2)}/${oid.slice(2)}`};
    };
    const files = score => ({
        ...projectFiles(score, [
            {isStage: true, name: 'Stage', blocks: {}, costumes: [costume('backdrop1'), costume('big', name)], sounds: []}
        ]),
        [name]: picture
    });
    const contents = async blob => {
        const zip = await JSZip.loadAsync(await bytes(blob));
        const names = Object.keys(zip.files).filter(path => !zip.files[path].dir);
        return Object.fromEntries(await Promise.all(names.map(async path =>
            [path, Buffer.from(await zip.file(path).async('uint8array')).toString('base64')])));
    };
    const save = async options => {
        const {getMistWarpAuthor} = require('../../../src/lib/rotur/identity.js');
        getMistWarpAuthor.mockResolvedValue({name: 'sam', email: 'sam@example.com'});
        const {blob, manifest, leftOut} = await createMwp({
            cloud: true, message: 'Save', leaveOutStoredAssets: true, ...options
        });
        return {blob, manifest, leftOut, files: await contents(blob)};
    };
    const listed = result => JSON.parse(Buffer.from(result.files['.git/mistwarp-assets.json'], 'base64').toString());

    test('names large files instead of sending them, and can add them back', async () => {
        const sent = await save({sb3Files: files(0), commitChanges: true});
        const {oid, path} = objectName(picture);
        expect(sent.files[path]).toBeUndefined();
        expect(sent.files[objectName(svg).path]).toBeDefined();
        expect(listed(sent)).toEqual({
            version: 1, files: [{asset: name, oid, size: picture.length, object: true, paths: []}]
        });
        const full = await contents(await addStoredAssets(await bytes(sent.blob), files(0), sent.leftOut));
        expect(require('zlib').inflateSync(Buffer.from(full[path], 'base64'))
            .toString()).toBe(`blob ${picture.length}\0${picture}`);
        expect(full['.git/mistwarp-assets.json']).toBeUndefined();
        const kept = {...sent.files, [path]: full[path]};
        delete kept['.git/mistwarp-assets.json'];
        expect(full).toEqual(kept);
    });

    test('names uncommitted copies too', async () => {
        const sent = await save({sb3Files: files(0), commitChanges: false});
        expect(sent.files['Stage/assets/big.svg']).toBeUndefined();
        expect(sent.files['Stage/assets/backdrop1.svg']).toBeUndefined();
        expect(sent.files['mistwarp.json'] || Object.keys(sent.files).some(path => path.endsWith('.fractch'))).toBeTruthy();
        expect(listed(sent).files.map(({asset, object, paths}) => ({asset, object, paths}))).toEqual([
            {asset: md5ext, object: false, paths: ['Stage/assets/backdrop1.svg']},
            {asset: name, object: true, paths: ['Stage/assets/big.svg']}
        ]);
    });

    test('adds no list when nothing is left out', async () => {
        const first = await save({sb3Files: files(0), commitChanges: true});
        const second = await save({
            sb3Files: files(1), commitChanges: true, remoteHead: first.manifest.head, savedHeads: [first.manifest.head]
        });
        expect(second.leftOut.size).toBe(0);
        expect(second.files['.git/mistwarp-assets.json']).toBeUndefined();
        expect((await save({sb3Files: files(2), commitChanges: true, leaveOutStoredAssets: false}))
            .files[objectName(picture).path]).toBeDefined();
    });
});
