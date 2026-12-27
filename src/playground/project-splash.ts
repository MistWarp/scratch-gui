import {getLoaderSettings} from '../lib/mw/loader-settings.js';
import {local} from '../modules/storage';

const root = document.documentElement;
const settings = getLoaderSettings() as {showAnimation: boolean};
if (!settings.showAnimation) root.style.setProperty('--splash-blocks', 'none');
const theme = local.readJSON('tw:theme') as {gui?: string; accent?: string} | null;
if (local.readString('mw:accent-menu-bar') === 'false') {
    const dark = theme?.gui ? theme.gui === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    if (dark) root.style.setProperty('--splash-color', '#333');
    if (theme?.gui === 'midnight') root.style.setProperty('--splash-color', '#222');
} else if (typeof theme?.accent === 'string') {
    root.dataset.splashAccent = theme.accent;
}
