import {useEffect} from 'react';

import {getActiveWorkspace, onActiveWorkspace} from '../../modules/blocks-registry';
import {attachWorkspacePinch} from '../../modules/workspace-pinch';

const useWorkspacePinch = isPlayerOnly => {
    useEffect(() => {
        if (isPlayerOnly) return;
        let detach = null;
        const follow = workspace => {
            if (detach) detach();
            detach = workspace ? attachWorkspacePinch(workspace) : null;
        };
        const unsubscribe = onActiveWorkspace(follow);
        follow(getActiveWorkspace());
        return () => {
            unsubscribe();
            follow(null);
        };
    }, [isPlayerOnly]);
};

export default useWorkspacePinch;
