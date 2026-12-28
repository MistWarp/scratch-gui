/** @jest-environment node */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const runBuild = async (initialEnv = {}, args = ['--site-only'], siblingDocs = false, gitHead = 'commit-at-build-start') => {
    let head = gitHead;
    const identities = [];
    const builds = [];
    const steps = [];
    const environment = {...initialEnv};
    const script = name => fs.readFileSync(path.resolve(__dirname, `../../../scripts/${name}`), 'utf8')
        .replace(/^import .*;\n/gm, '')
        .replace(/^export /gm, '');
    const source = script('build-id.mjs') + script('build.mjs');
    const context = {
        process: {env: environment,
            argv: ['node', 'build.mjs', ...args],
            cwd: () => '/test',
            execPath: '/node'},
        loadEnv: () => ({}),
        fs: {existsSync: file => siblingDocs && file === '../docs/build'},
        os: {tmpdir: () => '/tmp'},
        path,
        build: async () => {
            steps.push('build');
            builds.push({...environment});
            identities.push(environment.MW_BUILD_ID || environment.GITHUB_SHA || head);
            // A commit made while the first compilation is running must not
            // change the identity of the library build or version.json.
            if (head !== null) head = 'commit-made-during-build';
        },
        execFileSync: (command, commandArgs) => {
            if (command === 'git') {
                if (head === null) throw new Error('not a git repository');
                return head;
            }
            if (command === 'pnpm') steps.push(`pnpm ${commandArgs.join(' ')}`);
            if (commandArgs[0] === 'scripts/sync-forks.mjs') steps.push('sync-forks');
            if (commandArgs[0] === 'scripts/build-docs.mjs') steps.push(`build-docs ${commandArgs[1]}`);
            if (commandArgs[0] === 'scripts/write-version.mjs') {
                identities.push(environment.MW_BUILD_ID || environment.GITHUB_SHA || head);
            }
        }
    };
    await vm.runInNewContext(`(async () => {${source}})()`, context);
    return {identities, environment, builds, steps};
};

test('all build passes and version.json use the commit captured before compilation', async () => {
    const {identities} = await runBuild();
    expect(identities).toEqual(Array(2).fill('commit-at-build-start'));
});

test('an explicit deployment identity is kept for every build output', async () => {
    const {identities, environment} = await runBuild({MW_BUILD_ID: 'release-id', MW_BUILD_TIME: 'release-time'});
    expect(identities).toEqual(Array(2).fill('release-id'));
    expect(environment.MW_BUILD_TIME).toBe('release-time');
});

test('CI identity takes precedence over the checkout commit', async () => {
    const {identities} = await runBuild({GITHUB_SHA: 'ci-commit'});
    expect(identities).toEqual(Array(2).fill('ci-commit'));
});

test('builds outside a git checkout fall back to a dev identity', async () => {
    const {identities, environment} = await runBuild({}, ['--site-only'], false, null);
    expect(environment.MW_BUILD_ID).toBe('dev');
    expect(identities).toEqual(Array(2).fill('dev'));
});

test('deployment compiles every site entry in one pass', async () => {
    const {builds} = await runBuild({BUILD_DIR: 'deploy-build', MW_COMMUNITY: 'true'});
    expect(builds).toHaveLength(1);
    expect(builds[0].ONLY_ENTRY).toBeUndefined();
    expect(builds[0].MW_SKIP_EDITOR).toBeUndefined();
    expect(builds[0].BUILD_DIR).toBe('deploy-build');
});

test('build:all compiles the site once and then the library with the same identity', async () => {
    const {builds, identities} = await runBuild({}, []);
    expect(builds).toHaveLength(2);
    expect(builds[0].BUILD_MODE).toBeUndefined();
    expect(builds[1].BUILD_MODE).toBe('dist');
    expect(identities).toEqual(Array(3).fill('commit-at-build-start'));
});

test('standalone editor builds retain their selected entry without building the library', async () => {
    const {builds} = await runBuild({ONLY_ENTRY: 'editor'}, []);
    expect(builds).toHaveLength(1);
    expect(builds[0].ONLY_ENTRY).toBe('editor');
    expect(builds[0].BUILD_MODE).toBeUndefined();
});

test('Cloudflare Pages builds leave the fork pins to scripts/cloudflare-build.mjs', async () => {
    expect((await runBuild()).steps).toEqual(['build']);
    expect((await runBuild({CF_PAGES: '1'})).steps).toEqual(['build-docs /tmp/mistwarp-docs/build', 'build']);
});

test('Cloudflare Pages builds hand the docs site to the site build', async () => {
    const {builds} = await runBuild({CF_PAGES: '1'});
    expect(builds[0].MW_DOCS_BUILD).toBe('/tmp/mistwarp-docs/build');
});

test('a sibling docs build or an explicit docs build skips building the docs', async () => {
    expect((await runBuild({MW_BUILD_DOCS: '1'}, ['--site-only'], true)).steps).toEqual(['build']);
    const {steps, builds} = await runBuild({MW_BUILD_DOCS: '1', MW_DOCS_BUILD: '/docs-output'});
    expect(steps).toEqual(['build']);
    expect(builds[0].MW_DOCS_BUILD).toBe('/docs-output');
});

test.each(['', 'false', '1', 'true'])('critical release flag is opt-in (%s)', flag => {
    const directory = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mw-version-'));
    try {
        require('child_process').execFileSync(process.execPath, ['scripts/write-version.mjs', directory], {
            env: {...process.env, MW_CRITICAL_UPDATE: flag}
        });
        const version = JSON.parse(fs.readFileSync(path.join(directory, 'version.json'), 'utf8'));
        expect(version.critical).toBe(flag === 'true');
        expect(version.releases.length).toBeGreaterThan(0);
    } finally {
        fs.rmSync(directory, {recursive: true});
    }
});
