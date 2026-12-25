import {useEffect, useState} from 'react';

import SettingsStore from '../../addons/settings-store-singleton';

const useAddonEnabled = addonId => {
    const [enabled, setEnabled] = useState(() => SettingsStore.getAddonEnabled(addonId));
    useEffect(() => {
        const update = () => setEnabled(SettingsStore.getAddonEnabled(addonId));
        update();
        SettingsStore.addEventListener('setting-changed', update);
        return () => SettingsStore.removeEventListener('setting-changed', update);
    }, [addonId]);
    return enabled;
};

export default useAddonEnabled;
