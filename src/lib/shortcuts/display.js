import {isMac} from '../utils/browser';

const formatShortcutDisplay = keyCombo => {
    if (!keyCombo) return '';
    return keyCombo
        .replace(/Ctrl/g, isMac ? 'Command' : 'Ctrl')
        .replace(/Cmd/g, 'Command')
        .replace(/Alt/g, isMac ? 'Option' : 'Alt')
        .replace(/ /g, '');
};

export default formatShortcutDisplay;
