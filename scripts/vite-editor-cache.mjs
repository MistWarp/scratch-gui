import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {init, parse} from 'es-module-lexer';

const checksum = data => createHash('sha256').update(data)
    .digest('base64');
const translation =
    /\/(?:generated\/editor-locales|packager\/locales|scratch-l10n\/src\/locale-data)\/([\w-]+)\.(?:json|js)$/;
const isInitial = id => id.includes('/fake-indexeddb/') ||
    /\/(?:generated\/scratch-blocks\.js|addon-entries\.js|code-workbench\.jsx|extension-library\.jsx)$/.test(id);

export const editorCacheFiles = async (output, html, bundle) => {
    await init;
    const entry = [...html.matchAll(/<script type="module" [^>]*src="[^"]*?(assets\/[^"/]+\.js)"/g)]
        .map(match => match[1]);
    const styles = new Set([...html.matchAll(/<link rel="stylesheet" [^>]*href="[^"]*?(assets\/[^"/]+\.css)"/g)]
        .map(match => match[1]));
    if (!entry.length || !styles.size) throw new Error('No editor scripts or styles were built.');
    const modules = {};
    const visit = (file, locale) => {
        if (modules[file]) return;
        const chunk = bundle[file];
        if (chunk?.type !== 'chunk') throw new Error(`Missing editor module ${file}`);
        const code = fs.readFileSync(path.join(output, file), 'utf8');
        const changes = [];
        modules[file] = {integrity: `sha256-${checksum(code)}`, changes, locale};
        for (const name of chunk.viteMetadata?.importedCss || []) styles.add(name);
        for (const {start, end, type, specifier} of parse(code)[0]) {
            if (type === 'import-meta') changes.push([start, end, null]);
            if (!specifier?.startsWith('.')) continue;
            const name = path.posix.join(path.posix.dirname(file), specifier);
            if (!bundle[name]) throw new Error(`Missing editor import ${name}`);
            changes.push([start, end, name, type === 'dynamic']);
            const ids = Object.keys(bundle[name].modules);
            if (type === 'static' || ids.some(isInitial)) visit(name);
            else {
                const language = ids.map(id => translation.exec(id)?.[1]).find(Boolean);
                if (language) visit(name, language.toLowerCase());
            }
        }
    };
    entry.forEach(name => visit(name));
    const css = [...styles].map(file => [file, `sha256-${checksum(fs.readFileSync(path.join(output, file)))}`]);
    return {entry, modules, css};
};

export const writeEditorCache = async ({output, bundle, root, boot, worker}) => {
    const file = path.join(output, 'editor.html');
    const html = fs.readFileSync(file, 'utf8');
    const files = await editorCacheFiles(output, html, bundle);
    const hash = createHash('sha256').update(JSON.stringify({files, boot, worker}))
        .digest('hex')
        .slice(0, 20);
    const script = `assets/editor-cache-${hash}.js`;
    const content = `const publicEditor = ${JSON.stringify({...files, file: script})};\n${worker}`;
    fs.writeFileSync(path.join(output, script), content);
    const shell = '<!DOCTYPE html><html translate="no"><head><meta charset="utf-8">' +
        '<meta name="referrer" content="no-referrer">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
        `<body><div id="app"></div><script>${boot}` +
        ';document.currentScript.remove()</script></body></html>';
    const tag = `<meta name="mw-editor-cache" content="${root}${script}" ` +
        `data-boot="${Buffer.from(shell).toString('base64')}">`;
    const start = html.includes('</title>') ? '</title>' : '<head>';
    fs.writeFileSync(file, html.replace(start, `${start}\n    ${tag}`));
};
