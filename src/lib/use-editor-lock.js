import {useEffect, useState} from 'react';

import {extensionAccess} from '../modules/extension-access';
import {subscribeTexts, unappliedFileCount} from './code-mode/text-store.js';
import {subscribe as subscribeExtensions} from './extension-dev/session.js';
import {canLockEditor} from './locked-editor.js';
import useLockedEditor from './use-locked-editor.js';

const useWithheld = vm => {
    const access = extensionAccess(vm);
    const [withheld, setWithheld] = useState(access.withheld());
    useEffect(() => {
        const update = () => setWithheld(access.withheld());
        update();
        return access.subscribe(update);
    }, [access]);
    return withheld;
};

const useDrafts = () => {
    const [count, setCount] = useState(unappliedFileCount());
    useEffect(() => {
        const update = () => setCount(unappliedFileCount());
        update();
        const stops = [subscribeTexts(update), subscribeExtensions(update)];
        return () => {
            for (const stop of stops) stop();
        };
    }, []);
    return count;
};

const useEditorLock = (vm, isEditing) => {
    const {busy, direct, held, phase} = useLockedEditor(vm);
    const withheld = useWithheld(vm);
    const drafts = useDrafts();
    const canLock = canLockEditor() && withheld.length > 0 && isEditing && !busy && !held;
    const isWaitingForDrafts = canLock && !direct && phase === 'off' && drafts > 0;
    return {isWaitingForDrafts, wantsLock: canLock && !isWaitingForDrafts, withheld};
};

export default useEditorLock;
