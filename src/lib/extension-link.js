import log from './utils/log';
import isTrustedExtensionUrl from './trusted-extension';
import {isStudentSession} from './rotur/student-flag';
import {request} from './community/api.js';
import {checkStoreExtension, codeRunningExtension, isLockedPage} from '../modules/extension-trust';
import {PROJECT_CODE} from '../modules/extension-access';

// The sandbox's own errors for a script it couldn't fetch or that never registered.
const UNHELPED_BY_FULL_ACCESS =
    /Error in sandboxed script|did not finish (registering|loading)|Failed to load extension script/;

/**
 * Whether a link's extension URL may be offered full access after it fails in the sandbox:
 * https (or this machine), no credentials, and written the way the browser would load it,
 * so the host the prompt shows is the host the code comes from.
 * @param {string} url The extension's URL
 * @returns {boolean} True if it may be offered
 */
const canOfferFullAccessFor = url => {
    let parsed;
    try {
        parsed = new URL(url);
    } catch (e) {
        return false;
    }
    const local = parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname);
    return parsed.href === url &&
        (parsed.protocol === 'https:' || local) &&
        !parsed.username &&
        !parsed.password;
};

const failedForLackOfAccess = error => !UNHELPED_BY_FULL_ACCESS.test(String((error && error.message) || error));

const offersFullAccess = (url, error) => typeof url === 'string' &&
    !isLockedPage() &&
    !isStudentSession() &&
    !isTrustedExtensionUrl(url) &&
    (url.startsWith('data:') || canOfferFullAccessFor(url)) &&
    failedForLackOfAccess(error);

const loadLinkedExtensions = (urls, {manager, onNeedsFullAccess, onError}) => {
    const security = manager.securityManager;

    const lacksAccess = async (url, error) => {
        if (!canOfferFullAccessFor(url) || !failedForLackOfAccess(error)) return false;
        const mode = await Promise.resolve(security.getSandboxMode(url)).catch(() => null);
        if (mode === 'unsandboxed') return false;
        return !(manager.isExtensionURLLoaded && manager.isExtensionURLLoaded(url));
    };

    return Promise.all([...new Set(urls)].map(async url => {
        await checkStoreExtension(url, request);
        const checked = url === 'patching' ? PROJECT_CODE : url;
        try {
            if (!await security.canLoadExtensionFromProject(checked, {fromLink: true})) {
                if (checked === PROJECT_CODE || codeRunningExtension(url)) onNeedsFullAccess(checked);
                return;
            }
            await manager.loadExtensionURL(url);
        } catch (error) {
            if (await lacksAccess(url, error)) {
                onNeedsFullAccess(url);
                return;
            }
            log.error(`Could not load extension from URL parameter: ${url}`, error);
            onError(error);
        }
    })).then(() => {});
};

export {canOfferFullAccessFor, loadLinkedExtensions, offersFullAccess};
