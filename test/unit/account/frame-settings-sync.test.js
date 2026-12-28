import {syncChangedSettings} from '../../../src/lib/account/frame-settings-sync.js';
import {loadSession} from '../../../src/lib/community/api.js';
import {onRoturLogout, readDirty} from '../../../src/lib/rotur/cloud-sync-pending.js';
import {setRoturSetting} from '../../../src/lib/rotur/settings.js';

jest.mock('../../../src/lib/community/api.js', () => ({loadSession: jest.fn()}));

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('settings changed on the account page', () => {
    let loads;
    let cloudSync;

    beforeEach(() => {
        localStorage.clear();
        loads = [];
        cloudSync = {notifyLocalChange: jest.fn()};
        loadSession.mockReturnValue('first');
        syncChangedSettings(() => new Promise((resolve, reject) => {
            loads.push({resolve: () => resolve(cloudSync), reject});
        }));
    });

    afterEach(async () => {
        loadSession.mockReturnValue('first');
        setRoturSetting('activitySharing', 'ask');
        loads.forEach(load => load.resolve());
        await flush();
    });

    test('are marked as unsent before the sync code loads, then sent', async () => {
        setRoturSetting('activitySharing', 'all');
        expect(Object.keys(readDirty())).toEqual(['rotur']);
        expect(cloudSync.notifyLocalChange).not.toHaveBeenCalled();
        loads[0].resolve();
        await flush();
        expect(cloudSync.notifyLocalChange).toHaveBeenCalledWith('rotur');
    });

    test('never reach the next account when someone signs out while the sync code loads', async () => {
        setRoturSetting('activitySharing', 'all');
        onRoturLogout();
        loadSession.mockReturnValue('second');
        loads[0].resolve();
        await flush();
        expect(cloudSync.notifyLocalChange).not.toHaveBeenCalled();
        expect(readDirty()).toEqual({});
    });

    test('are not sent when the same account signed out and in again', async () => {
        setRoturSetting('activitySharing', 'all');
        onRoturLogout();
        loads[0].resolve();
        await flush();
        expect(cloudSync.notifyLocalChange).not.toHaveBeenCalled();
    });

    test('are tried again after the sync code failed to load', async () => {
        setRoturSetting('activitySharing', 'all');
        loads[0].reject(new Error('offline'));
        await flush();
        setRoturSetting('activitySharing', 'ask');
        expect(loads).toHaveLength(2);
    });

    test('load nothing for someone who is signed out', () => {
        loadSession.mockReturnValue(null);
        setRoturSetting('activitySharing', 'all');
        expect(loads).toHaveLength(0);
        expect(readDirty()).toEqual({});
    });
});
