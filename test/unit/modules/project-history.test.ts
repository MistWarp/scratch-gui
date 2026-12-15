import {describe, expect, test} from '@jest/globals';
import {
    availableBranchName,
    buildWorktreeDelta,
    filterCommits,
    historyProblem,
    layoutTimeline,
    saveBaseFor,
    saveBaseMatches,
    validBranchName,
    withHistoryWorkspace
} from '../../../src/modules/project-history';

describe('project history', () => {
    test('keeps the initial save revision and uses timestamps for older servers', () => {
        const opened = {gitHead: 'a', edited: 1, saveRevision: 'rev'};
        const base = saveBaseFor(opened);
        expect(saveBaseMatches(base, {...opened, edited: 2})).toBe(true);
        expect(saveBaseMatches(base, {...opened, gitHead: 'b'})).toBe(false);
        expect(saveBaseMatches(base, {...opened, saveRevision: 'new'})).toBe(false);
        expect(saveBaseMatches(base, {gitHead: 'a', edited: 2})).toBe(false);
        expect(saveBaseMatches(saveBaseFor({edited: 1}), {edited: 1})).toBe(true);
        expect(saveBaseFor({})).toBeNull();
    });

    test('recognizes legacy server responses and distinguishes concurrent saves from a local history problem', () => {
        expect(historyProblem({code: 'invalid_workspace', serverMessage: 'save does not descend from stored HEAD'}))
            .toBe('diverged');
        expect(historyProblem({code: 'history_diverged'})).toBe('diverged');
        expect(historyProblem({code: 'workspace_base_changed'})).toBe('changed');
        expect(historyProblem({code: 'head_changed'})).toBe('changed');
        expect(historyProblem({code: 'invalid_workspace'})).toBe('unavailable');
        expect(historyProblem({code: 'storage_full'})).toBeNull();
    });

    test('matches branch rules, including name collisions with a nested branch', () => {
        expect(validBranchName('feature/level-2')).toBe(true);
        for (const branch of ['', '.git', 'a.lock', 'a/.b', 'b.', 'a..b', 'a b', 'a//b', 'a/', 'z'.repeat(101)]) {
            expect(validBranchName(branch)).toBe(false);
        }
        const branches = ['main', 'feature/sky'];
        expect(availableBranchName('main', branches)).toBe(false);
        expect(availableBranchName('main/test', branches)).toBe(false);
        expect(availableBranchName('feature', branches)).toBe(false);
        expect(availableBranchName('feature/snow', branches)).toBe(true);
    });

    test('a label on an earlier commit does not make a straight history look like a fork', () => {
        const nodes = [
            {oid: 'c', parents: ['b']}, {oid: 'b', parents: ['a']}, {oid: 'a', parents: []}
        ];
        const logs = [{branch: 'main', oids: ['c', 'b', 'a']}, {branch: 'old', oids: ['b', 'a']}];
        const layout = layoutTimeline(nodes, logs, 'main');
        expect(layout.rows.map(row => row.lane)).toEqual([0, 0, 0]);
        expect(layout.laneCount).toBe(1);
    });

    test('draws both parents of a merge and keeps the active branch in its lane', () => {
        const nodes = [
            {oid: 'other', parents: ['base']}, {oid: 'merge', parents: ['main', 'side']},
            {oid: 'main', parents: ['base']}, {oid: 'side', parents: ['base']}, {oid: 'base', parents: []}
        ];
        const logs = [{branch: 'main', oids: ['merge', 'main', 'side', 'base']},
            {branch: 'sound', oids: ['other', 'base']}];
        const layout = layoutTimeline(nodes, logs, 'main');
        expect(layout.rows.map(row => row.lane)).toEqual([1, 0, 0, 2, 0]);
        expect(layout.edges).toHaveLength(5);
        expect(layout.rows[0]?.branch).toBe('sound');
    });

    test('filters complete branch logs by author, hash, title and message body', () => {
        const main = {oid: 'abcd1234', commit: {message: 'Level\nAdd sky', author: {name: 'Ana'}}};
        const side = {oid: 'decaf123', commit: {message: 'Fix rain', author: {name: 'Alex'}}};
        const root = {oid: 'def123a', commit: {message: 'First'}};
        const entries = [side, main, root];
        const logs = [{branch: 'main', oids: [main.oid, root.oid]}, {branch: 'sound', oids: [side.oid, root.oid]}];
        expect(filterCommits(entries, logs, 'main', '')).toEqual([main, root]);
        expect(filterCommits(entries, logs, '', '  ANA   sky  ')).toEqual([main]);
        expect(filterCommits(entries, logs, 'sound', 'abc')).toEqual([]);
        expect(filterCommits(entries, logs, 'sound', 'decaf')).toEqual([side]);
        expect(filterCommits(entries, logs, '', '')).toEqual(entries);
    });

    test('serializes workspace mutations and releases the next writer on failure', async () => {
        const order: number[] = [];
        const first = withHistoryWorkspace(async () => {
            order.push(1);
            await Promise.resolve();
            order.push(2);
            throw new Error('import failed');
        });
        const next = withHistoryWorkspace(() => Promise.resolve(order.push(3)));
        await expect(first).rejects.toThrow('import failed');
        await expect(next).resolves.toBe(3);
        expect(order).toEqual([1, 2, 3]);
    });

    test('never lets generated files overwrite history metadata or escape the archive', async () => {
        for (const name of ['.git/HEAD', 'mwp.json', '/x', 'sprite/../HEAD', 'sprite/.hidden', 'a\\b', 'a\nb']) {
            await expect(buildWorktreeDelta({
                projectId: 'p1', branch: 'main', remoteHead: 'a'.repeat(40), files: new Map([[name, 'unsafe']])
            })).rejects.toThrow('Invalid path');
        }
    });
});
