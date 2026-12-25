import {ACCOUNT_ORIGIN, EDITOR_ORIGIN} from '../lib/account/origins.js';
import {isLockedPage, playerEntry} from '../modules/extension-trust';

const requestedProject = () => {
    const params = new URLSearchParams(location.search);
    const hash = location.hash.match(/^#mw-([A-Za-z0-9]+)$/);
    return params.get('mw') || params.get('platform_project') || (hash && hash[1]) || '';
};

const showRefusal = () => {
    const splash = document.getElementById('splash-need-js');
    if (!splash) return;
    const message = document.createElement('div');
    message.textContent = 'This browser cannot play embedded projects.';
    splash.replaceChildren(message);
    const project = requestedProject();
    if (!project) return;
    const link = document.createElement('a');
    link.href = `${ACCOUNT_ORIGIN}/project/${encodeURIComponent(project)}`;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'Play on MistWarp';
    link.style.color = 'inherit';
    link.style.marginTop = '8px';
    splash.append(link);
};

const entry = playerEntry(
    {origin: location.origin, pathname: location.pathname, locked: isLockedPage()},
    ACCOUNT_ORIGIN === EDITOR_ORIGIN ? [] : [ACCOUNT_ORIGIN, EDITOR_ORIGIN]
);
if (entry === 'move') location.replace(`${ACCOUNT_ORIGIN}/embed${location.search}${location.hash}`);
if (entry === 'stop') showRefusal();
if (entry !== 'run') throw new Error('Projects only play on a page that is kept apart from the account.');
