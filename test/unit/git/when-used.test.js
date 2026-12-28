import {readFileSync} from 'fs';
import path from 'path';
import * as whenUsed from '../../../src/lib/git/when-used.js';
import * as browserGit from '../../../src/lib/git/browser-git.js';
import * as mwp from '../../../src/lib/git/mwp.js';
import * as fractchTree from '../../../src/lib/git/fractch-tree.js';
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
    expect(tools.length).toBeGreaterThan(15);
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
