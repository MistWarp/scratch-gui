jest.mock('@isomorphic-git/lightning-fs', () => class TestFs {
    constructor () {
        const fs = require('fs');
        const os = require('os');
        const path = require('path');
        this.root = fs.mkdtempSync(path.join(os.tmpdir(), 'mistwarp-git-test-'));
        this.promises = {};
        for (const method of ['stat', 'lstat', 'readFile', 'writeFile', 'mkdir', 'rmdir', 'readdir', 'unlink', 'readlink']) {
            this.promises[method] = async (name, ...args) => fs.promises[method](path.join(this.root, name), ...args);
        }
        this.promises.symlink = async (target, name) => fs.promises.symlink(target, path.join(this.root, name));
    }
});

const {
    computeCommitGraph, deleteRepo, getBranchLogs, git, getFs, isInHistory, readLog, REPO_DIR
} = require('../../../src/lib/git/browser-git.js');

const commit = (message, time, parent, ref) => {
    const author = {name: 'Test', email: 'test@example.com', timestamp: time, timezoneOffset: 0};
    return git.commit({fs: getFs(), dir: REPO_DIR, message, author, committer: author, parent, ref});
};
const listed = async options => (await getBranchLogs(options)).map(({branch, commits}) => [
    branch, commits.map(({commit: {message}}) => message.trim())
]);

beforeEach(async () => {
    await deleteRepo();
    await getFs().promises.mkdir(REPO_DIR);
    await git.init({fs: getFs(), dir: REPO_DIR, defaultBranch: 'main'});
});
afterAll(() => require('fs').rmSync(getFs().root, {recursive: true, force: true}));

test('every branch lists its newest commits first, like the log of git', async () => {
    const fs = getFs();
    const base = await commit('base', 1000, [], 'refs/heads/main');
    const left = await commit('left', 3000, [base], 'refs/heads/main');
    const right = await commit('right', 2000, [base], 'refs/heads/other');
    await commit('merge', 4000, [left, right], 'refs/heads/main');
    await expect(listed()).resolves.toEqual([
        ['main', ['merge', 'left', 'right', 'base']], ['other', ['right', 'base']]
    ]);
    await expect(listed({depth: 2})).resolves.toEqual([['main', ['merge', 'left']], ['other', ['right', 'base']]]);
    const log = await git.log({fs, dir: REPO_DIR, ref: 'main'});
    expect(log.map(({commit: {message}}) => message.trim())).toEqual(['merge', 'left', 'right', 'base']);
    const graph = await computeCommitGraph();
    expect(graph.nodes.map(node => [node.commit.message.trim(), node.branches])).toEqual([
        ['merge', ['main']], ['left', ['main']], ['right', ['main', 'other']], ['base', ['main', 'other']]
    ]);
});

test('branches share the commits they have in common', async () => {
    const fs = getFs();
    const base = await commit('base', 1000, [], 'refs/heads/main');
    await git.writeRef({fs, dir: REPO_DIR, ref: 'refs/heads/other', value: base});
    const [main, other] = await getBranchLogs();
    expect(main.commits[0]).toBe(other.commits[0]);
});

test('the log ends where a shallow history ends', async () => {
    const base = await commit('base', 1000, [], 'refs/heads/main');
    const next = await commit('next', 2000, [base], 'refs/heads/main');
    await getFs().promises.writeFile(`${REPO_DIR}/.git/shallow`, `${next}\n`);
    await expect(listed()).resolves.toEqual([['main', ['next']]]);
});

test('a missing commit after the last listed one does not matter', async () => {
    const base = await commit('base', 1000, ['1'.repeat(40)], 'refs/heads/main');
    await commit('next', 2000, [base], 'refs/heads/main');
    await expect(listed({depth: 2})).resolves.toEqual([['main', ['next', 'base']]]);
    await expect(listed({depth: 3})).rejects.toThrow();
});

test('a tag with the name of a branch lists the commit, not the tag', async () => {
    const fs = getFs();
    const base = await commit('base', 1000, [], 'refs/heads/main');
    const tagger = {name: 'Test', email: 'test@example.com', timestamp: 1000, timezoneOffset: 0};
    await git.annotatedTag({fs, dir: REPO_DIR, ref: 'main', message: 'tag', tagger});
    const [{commits}] = await getBranchLogs();
    expect(commits.map(({oid}) => oid)).toEqual([base]);
});

test('a branch lists its own commits when a tag of the same name points elsewhere', async () => {
    const fs = getFs();
    const old = await commit('old', 1000, [], 'refs/heads/main');
    await commit('now', 2000, [old], 'refs/heads/main');
    await git.writeRef({fs, dir: REPO_DIR, ref: 'refs/tags/main', value: old});
    await expect(listed()).resolves.toEqual([['main', ['now', 'old']]]);
});

test('a merge of many commits lists the newest ones, like the log of git', async () => {
    const base = await commit('base', 500, [], 'refs/heads/main');
    const sides = [];
    for (let side = 0; side < 40; side++) {
        const time = 1000 + ((side * 7) % 20);
        const first = await commit(`first ${side}`, time, [base], `refs/heads/side${side}`);
        sides.push(await commit(`side ${side}`, time + (side % 5), [first], `refs/heads/side${side}`));
    }
    await commit('merge', 3000, sides, 'refs/heads/main');
    for (const depth of [1, 2, 10, 60, 100]) {
        const log = await git.log({fs: getFs(), dir: REPO_DIR, ref: 'main', depth});
        const [{commits}] = await getBranchLogs({depth});
        expect(commits.map(({oid}) => oid)).toEqual(Array.from(new Set(log.map(({oid}) => oid))));
    }
});

