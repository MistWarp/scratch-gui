/** @jest-environment node */
const {execFileSync} = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

let gui;
let checkout;

const write = (root, file, contents) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), {recursive: true});
    fs.writeFileSync(path.join(root, file), contents);
};
const modulePath = path.resolve(__dirname, '../../../scripts/packager-inputs.mjs');
const evaluate = expression => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
    `import {packagerInputs, packagerFingerprint} from ${JSON.stringify(`file://${modulePath}`)};
    const [gui, checkout, commit] = process.argv.slice(1);
    console.log(JSON.stringify(${expression}));`, gui, checkout, 'c1'], {encoding: 'utf8'}));
const fingerprint = () => evaluate('packagerFingerprint(gui, checkout, commit)');

beforeEach(() => {
    gui = fs.mkdtempSync(path.join(os.tmpdir(), 'packager-gui-'));
    checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'packager-checkout-'));
    write(gui, 'scripts/build-packager.mjs', '');
    write(gui, 'src/packager/scaffolding/export.js', "import '../../lib/brand';\nimport './style.css';");
    write(gui, 'src/packager/scaffolding/style.css', '.a {}');
    write(gui, 'src/packager/packager.js', "export * from '../modules/audio';");
    write(gui, 'src/packager/editor-only.js', "import '../lib/editor';");
    write(gui, 'src/lib/brand.js', '');
    write(gui, 'src/lib/encoding.js', '');
    write(gui, 'src/lib/editor.js', '');
    write(gui, 'src/modules/audio/index.ts', '');
    write(checkout, 'src/p4/app.svelte', "import Packager from '@packager/packager.js';");
    write(checkout, 'webpack.config.js', "path.resolve(engine, '../lib/encoding.js')");
});

afterEach(() => {
    fs.rmSync(gui, {recursive: true, force: true});
    fs.rmSync(checkout, {recursive: true, force: true});
});

test('lists the files the packager build reads and leaves out the rest', () => {
    const inputs = evaluate('packagerInputs(gui, checkout)').map(file => path.relative(gui, file));
    expect(inputs).toEqual([
        'scripts/build-packager.mjs',
        'src/lib/brand.js',
        'src/lib/encoding.js',
        'src/modules/audio/index.ts',
        'src/packager/packager.js',
        'src/packager/scaffolding/export.js',
        'src/packager/scaffolding/style.css'
    ]);
});

test('the fingerprint follows the inputs and the packager commit', () => {
    const before = fingerprint();
    write(gui, 'src/lib/editor.js', 'changed');
    expect(fingerprint()).toBe(before);
    expect(evaluate('packagerFingerprint(gui, checkout, "c2")')).not.toBe(before);
    write(gui, 'src/lib/brand.js', 'changed');
    expect(fingerprint()).not.toBe(before);
});
