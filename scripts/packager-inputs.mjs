import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const EXTENSIONS = ['', '.js', '.ts', '.tsx', '.jsx', '.mjs', '.json', '/index.js', '/index.ts'];
const SCRIPT = /\.(?:[cm]?[jt]sx?|svelte)$/;
const RELATIVE = /['"`](\.\.?\/[^'"`\n?]+)/g;
const ENGINE = /['"`](?:@packager\/|(?=\.\.\/(?:lib|modules)\/))([^'"`\n?*]+)/g;

const isFile = file => Boolean(fs.statSync(file, {throwIfNoEntry: false})?.isFile());
const isDirectory = file => Boolean(fs.statSync(file, {throwIfNoEntry: false})?.isDirectory());
const list = directory => fs.readdirSync(directory, {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile())
    .map(entry => path.join(entry.parentPath, entry.name));
const resolve = target => {
    const file = EXTENSIONS.map(extension => target + extension).find(isFile);
    if (file) return [file];
    return isDirectory(target) ? list(target) : [];
};
const references = (file, pattern, from) => [...fs.readFileSync(file, 'utf8').matchAll(pattern)]
    .flatMap(match => resolve(path.resolve(from, match[1])));

export const packagerInputs = (gui, checkout) => {
    const engine = path.resolve(gui, 'src/packager');
    const packagerSources = [...list(path.join(checkout, 'src')), path.join(checkout, 'webpack.config.js')]
        .filter(file => SCRIPT.test(file));
    const queue = [
        path.resolve(gui, 'scripts/build-packager.mjs'),
        ...list(engine).filter(file => path.dirname(file) !== engine),
        ...packagerSources.flatMap(file => references(file, ENGINE, engine))
    ];
    const seen = new Set();
    while (queue.length) {
        const file = queue.pop();
        if (seen.has(file)) continue;
        seen.add(file);
        if (SCRIPT.test(file)) queue.push(...references(file, RELATIVE, path.dirname(file)));
    }
    return [...seen].sort();
};

export const packagerFingerprint = (gui, checkout, commit) => {
    const hash = createHash('sha256').update(commit);
    for (const file of packagerInputs(gui, checkout)) {
        const contents = fs.readFileSync(file);
        hash.update(`\0${path.relative(gui, file)}\0${contents.length}\0`).update(contents);
    }
    return hash.digest('hex');
};