test('listing gives the page a turn before every commit it reads', async () => {
    const base = await commit('base', 500, [], 'refs/heads/main');
    const sides = [];
    for (let side = 0; side < 10; side++) sides.push(await commit(`side ${side}`, 1000, [base], `refs/heads/side`));
    await commit('merge', 3000, sides, 'refs/heads/main');
    await git.deleteBranch({fs: getFs(), dir: REPO_DIR, ref: 'side'});
    let now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockImplementation(() => {
        now += 50;
        return now;
    });
    const timers = jest.spyOn(global, 'setTimeout');
    await getBranchLogs({depth: 2});
    expect(timers.mock.calls.length).toBeGreaterThanOrEqual(11);
    timers.mockRestore();
    clock.mockRestore();
});

test('commits without an author or a committer are still listed', async () => {
    const fs = getFs();
    const base = await commit('base', 1000, [], 'refs/heads/main');
    const {commit: {tree}} = await git.readCommit({fs, dir: REPO_DIR, oid: base});
    const bare = await git.writeObject({
        fs, dir: REPO_DIR, type: 'commit', format: 'content', object: new TextEncoder().encode(`tree ${tree}\n\nbare\n`)
    });
    await commit('merge', 2000, [bare, base], 'refs/heads/main');
    await expect(listed()).resolves.toEqual([['main', ['merge', 'base', 'bare']]]);
    const {nodes} = await computeCommitGraph();
    expect(nodes.map(({oid}) => oid)).toEqual([expect.any(String), base, bare]);
});

test('the project status lists commits the same way', async () => {
    const fs = getFs();
    const base = await commit('base', 1000, [], 'refs/heads/main');
    const {commit: {tree}} = await git.readCommit({fs, dir: REPO_DIR, oid: base});
    const bare = await git.writeObject({
        fs, dir: REPO_DIR, type: 'commit', format: 'content', object: new TextEncoder().encode(`tree ${tree}\n\nbare\n`)
    });
    const merge = await commit('merge', 2000, [bare, base], 'refs/heads/main');
    const commits = await readLog({depth: 20});
    expect(commits.map(({oid}) => oid)).toEqual([merge, base, bare]);
    await expect(readLog({ref: 'refs/heads/missing', depth: 20})).rejects.toThrow('missing');
});

test('a branch that cannot be found does not hide the others', async () => {
    const base = await commit('base', 1000, [], 'refs/heads/main');
    await getFs().promises.writeFile(`${REPO_DIR}/.git/packed-refs`, `${base} refs/headsx/odd\n`);
    await expect(listed()).resolves.toEqual([['main', ['base']]]);
});

test('a commit is in the history of its descendants only', async () => {
    const base = await commit('base', 1000, [], 'refs/heads/main');
    const left = await commit('left', 2000, [base], 'refs/heads/main');
    const right = await commit('right', 3000, [base], 'refs/heads/other');
    const merge = await commit('merge', 4000, [left, right], 'refs/heads/main');
    await expect(isInHistory(right, merge)).resolves.toBe(true);
    await expect(isInHistory(base, merge)).resolves.toBe(true);
    await expect(isInHistory(merge, merge)).resolves.toBe(true);
    await expect(isInHistory(left, right)).resolves.toBe(false);
    await expect(isInHistory(merge, base)).resolves.toBe(false);
});

test('a shallow history still knows the commit it starts after', async () => {
    const missing = 'a'.repeat(40);
    const start = await commit('start', 1000, [missing], 'refs/heads/main');
    const next = await commit('next', 2000, [start], 'refs/heads/main');
    await getFs().promises.writeFile(`${REPO_DIR}/.git/shallow`, `${start}\n`);
    await expect(isInHistory(missing, next)).resolves.toBe(true);
    await expect(isInHistory('b'.repeat(40), next)).resolves.toBe(false);
});

test('objects that are not files of their own are looked for one at a time', async () => {
    const oids = Array.from('abcde', letter => letter.repeat(40));
    let turns = 0;
    const timer = setInterval(() => turns++, 0);
    const seen = await Promise.all(oids.map(async oid => {
        await expect(git.readCommit({fs: getFs(), dir: REPO_DIR, oid})).rejects.toThrow('Could not find');
        return turns;
    }));
    clearInterval(timer);
    expect(new Set(seen).size).toBeGreaterThan(2);
});

test('an object that reads as nothing gives the page a turn too', async () => {
    const fs = getFs();
    const names = Array.from('abcde', letter => `${REPO_DIR}/.git/objects/${letter.repeat(2)}/${letter.repeat(38)}`);
    for (const name of names) {
        await fs.promises.mkdir(name.slice(0, -39)).catch(() => {});
        await fs.promises.writeFile(name, '');
    }
    let turns = 0;
    const timer = setInterval(() => turns++, 0);
    const seen = await Promise.all(names.map(async name => {
        await expect(fs.promises.readFile(name, 'utf8')).resolves.toBe('');
        return turns;
    }));
    clearInterval(timer);
    expect(new Set(seen).size).toBeGreaterThan(2);
});
