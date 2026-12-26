import {execFileSync} from 'child_process';
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '../..');
const samples = path.join(root, 'node_modules/scratch-vm/src/extensions/scratch3_music/assets');

const buildManifest = assetsInlineLimit => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
    import {build} from 'vite';
    import {scratchCompatibility} from './vite.config.mjs';
    const {output} = await build({
        configFile: false,
        logLevel: 'silent',
        publicDir: false,
        plugins: [scratchCompatibility(), {
            name: 'test-entry',
            resolveId: id => (id === 'test-entry' ? id : null),
            load: id => (id === 'test-entry' ? \`
                import manifest from 'scratch-vm/src/extensions/scratch3_music/manifest.js';
                export {manifest};
            \` : null)
        }],
        build: {
            write: false,
            assetsInlineLimit: ${assetsInlineLimit},
            rolldownOptions: {input: 'test-entry', preserveEntrySignatures: 'strict'}
        }
    });
    const script = output.find(file => file.type === 'chunk').code;
    const {manifest} = await import('data:text/javascript;base64,' + Buffer.from(script).toString('base64'));
    process.stdout.write(JSON.stringify({
        manifest,
        files: output.filter(file => file.type === 'asset').map(file => '/' + file.fileName)
    }));
`], {cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024}));

const sampleNames = fs.readdirSync(samples, {recursive: true})
    .filter(name => name.endsWith('.mp3'))
    .map(name => name.split(path.sep).join('/'))
    .sort();

test('the site build gives every music sample the address of a file it emits', () => {
    const {manifest, files} = buildManifest(2048);
    expect(sampleNames.length).toBeGreaterThan(0);
    expect(Object.keys(manifest).sort()).toEqual(sampleNames);
    const addresses = Object.values(manifest).filter(address => !String(address).startsWith('data:audio/mpeg;base64,'));
    expect(addresses.length).toBeGreaterThan(0);
    expect(files).toEqual(expect.arrayContaining(addresses));
}, 60000);

test('a packaged project carries every music sample with it', () => {
    const {manifest} = buildManifest('Infinity');
    expect(Object.keys(manifest).sort()).toEqual(sampleNames);
    for (const [name, address] of Object.entries(manifest)) {
        const expected = fs.readFileSync(path.join(samples, name)).toString('base64');
        expect(address === `data:audio/mpeg;base64,${expected}`).toBe(true);
    }
}, 60000);
