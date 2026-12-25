import {useEffect} from 'react';
import Utils from '../../lib/find-bar/Utils';
import {getScratchBlocks} from '../../modules/blocks-registry';

const isEditingText = element => Boolean(element) && (
    element.tagName === 'INPUT' ||
    element.tagName === 'TEXTAREA' ||
    element.isContentEditable
);

const isInCodeEditor = element => Boolean(
    element && typeof element.closest === 'function' && element.closest('[data-mw-code-editor]')
);

const useFindShortcuts = ({focus, isAvailable, searchesScripts, vm}) => {
    useEffect(() => {
        if (!isAvailable) return;
        const goThroughViews = method => {
            const ScratchBlocks = getScratchBlocks();
            if (ScratchBlocks) new Utils(vm, ScratchBlocks).navigationHistory[method]();
        };
        const handleKeyDown = event => {
            if (!(event.ctrlKey || event.metaKey) || isInCodeEditor(event.target)) return;
            const key = typeof event.key === 'string' ? event.key : '';
            if (key.toLowerCase() === 'f' && !event.shiftKey) {
                focus();
            } else if (searchesScripts && !isEditingText(document.activeElement) &&
                (key === 'ArrowLeft' || key === 'ArrowRight')) {
                goThroughViews(key === 'ArrowLeft' ? 'goBack' : 'goForward');
            } else {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
        };
        document.addEventListener('keydown', handleKeyDown, true);
        return () => document.removeEventListener('keydown', handleKeyDown, true);
    }, [focus, isAvailable, searchesScripts, vm]);
};

export default useFindShortcuts;
