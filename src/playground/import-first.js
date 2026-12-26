import '../lib/utils/tw-polyfill';
import normalizeStyles from '../lib/normalize.module.css';
import {guestSettings} from '../modules/locked-editor';
import {initSiteErrorReporting} from '../lib/error-reporter.js';

document.documentElement.classList.add(normalizeStyles.root);
if (!guestSettings()) initSiteErrorReporting();
