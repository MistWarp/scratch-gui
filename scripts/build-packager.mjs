import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {packagerFingerprint} from './packager-inputs.mjs';

const ARCHIVE = 'packager-build.tar.gz';
const MANIFEST = 'packager-build.json';
const MAX_ARCHIVE_BYTES = 24 * 1024 * 1024;

const output = path.resolve(process.argv[2]);
const checkout = path.dirname(output);
const archive = path.join(checkout, ARCHIVE);
const run = (command, args, cwd) => execFileSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: {...process.env, SCRATCH_GUI: path.resolve('.'), ENABLE_SERVICE_WORKER: '1'}
});
const digest = contents => createHash('sha256').update(contents)
    .digest('hex');
const hasPage = () => fs.existsSync(path.join(output, 'index.html'));

const publishedBuilds = branch => {
    const origins = [process.env.MW_PACKAGER_ORIGIN || 'https://mistwarp.org'];
    if (branch && branch !== 'develop') {
        const alias = branch.toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .slice(0, 28)
            .replace(/^-|-$/g, '');
        origins.unshift(`https://${alias}.scratch-gui.pages.dev`);
    }
    return origins.map(origin => `${origin}/package`);
};
const fetchOk = async url => {
    const response = await fetch(url, {signal: AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error(`${url} returned ${response.status}`);
    return response;
};
const reuse = async (base, fingerprint) => {
    const published = await (await fetchOk(`${base}/${MANIFEST}`)).json();
    if (published.fingerprint !== fingerprint) throw new Error(`${base} was built from other sources`);
    const contents = Buffer.from(await (await fetchOk(`${base}/${ARCHIVE}?${fingerprint}`)).arrayBuffer());
    if (digest(contents) !== published.sha256) throw new Error(`${base}/${ARCHIVE} does not match its manifest`);
    fs.writeFileSync(archive, contents);
    fs.rmSync(output, {recursive: true, force: true});
    fs.mkdirSync(output, {recursive: true});
    run('tar', ['-xzf', archive, '-C', output]);
    if (!hasPage()) throw new Error(`${base}/${ARCHIVE} has no index.html`);
    console.log(`Using the packager build from ${base}`);
};
const reuseAny = async fingerprint => {
    for (const base of publishedBuilds(process.env.CF_PAGES_BRANCH)) {
        try {
            await reuse(base, fingerprint);
            return true;
        } catch (error) {
            console.log(`Not reusing a packager build: ${error.message}`);
        }
    }
    return false;
};

fs.rmSync(checkout, {recursive: true, force: true});
run('git', ['clone', '--depth', '1', '--branch', 'master', 'https://github.com/MistWarp/packager', checkout]);
const commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: checkout, encoding: 'utf8'}).trim();
const fingerprint = packagerFingerprint(path.resolve('.'), checkout, commit);
if (!await reuseAny(fingerprint)) {
    fs.rmSync(output, {recursive: true, force: true});
    run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'], checkout);
    run('npm', ['run', 'build-prod'], checkout);
    for (const file of fs.readdirSync(output)) {
        if (/^example.*\.(?:html|sb3)$/.test(file)) fs.rmSync(path.join(output, file));
    }
    if (!hasPage()) throw new Error(`The packager build did not produce ${output}`);
    run('tar', ['-czf', archive, '-C', output, '.']);
}
if (fs.statSync(archive).size <= MAX_ARCHIVE_BYTES) {
    fs.copyFileSync(archive, path.join(output, ARCHIVE));
    const sha256 = digest(fs.readFileSync(archive));
    fs.writeFileSync(path.join(output, MANIFEST), `${JSON.stringify({commit, fingerprint, sha256})}\n`);
}
