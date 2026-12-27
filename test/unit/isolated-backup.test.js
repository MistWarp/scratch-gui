import 'fake-indexeddb/auto';
import {deserialize, serialize} from 'v8';

import backups from '../../src/lib/api/restore-points.js';
import {backupCopy, backupTime, projectFiles, projectIdentity, refreshProject} from '../../src/lib/locked-editor.js';
import log from '../../src/lib/utils/log';
import {resourcesOf} from '../../src/modules/locked-editor';

jest.mock('../../src/lib/locked-editor.js', () => ({
    backupCopy: jest.fn(),
    backupTime: jest.fn(),
    opensInFrame: () => true,
    projectFiles: jest.fn(),
    projectIdentity: jest.fn(),
    projectPicture: () => null,
    refreshProject: jest.fn()
}));

if (!global.structuredClone) global.structuredClone = value => deserialize(serialize(value));

const files = version => ({
    'project.json': Uint8Array.of(version),
    'kept.png': Uint8Array.of(42),
    'missing.wav': Uint8Array.of(8)
});
const vm = {runtime: {stageWidth: 480, stageHeight: 360}, emit: jest.fn(), loadProject: jest.fn()};

beforeEach(() => {
    jest.clearAllMocks();
    backupCopy.mockReturnValue(null);
    backupTime.mockReturnValue(null);
    projectIdentity.mockReturnValue({});
    projectFiles.mockReturnValue(files(1));
    refreshProject.mockImplementation(() => projectFiles.mockReturnValue(files(2)));
});

test('a concurrent backup can save a validated copy with no second request to the frame', async () => {
    backupCopy.mockReturnValue(null);
    expect(await backups.saveCachedRestorePoint(vm, 'no copy')).toBeUndefined();
    backupCopy.mockReturnValue('stale');
    const id = await backups.saveCachedRestorePoint(vm, 'drawing');
    expect(refreshProject).not.toHaveBeenCalled();
    await backups.loadRestorePoint(vm, id);
    expect(vm.loadProject.mock.calls[0][0][0]).toBe(1);
});

test('hiding a tab with an up-to-date copy needs no round trip to the frame', async () => {
    backupCopy.mockReturnValue('current');
    const remember = jest.fn();
    const id = await backups.createRestorePoint(vm, 'drawing', backups.TYPE_AUTOMATIC, remember);
    expect(remember).toHaveBeenCalledWith(id);
    expect(refreshProject).not.toHaveBeenCalled();
});

test('on hide the last readable copy is available for recovery before refreshing the latest edits', async () => {
    backupCopy.mockReturnValue('stale');
    const remember = jest.fn();
    const latest = await backups.createRestorePoint(vm, 'drawing', backups.TYPE_AUTOMATIC, remember);
    expect(remember.mock.invocationCallOrder[0]).toBeLessThan(refreshProject.mock.invocationCallOrder[0]);
    const first = remember.mock.calls[0][0];
    expect(first).not.toEqual(latest);
    await backups.loadRestorePoint(vm, first);
    await backups.loadRestorePoint(vm, latest);
    expect(vm.loadProject.mock.calls.map(([bytes]) => bytes[0])).toEqual([1, 2]);
});

test('a project switch while the page is hidden cannot save a different file under the old title', async () => {
    backupCopy.mockReturnValue('stale');
    const remember = jest.fn();
    const pending = backups.createRestorePoint(vm, 'drawing', backups.TYPE_AUTOMATIC, remember);
    projectIdentity.mockReturnValue({});
    await pending;
    expect(remember).not.toHaveBeenCalled();
    expect(refreshProject).not.toHaveBeenCalled();
});

test.each([backups.TYPE_MANUAL, backups.TYPE_AUTOMATIC])(
    'a stopped frame still leaves its last readable edits on the device for backup type %i',
    async type => {
        backupCopy.mockReturnValue('stale');
        refreshProject.mockRejectedValueOnce(new Error('stopped'));
        const time = Date.now() - 240000;
        backupTime.mockReturnValue(time);
        const fallback = jest.fn();
        const id = await backups.createRestorePoint(vm, 'drawing', type, null, fallback);
        expect(fallback).toHaveBeenCalledTimes(1);
        const {restorePoints} = await backups.getAllRestorePoints();
        expect(restorePoints.find(point => point.id === id).created).toBe(Math.round(time / 1000));
        await backups.loadRestorePoint(vm, id);
        expect(vm.loadProject.mock.calls[0][0][0]).toBe(1);
    }
);

test('a failed refresh on exit returns the backup already written', async () => {
    backupCopy.mockReturnValue('stale');
    refreshProject.mockRejectedValueOnce(new Error('stopped'));
    const remember = jest.fn();
    const id = await backups.createRestorePoint(vm, 'drawing', backups.TYPE_AUTOMATIC, remember);
    expect(remember).toHaveBeenCalledWith(id);
    expect(vm.emit.mock.calls.filter(([name]) => name === 'RESTORE_POINT_START')).toHaveLength(1);
});

test('a failed timed backup can reuse the backup started while hiding the page', async () => {
    backupCopy.mockReturnValue('stale');
    refreshProject.mockRejectedValueOnce(new Error('stopped'));
    const id = await backups.createRestorePoint(vm, 'drawing', backups.TYPE_AUTOMATIC, null,
        () => Promise.resolve(42));
    expect(id).toBe(42);
    expect(projectFiles).not.toHaveBeenCalled();
});

test('a refresh failure cannot back up a different project or invent an empty copy', async () => {
    refreshProject.mockRejectedValue(new Error('stopped'));
    await expect(backups.createRestorePoint(vm, 'drawing', backups.TYPE_AUTOMATIC)).rejects.toThrow('stopped');
    backupCopy.mockReturnValue('current');
    const pending = backups.createRestorePoint(vm, 'drawing', backups.TYPE_AUTOMATIC);
    projectIdentity.mockReturnValue({});
    expect(await pending).toBeUndefined();
    expect(projectFiles).not.toHaveBeenCalled();
});

test('a missing asset does not prevent opening the rest of a backup', async () => {
    const id = await backups.createRestorePoint(vm, 'drawing', backups.TYPE_MANUAL);
    const db = await new Promise(resolve => {
        const open = indexedDB.open('TW_RestorePoints');
        open.onsuccess = () => resolve(open.result);
    });
    await new Promise(resolve => {
        const transaction = db.transaction('assets', 'readwrite');
        transaction.objectStore('assets').delete('missing.wav');
        transaction.oncomplete = resolve;
    });
    db.close();
    const warn = jest.spyOn(log, 'warn').mockImplementation(() => {});
    try {
        await backups.loadRestorePoint(vm, id);
        expect(warn).toHaveBeenCalledTimes(1);
        const [input, options] = vm.loadProject.mock.calls[0];
        expect(input[0]).toBe(2);
        const {assetData} = resourcesOf(options);
        expect(Object.keys(assetData)).toEqual(['kept.png']);
        expect(Array.from(assetData['kept.png'])).toEqual([42]);
    } finally {
        warn.mockRestore();
    }
});
