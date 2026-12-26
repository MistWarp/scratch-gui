import {useEffect, useState} from 'react';
import {lockedEditor} from './locked-editor.js';

const useLockedEditor = vm => {
    const editor = lockedEditor(vm);
    const [state, setState] = useState(editor.getState());
    useEffect(() => {
        const update = () => setState(editor.getState());
        update();
        return editor.subscribe(update);
    }, [editor]);
    return state;
};

export default useLockedEditor;
