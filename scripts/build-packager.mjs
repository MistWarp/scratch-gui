import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const output = path.resolve(process.argv[2]);
const checkout = path.dirname(output);
const run = (command, args, cwd) => execFileSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: {...process.env, SCRATCH_GUI: path.resolve('.'), ENABLE_SERVICE_WORKER: '1'}
});

fs.rmSync(checkout, {recursive: true, force: true});
run('git', ['clone', '--depth', '1', '--branch', 'master', 'https://github.com/MistWarp/packager', checkout]);
run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], checkout);
run('npm', ['run', 'build-prod'], checkout);
for (const file of fs.readdirSync(output)) {
    if (/^example.*\.(?:html|sb3)$/.test(file)) fs.rmSync(path.join(output, file));
}
if (!fs.existsSync(path.join(output, 'index.html'))) throw new Error(`The packager build did not produce ${output}`);
