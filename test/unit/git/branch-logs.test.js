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

const {computeCommitGraph, deleteRepo, getBranchLogs, git, getFs, REPO_DIR} = require('../../../src/lib/git/browser-git.js');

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
