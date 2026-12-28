import {loadSession} from '../community/api.js';
import {markDirty, syncGeneration} from '../rotur/cloud-sync-pending.js';
import {subscribeRoturSettings} from '../rotur/settings.js';

const syncChangedSettings = loadCloudSync => {
    const stop = subscribeRoturSettings(() => {
        const session = loadSession();
        if (!session) return;
        const generation = syncGeneration();
        markDirty('rotur');
        stop();
        loadCloudSync()
            .then(({notifyLocalChange}) => {
                if (loadSession() === session && syncGeneration() === generation) notifyLocalChange('rotur');
            })
            .catch(() => syncChangedSettings(loadCloudSync));
    });
};

export {syncChangedSettings};
