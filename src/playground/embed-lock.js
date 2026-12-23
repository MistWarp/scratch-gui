import {ACCOUNT_ORIGIN, EDITOR_ORIGIN} from '../lib/account/origins.js';
import {isLockedPage, playerEntry} from '../modules/extension-trust';

const entry = playerEntry(
    {origin: location.origin, pathname: location.pathname, locked: isLockedPage()},
    ACCOUNT_ORIGIN === EDITOR_ORIGIN ? [] : [ACCOUNT_ORIGIN, EDITOR_ORIGIN]
);
if (entry === 'move') location.replace(`${ACCOUNT_ORIGIN}/embed${location.search}${location.hash}`);
if (entry !== 'run') throw new Error('Projects only play on a page that is kept apart from the account.');
