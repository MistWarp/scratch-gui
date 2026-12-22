import {useEffect, useMemo, useState} from 'react';

import {useCommunityIntl} from './i18n.jsx';
import rotur from './rotur.js';

const useShopViewer = username => {
    const {text} = useCommunityIntl();
    const [loaded, setLoaded] = useState(null);

    useEffect(() => {
        if (!username) return () => {};
        let stale = false;
        rotur.profile(username)
            .then(profile => !stale && setLoaded({username, profile}))
            .catch(() => null);
        return () => {
            stale = true;
        };
    }, [username]);

    const profile = loaded && loaded.username === username ? loaded.profile : null;
    const displayName = username ? (profile && profile.display_name) || username : text('Your name');
    return useMemo(() => ({username, displayName, profile}), [username, displayName, profile]);
};

export default useShopViewer;
