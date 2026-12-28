import {readFileSync} from 'fs';
import path from 'path';
import * as whenUsed from '../../../src/lib/git/when-used.js';
import * as browserGit from '../../../src/lib/git/browser-git.js';
import * as mwp from '../../../src/lib/git/mwp.js';
import * as fractchTree from '../../../src/lib/git/fractch-tree.js';
import JSZip from '@turbowarp/jszip';
import {mayHoldHistory} from '../../../src/lib/git/repo.js';
import * as storedAssets from '../../../src/lib/git/stored-assets.js';

jest.mock('../../../src/lib/git/mwp.js', () => {
    const actual = jest.requireActual('../../../src/lib/git/mwp.js');
    return {...actual, checkHistoryBeforeSave: jest.fn(() => Promise.resolve(true))};
});

test('every tool that loads later exists in the module it names', () => {
    const source = readFileSync(path.resolve(__dirname, '../../../src/lib/git/when-used.js'), 'utf8');
    const modules = {
        loadBrowserGit: browserGit, loadMwpFiles: mwp, loadFractchTree: fractchTree, loadStoredAssets: storedAssets
    };
    const tools = [...source.matchAll(/export const (\w+) = whenUsed\((\w+), '(\w+)'\)/g)];
    expect(tools.length).toBeGreaterThan(14);
    for (const [, exported, load, name] of tools) {
        expect(exported).toBe(name);
        expect(typeof modules[load][name]).toBe('function');
        expect(typeof whenUsed[exported]).toBe('function');
    }
});

test('the save dialog waits for the history check once the tools are there', async () => {
    await expect(whenUsed.checkHistoryBeforeSave()).resolves.toBe(true);
    expect(mwp.checkHistoryBeforeSave).toHaveBeenCalledTimes(1);
});

const zipOf = files => {
    const zip = new JSZip();
    for (const name of files) zip.file(name, 'text');
    return zip.generateAsync({type: 'arraybuffer'});
};

test('only a project file that carries its history asks for the Git tools', async () => {
    const plain = await zipOf(['project.json', 'cat.svg']);
    const withHistory = await zipOf(['project.json', '.mistwarp-git/HEAD']);
    expect(mayHoldHistory(plain)).toBe(false);
    expect(mayHoldHistory(new Uint8Array(plain))).toBe(false);
    expect(mayHoldHistory(withHistory)).toBe(true);
    expect(mayHoldHistory(new TextEncoder().encode('{"targets": []}'))).toBe(false);
    expect(mayHoldHistory(withHistory.slice(0, withHistory.byteLength - 30))).toBe(true);
    expect(mayHoldHistory(new Blob([plain]))).toBe(true);
});

describe('when the Git tools can not be downloaded', () => {
    const missing = () => {
        throw new TypeError('Failed to fetch dynamically imported module: browser-git.js');
    };
    let plain;
    let withHistory;
    let tools;
    let deleteRepo;
    let reportDamagedHistory;

    beforeAll(async () => {
        plain = await zipOf(['project.json']);
        withHistory = await zipOf(['project.json', '.mistwarp-git/HEAD']);
    });

    beforeEach(() => {
        jest.resetModules();
        jest.useFakeTimers();
        deleteRepo = jest.fn(() => Promise.resolve());
        reportDamagedHistory = jest.fn();
        jest.doMock('../../../src/lib/git/browser-git.js', missing);
        jest.doMock('../../../src/lib/git/workspace.js', () => ({deleteRepo}));
        jest.doMock('../../../src/modules/project-file', () => ({reportDamagedHistory}));
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        tools = require('../../../src/lib/git/when-used.js');
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    const settle = async promise => {
        const result = promise.then(value => ({value}), error => ({error}));
        await jest.advanceTimersByTimeAsync(1500);
        return result;
    };

    test('an ordinary project still opens and clears the previous history', async () => {
        await expect(settle(tools.importRepoFromSb3(plain))).resolves.toEqual({value: false});
        expect(deleteRepo).toHaveBeenCalledTimes(1);
        expect(reportDamagedHistory).not.toHaveBeenCalled();
    });

    test('a project with history opens without it and says so', async () => {
        await expect(settle(tools.importRepoFromSb3(withHistory))).resolves.toEqual({value: false});
        expect(deleteRepo).toHaveBeenCalledTimes(1);
        expect(reportDamagedHistory).toHaveBeenCalledTimes(1);
    });

    test('other tools explain what happened', async () => {
        const {error} = await settle(tools.getRemotes());
        expect(error.message).toContain('could not be downloaded');
    });
});
