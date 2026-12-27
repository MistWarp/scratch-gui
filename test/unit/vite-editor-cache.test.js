import {execFileSync} from 'child_process';
import path from 'path';

test('the offline editor uses the built entry, its imports, and the styles for this build', () => {
    const result = execFileSync(process.execPath, ['--input-type=module', '-e', `
        import {strict as assert} from 'node:assert';
        import {createHash} from 'node:crypto';
        import fs from 'node:fs';
        import os from 'node:os';
        import path from 'node:path';
        import {editorCacheFiles, writeEditorCache} from './scripts/vite-editor-cache.mjs';
        const output = fs.mkdtempSync(path.join(os.tmpdir(), 'mw-editor-'));
        const write = (name, text) => fs.writeFileSync(path.join(output, name), text);
        const html = '<head><link rel="stylesheet" href="/site/assets/gui.css">' +
            '<script type="module" src="/site/assets/start.js"></script></head>';
        const entry = 'import "./base.js"; import("./blocks.js"); import("./later.js"); const u = import.meta.url';
        const chunk = id => ({type: 'chunk', modules: {[id]: {}}});
        const bundle = {
            'assets/start.js': chunk('/src/start.jsx'),
            'assets/base.js': chunk('/src/base.jsx'),
            'assets/blocks.js': {
                ...chunk('/src/generated/scratch-blocks.js'),
                viteMetadata: {importedCss: new Set(['assets/blocks.css'])}
            },
            'assets/later.js': chunk('/src/later.jsx')
        };
        try {
            fs.mkdirSync(path.join(output, 'assets'));
            write('editor.html', html);
            write('assets/start.js', entry);
            write('assets/base.js', 'export const x = 1');
            write('assets/blocks.js', 'import "./base.js"');
            write('assets/gui.css', 'body{}');
            write('assets/blocks.css', 'g{}');
            const {entry: names, modules, css} = await editorCacheFiles(output, html, bundle);
            assert.deepEqual(names, ['assets/start.js']);
            assert.deepEqual(Object.keys(modules), ['assets/start.js', 'assets/base.js', 'assets/blocks.js']);
            assert.deepEqual(css.map(item => item[0]), ['assets/gui.css', 'assets/blocks.css']);
            const main = modules['assets/start.js'];
            assert.equal(main.integrity, 'sha256-' + createHash('sha256').update(entry).digest('base64'));
            assert.deepEqual(main.changes.map(([start, end, target]) => [entry.slice(start, end), target]), [
                ['./base.js', 'assets/base.js'], ['"./blocks.js"', 'assets/blocks.js'],
                ['"./later.js"', 'assets/later.js'], ['import.meta', null]
            ]);
            await writeEditorCache({output, bundle, root: '/site/', boot: 'boot()', worker: 'worker()'});
            const result = fs.readFileSync(path.join(output, 'editor.html'), 'utf8');
            const file = result.split('content="/site/')[1].split('"')[0];
            const source = fs.readFileSync(path.join(output, file), 'utf8');
            const manifest = JSON.parse(source.split('\\n')[0].slice('const publicEditor = '.length, -1));
            assert.equal(manifest.file, file);
            assert.equal(manifest.modules['assets/start.js'].integrity, main.integrity);
            assert.equal(manifest.css[0][1], 'sha256-' + createHash('sha256').update('body{}').digest('base64'));
            assert.ok(result.indexOf('mw-editor-cache') < result.indexOf('type="module"'));
            const boot = result.match(/data-boot="([^"]+)"/)[1];
            assert.ok(Buffer.from(boot, 'base64').toString().includes('<script>boot();'));
            process.stdout.write(result);
            delete bundle['assets/base.js'];
            await assert.rejects(editorCacheFiles(output, html, bundle), /Missing editor import/);
        } finally {
            fs.rmSync(output, {recursive: true, force: true});
        }
    `], {cwd: path.resolve(__dirname, '../..'), encoding: 'utf8'});
    expect(result).toMatch(/name="mw-editor-cache" content="\/site\/assets\/editor-cache-[a-f0-9]{20}\.js"/);
});
