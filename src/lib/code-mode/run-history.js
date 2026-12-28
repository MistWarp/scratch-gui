import {laterImport} from '../lazy-with-retry.js';

const loadDialogs = laterImport(() => import('./code-dialogs.js'));

export const runCodeHistory = async options => (await loadDialogs()).runCodeHistory(options);
