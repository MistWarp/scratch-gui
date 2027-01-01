import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const revision = '957d3e5bd898ef4b8f118afc38fd61eb131b4858';
const repository = 'https://git.rotur.dev/originChats/client.git';
const checkout = path.resolve('node_modules/.cache/originchats', revision);
const dist = path.join(checkout, 'packages/chat/dist');
const marker = path.join(checkout, '.built');
const target = path.resolve(process.argv[2], 'chat-library');
const run = (program, args) => execFileSync(program, args, {cwd: checkout, stdio: 'inherit'});

fs.mkdirSync(checkout, {recursive: true});
if (!fs.existsSync(path.join(checkout, '.git'))) run('git', ['init', '--quiet']);
if (!fs.existsSync(marker) || !fs.existsSync(path.join(dist, 'chat.js')) ||
    !fs.existsSync(path.join(dist, 'style.css'))) {
    run('git', ['fetch', '--depth=1', '--no-tags', repository, revision]);
    run('git', ['checkout', '--detach', '--force', revision]);
    const head = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: checkout, encoding: 'utf8'}).trim();
    if (head !== revision) throw new Error('Wrong originChats revision');
    run('pnpm', ['install', '--frozen-lockfile', '--ignore-scripts']);
    run('pnpm', ['run', 'build:chat']);
    fs.writeFileSync(marker, revision);
}
for (const file of ['chat.js', 'style.css']) {
    if (!fs.existsSync(path.join(dist, file))) throw new Error(`Missing originChats library file ${file}`);
}
fs.cpSync(dist, target, {recursive: true});
