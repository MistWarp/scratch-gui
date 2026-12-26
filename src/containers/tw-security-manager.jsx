import React from 'react';
import PropTypes from 'prop-types';
import {connect} from 'react-redux';
import bindAll from 'lodash.bindall';
import log from '../lib/utils/log.js';
import SecurityManagerModal from '../components/tw-security-manager-modal/security-manager-modal.jsx';
import SecurityModals from '../lib/constants/security-manager.js';
import isTrustedExtensionUrl, {isGalleryExtensionUrl} from '../lib/trusted-extension.js';
import {canOfferFullAccessFor} from '../lib/extension-link.js';
import {getRememberedPlatformProjectState} from '../lib/community/publish.js';
import {extensionSourceUrl, hashExtensionUrl} from '../lib/community/api.js';
import {blockProjectPrompts, isProjectPromptBlocked} from '../lib/project-prompt-blocking.js';
import {isStudentSession} from '../lib/rotur/student-flag.js';
import {ACCOUNT_ORIGIN, isPlayerOrigin} from '../lib/account/origins.js';
import {
    NEEDS_ISOLATION, extensionFreeGate, isRefusedOutsideRequest, loadsAssetsByAddress
} from '../modules/player-frame';
import {projectSession} from '../modules/project-session';
import {codeRunningExtension, isLockedPage} from '../modules/extension-trust';
import {isRelayed, whenRelayReady} from '../modules/player-relay';

/* eslint-disable require-atomic-updates */

/**
 * Set of extension URLs that the user has manually trusted to load unsandboxed.
 */
const extensionsTrustedByUser = new Set();

/**
 * Extension URLs from the whole-project install of the current platform project.
 * Only these URLs may be rewritten to the server's saved-source endpoint. Sprite
 * imports and library-added extensions do not exist in the saved project index
 * yet and must load from their original URL.
 */
const platformProjectExtensionUrls = new Set();

const manuallyTrustExtension = url => {
    extensionsTrustedByUser.add(url);
};

let unsandboxedCreationsAllowed = 0;

const allowUnsandboxedExtensionCreation = () => {
    unsandboxedCreationsAllowed++;
};

const isPlatformProjectLoad = () => {
    try {
        const params = new URLSearchParams(location.search);
        return params.has('mw_assets') || params.has('platform_project') || /^#mw-/.test(location.hash);
    } catch (e) {
        return false;
    }
};

const isPlatformTrustedExtension = async url => {
    if (!isPlatformProjectLoad()) return false;
    const project = getRememberedPlatformProjectState();
    if (!project || !Array.isArray(project.trustedExtensions)) return false;
    return project.trustedExtensions.includes(await hashExtensionUrl(url));
};

/**
 * Trusted extensions are loaded automatically and without a sandbox.
 * @param {string} url URL as a string.
 * @returns {boolean} True if the extension can is trusted
 */
const isTrustedExtension = url => {
    const platformProject = isPlatformProjectLoad() && getRememberedPlatformProjectState();
    if (platformProject && Array.isArray(platformProject.trustedExtensions)) {
        return isGalleryExtensionUrl(url) || extensionsTrustedByUser.has(url);
    }
    return isTrustedExtensionUrl(url) || extensionsTrustedByUser.has(url);
};

const isOwnedPlatformProject = () => {
    const project = getRememberedPlatformProjectState();
    return Boolean(isPlatformProjectLoad() && project && project.isOwner === true);
};

const isLocalProjectUrl = url => {
    try {
        const parsed = new URL(url);
        return ['http:', 'https:'].includes(parsed.protocol) &&
            ['127.0.0.1', 'localhost'].includes(parsed.hostname);
    } catch (e) {
        return false;
    }
};

const canTrustLoadedProject = vm => {
    const projectUrl = typeof location === 'undefined' ?
        null :
        new URLSearchParams(location.search).get('project_url');
    return isOwnedPlatformProject() || projectSession(vm).canTrustProject || isLocalProjectUrl(projectUrl);
};

const fetchHostsTrustedByUser = new Set();
const embedHostsTrustedByUser = new Set();

const decodeAsciiEscapes = pathname => pathname.replace(
    /%([0-7][0-9a-f])/gi,
    (match, hex) => String.fromCharCode(parseInt(hex, 16))
);

const isUntrustedPath = parsed => /^[\\/]+cdn-cgi(?:[\\/]|$)/i.test(decodeAsciiEscapes(parsed.pathname));

const isAlwaysTrustedForFetching = parsed => (
    isTrustedExtension(parsed.href) ||
    parsed.origin === 'https://turbowarp.org' ||
    parsed.origin.endsWith('.turbowarp.org') ||
    parsed.origin.endsWith('.turbowarp.xyz') ||
    parsed.origin === 'https://raw.githubusercontent.com' ||
    parsed.origin === 'https://gist.githubusercontent.com' ||
    parsed.origin === 'https://gitlab.com' ||
    parsed.origin.endsWith('.srht.site') ||
    parsed.origin.endsWith('.itch.io') ||
    parsed.origin === 'https://api.gamejolt.com'
);

const FETCHABLE_PROTOCOLS = ['http:', 'https:', 'data:', 'blob:', 'ws:', 'wss:'];
const VISITABLE_PROTOCOLS = ['http:', 'https:', 'data:', 'blob:', 'mailto:', 'steam:', 'calculator:'];

/**
 * @param {string} url Original URL string
 * @param {string[]} protocols Allowed protocols
 * @returns {URL|null} A URL object if it is valid and uses an allowed protocol, otherwise null.
 */
const parseURL = (url, protocols) => {
    let parsed;
    try {
        parsed = new URL(url);
    } catch (e) {
        return null;
    }
    if (!protocols.includes(parsed.protocol)) {
        return null;
    }
    return parsed;
};

let allowedAudio = false;
let allowedVideo = false;
let allowedReadClipboard = false;
let allowedNotify = false;
let allowedGeolocation = false;

const SECURITY_MANAGER_METHODS = [
    'getSandboxMode',
    'canLoadExtensionFromProject',
    'rewriteExtensionURL',
    'canFetch',
    'canOpenWindow',
    'canRedirect',
    'canRecordAudio',
    'canRecordVideo',
    'canReadClipboard',
    'canNotify',
    'canGeolocate',
    'canEmbed',
    'canDownload',
    'canCreateUnsandboxedExtension',
    'canRunUnsandboxedFromFile',
    'canRetryUnsandboxed'
];

const projectTrustedExtensionUrls = new Set();
// Extensions a link loaded with full access after asking; they always run from that URL.
const linkTrustedExtensionUrls = new Set();

const withSecurityBypass = (method, implementation, allowAll) => (...args) => {
    if (method === 'rewriteExtensionURL') return implementation(...args);
    return allowAll(args) ? (method === 'getSandboxMode' ? 'unsandboxed' : true) : implementation(...args);
};

const isStudentGalleryExtension = url => typeof url === 'string' &&
    isGalleryExtensionUrl(url) && !codeRunningExtension(url);

const denyForStudents = () => Promise.resolve(false);

const STUDENT_SECURITY_POLICY = {
    getSandboxMode: url => {
        if (isStudentGalleryExtension(url)) return Promise.resolve('unsandboxed');
        return Promise.reject(new Error(`Custom extensions are not available for class accounts: ${url}`));
    },
    canLoadExtensionFromProject: url => Promise.resolve(isStudentGalleryExtension(url)),
    canFetch: denyForStudents,
    canOpenWindow: denyForStudents,
    canRedirect: denyForStudents,
    canEmbed: denyForStudents,
    canGeolocate: denyForStudents,
    canNotify: denyForStudents,
    canRetryUnsandboxed: denyForStudents
};

const withStudentPolicy = (method, implementation) => (...args) => (
    isStudentSession() && STUDENT_SECURITY_POLICY[method] ?
        STUDENT_SECURITY_POLICY[method](...args) :
        implementation(...args)
);

class TWSecurityManagerComponent extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleAllowed',
            'handleBlocked',
            'handleDenied',
            'handleLoadAll',
            'handleProjectLoading'
        ]);
        bindAll(this, SECURITY_MANAGER_METHODS);
        this.nextModalCallbacks = [];
        this.modalLocked = false;
        this.state = {
            type: null,
            data: null,
            callback: null,
            modalCount: 0
        };
    }

    componentDidMount () {
        const vmSecurityManager = this.props.vm.extensionManager.securityManager;
        const propsSecurityManager = this.props.securityManager;
        for (const method of SECURITY_MANAGER_METHODS) {
            vmSecurityManager[method] = withStudentPolicy(method, withSecurityBypass(
                method,
                propsSecurityManager[method] || this[method],
                args => !isStudentSession() && this.isSecurityBypassed(method, args)
            ));
        }
        if (isPlayerOrigin()) {
            const requestIsolation = () => window.parent.postMessage({type: NEEDS_ISOLATION}, ACCOUNT_ORIGIN);
            Object.assign(vmSecurityManager, extensionFreeGate(requestIsolation));
            const stopWatchingLoads = this.props.vm.addLoadProjectInterceptor((input, options, next) => {
                if (loadsAssetsByAddress(input)) requestIsolation();
                return next();
            });
            const handleRefused = event => {
                if (isRefusedOutsideRequest(event, location.origin)) requestIsolation();
            };
            document.addEventListener('securitypolicyviolation', handleRefused);
            this.stopWatchingRequests = () => {
                stopWatchingLoads();
                document.removeEventListener('securitypolicyviolation', handleRefused);
            };
        }
        this.props.vm.on('LOAD_PROGRESS', this.handleProjectLoading);
    }

    componentWillUnmount () {
        if (this.stopWatchingRequests) this.stopWatchingRequests();
        this.props.vm.off('LOAD_PROGRESS', this.handleProjectLoading);
    }

    // eslint-disable-next-line valid-jsdoc
    /**
     * @returns {Promise<() => Promise<boolean>>} Resolves with a function that you can call to show the modal.
     * The resolved function returns a promise that resolves with true if the request was approved.
     */
    async acquireModalLock (skipPrompt = () => false) {
        // We need a two-step process for showing a modal so that we don't overwrite or overlap modals,
        // and so that multiple attempts to fetch resources from the same origin will all be allowed
        // with just one click. This means that some places have to wait until previous modals are
        // closed before it knows if it needs to display another modal.

        if (this.projectPromptsBlocked()) {
            return {
                showModal: () => Promise.resolve(false),
                releaseLock: () => {}
            };
        }

        if (this.modalLocked) {
            await new Promise(resolve => {
                this.nextModalCallbacks.push(resolve);
            });
        } else {
            this.modalLocked = true;
        }

        const releaseLock = () => {
            if (this.nextModalCallbacks.length) {
                const nextModalCallback = this.nextModalCallbacks.shift();
                nextModalCallback();
            } else {
                this.modalLocked = false;
                this.setState({
                    // only clear type in case other data needs to be accessed
                    type: null
                });
            }
        };

        const showModal = async (type, data) => {
            if (this.projectPromptsBlocked()) {
                releaseLock();
                return false;
            }
            if (skipPrompt()) {
                releaseLock();
                return true;
            }
            const result = await new Promise(resolve => {
                this.setState(oldState => ({
                    type,
                    data: data || {},
                    callback: resolve,
                    modalCount: oldState.modalCount + 1
                }));
            });
            releaseLock();
            return result;
        };

        return {
            showModal,
            releaseLock
        };
    }

    skipsPromptOnceTrusted (method, ...args) {
        return () => !isStudentSession() && this.isSecurityBypassed(method, args);
    }

    isSecurityBypassed (method, args) {
        if (
            method === 'canCreateUnsandboxedExtension' ||
            method === 'canRunUnsandboxedFromFile' ||
            method === 'canRetryUnsandboxed'
        ) return false;
        if (!projectSession(this.props.vm).projectTrusted) return false;
        if (method === 'canLoadExtensionFromProject') return false;
        if (method === 'getSandboxMode') return projectTrustedExtensionUrls.has(args[0]);
        return true;
    }

    canCreateUnsandboxedExtension () {
        if (unsandboxedCreationsAllowed <= 0) return Promise.resolve(false);
        unsandboxedCreationsAllowed--;
        return Promise.resolve(true);
    }

    /**
     * @param {string} fileName Name of the dropped extension file
     * @param {string} source The file's source
     * @returns {Promise<boolean>} Whether the user allowed it to run without the sandbox
     */
    async canRunUnsandboxedFromFile (fileName, source) {
        if (typeof source !== 'string') return false;
        const {showModal} = await this.acquireModalLock();
        const allowed = await showModal(SecurityModals.UnsandboxedFromFile, {
            fileName: String(fileName || 'extension.js'),
            source
        });
        return allowed === true;
    }

    isLoadAllActive (wholeProject) {
        return wholeProject === true && projectSession(this.props.vm).projectTrusted;
    }

    handleAllowed () {
        this.state.callback(true);
    }

    handleBlocked () {
        blockProjectPrompts({name: this.props.vm.runtime.projectName || ''});
        this.state.callback(false);
    }

    handleDenied () {
        this.state.callback(false);
    }

    handleLoadAll () {
        projectSession(this.props.vm).projectTrusted = true;
        this.state.callback(true);
    }

    handleProjectLoading ({stage}) {
        if (stage !== 'building') return;
        projectSession(this.props.vm).projectTrusted = false;
        extensionsTrustedByUser.clear();
        projectTrustedExtensionUrls.clear();
        platformProjectExtensionUrls.clear();
        fetchHostsTrustedByUser.clear();
        embedHostsTrustedByUser.clear();
        allowedAudio = false;
        allowedVideo = false;
        allowedReadClipboard = false;
        allowedNotify = false;
        allowedGeolocation = false;
    }

    projectPromptsBlocked () {
        return isProjectPromptBlocked({name: this.props.vm.runtime.projectName || ''});
    }

    /**
     * @param {string} url The extension's URL
     * @returns {string} The VM worker mode to use
     */
    async getSandboxMode (url) {
        await whenRelayReady();
        if (isLockedPage() || await isPlatformTrustedExtension(url) || isTrustedExtension(url)) {
            log.info(`Loading extension ${url} unsandboxed`);
            return 'unsandboxed';
        }
        return 'iframe';
    }

    async rewriteExtensionURL (url) {
        const project = isPlatformProjectLoad() && getRememberedPlatformProjectState();
        if (
            project &&
            project.id &&
            project.projectJsonUrl &&
            platformProjectExtensionUrls.has(url) &&
            !linkTrustedExtensionUrls.has(url) &&
            !isGalleryExtensionUrl(url)
        ) {
            const rewritten = await extensionSourceUrl(project, url);
            return rewritten;
        }
        return url;
    }

    handleChangeUnsandboxed (e) {
        const checked = e.target.checked;
        this.setState(oldState => ({
            data: {
                ...oldState.data,
                unsandboxed: checked
            }
        }));
    }

    /**
     * @param {string} url The extension's URL
     * @param {{wholeProject: boolean}} [options] Whether the URL is listed by a project being opened
     * @returns {Promise<boolean>} Whether the extension can be loaded
     */
    async canLoadExtensionFromProject (url, options) {
        const wholeProject = Boolean(options && options.wholeProject === true);
        const allowProjectExtension = () => {
            // Only extensions from a whole-project install were saved with the platform
            // project and have a pinned server copy. Sprites imported afterwards
            // (installTargets with wholeProject=false) must load from their original URL.
            if (isPlatformProjectLoad() && wholeProject) {
                platformProjectExtensionUrls.add(url);
            }
            if (this.isLoadAllActive(wholeProject)) {
                projectTrustedExtensionUrls.add(url);
            }
            return true;
        };
        if (isLockedPage()) return allowProjectExtension();
        const dangerousJs = codeRunningExtension(url);
        if (await isPlatformTrustedExtension(url)) {
            log.info(`Loading extension ${url} automatically`);
            return allowProjectExtension();
        }
        if (!dangerousJs && isTrustedExtension(url)) {
            log.info(`Loading extension ${url} automatically`);
            return allowProjectExtension();
        }
        if (url === 'builtin:patching' || dangerousJs) {
            const {showModal} = await this.acquireModalLock();
            const allowed = await showModal(SecurityModals.LoadExtension, {
                wholeProject,
                url,
                dangerousBuiltin: !dangerousJs,
                dangerousJs,
                unsandboxed: true
            });
            return allowed ? allowProjectExtension() : false;
        }
        if (this.isLoadAllActive(wholeProject)) return allowProjectExtension();
        const {showModal} = await this.acquireModalLock(() => this.isLoadAllActive(wholeProject));
        let unsandboxed = false;
        const allowed = await showModal(SecurityModals.LoadExtension, {
            wholeProject,
            url,
            unsandboxed,
            onChangeUnsandboxed: e => {
                unsandboxed = e.target.checked;
                this.handleChangeUnsandboxed(e);
            }
        });
        if (!allowed) return false;

        if (this.isLoadAllActive(wholeProject)) {
            return allowProjectExtension();
        }

        if (unsandboxed) {
            manuallyTrustExtension(url);
        }
        return allowProjectExtension();
    }

    /**
     * An extension from a link failed to load in the sandbox, as extensions that need the page
     * itself do. Asks whether to load it again with full access.
     * @param {string} url The extension's URL
     * @returns {Promise<boolean>} True to load it again unsandboxed
     */
    async canRetryUnsandboxed (url) {
        if (!canOfferFullAccessFor(url)) return false;
        const {showModal} = await this.acquireModalLock();
        const allowed = await showModal(SecurityModals.LoadExtension, {
            url,
            host: new URL(url).host,
            sandboxFailed: true,
            unsandboxed: true
        });
        if (allowed) {
            linkTrustedExtensionUrls.add(url);
            manuallyTrustExtension(url);
        }
        return Boolean(allowed);
    }

    /**
     * @param {string} url The resource to fetch
     * @returns {Promise<boolean>} True if the resource is allowed to be fetched
     */
    async canFetch (url) {
        const parsed = parseURL(url, FETCHABLE_PROTOCOLS);
        if (!parsed) return false;
        if (isAlwaysTrustedForFetching(parsed)) return !isUntrustedPath(parsed);
        if (isLockedPage()) return true;
        const {showModal, releaseLock} = await this.acquireModalLock(this.skipsPromptOnceTrusted('canFetch', url));
        const host = ['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol) ? parsed.host : null;
        if (host && fetchHostsTrustedByUser.has(host)) {
            releaseLock();
            return true;
        }
        const allowed = await showModal(SecurityModals.Fetch, {url});
        if (host && allowed) fetchHostsTrustedByUser.add(host);
        return allowed;
    }

    /**
     * @param {string} url The website to open
     * @returns {Promise<boolean>} True if the website can be opened
     */
    async canOpenWindow (url) {
        if (!parseURL(url, VISITABLE_PROTOCOLS)) return false;
        const {showModal} = await this.acquireModalLock(this.skipsPromptOnceTrusted('canOpenWindow', url));
        return showModal(SecurityModals.OpenWindow, {url});
    }

    /**
     * @param {string} url The website to redirect to
     * @returns {Promise<boolean>} True if the website can be redirected to
     */
    async canRedirect (url) {
        if (!parseURL(url, VISITABLE_PROTOCOLS)) return false;
        const {showModal} = await this.acquireModalLock(this.skipsPromptOnceTrusted('canRedirect', url));
        const allowed = await showModal(SecurityModals.Redirect, {url});
        if (!allowed || !isRelayed() || window.parent === window) return allowed;
        window.open(url, '_blank', 'noreferrer');
        return false;
    }

    /**
     * @returns {Promise<boolean>} True if audio can be recorded
     */
    async canRecordAudio () {
        if (!allowedAudio) {
            const {showModal} = await this.acquireModalLock(this.skipsPromptOnceTrusted('canRecordAudio'));
            allowedAudio = await showModal(SecurityModals.RecordAudio);
        }
        return allowedAudio;
    }

    /**
     * @returns {Promise<boolean>} True if video can be recorded
     */
    async canRecordVideo () {
        if (!allowedVideo) {
            const {showModal} = await this.acquireModalLock(this.skipsPromptOnceTrusted('canRecordVideo'));
            allowedVideo = await showModal(SecurityModals.RecordVideo);
        }
        return allowedVideo;
    }

    /**
     * @returns {Promise<boolean>} True if the clipboard can be read
     */
    async canReadClipboard () {
        if (!allowedReadClipboard) {
            const {showModal} = await this.acquireModalLock(this.skipsPromptOnceTrusted('canReadClipboard'));
            allowedReadClipboard = await showModal(SecurityModals.ReadClipboard);
        }
        return allowedReadClipboard;
    }

    /**
     * @returns {Promise<boolean>} True if the notifications are allowed
     */
    async canNotify () {
        if (!allowedNotify) {
            const {showModal} = await this.acquireModalLock(this.skipsPromptOnceTrusted('canNotify'));
            allowedNotify = await showModal(SecurityModals.Notify);
        }
        return allowedNotify;
    }

    /**
     * @returns {Promise<boolean>} True if geolocation is allowed.
     */
    async canGeolocate () {
        if (!allowedGeolocation) {
            const {showModal} = await this.acquireModalLock(this.skipsPromptOnceTrusted('canGeolocate'));
            allowedGeolocation = await showModal(SecurityModals.Geolocate);
        }
        return allowedGeolocation;
    }

    /**
     * @param {string} url Frame URL
     * @returns {Promise<boolean>} True if embed is allowed.
     */
    async canEmbed (url) {
        const parsed = parseURL(url, FETCHABLE_PROTOCOLS);
        if (!parsed) return false;
        if (isLockedPage()) return true;
        const host = ['http:', 'https:'].includes(parsed.protocol) ? parsed.host : null;
        const {showModal, releaseLock} = await this.acquireModalLock(this.skipsPromptOnceTrusted('canEmbed', url));
        if (host && embedHostsTrustedByUser.has(host)) {
            releaseLock();
            return true;
        }
        const allowed = await showModal(SecurityModals.Embed, {url});
        if (host && allowed) embedHostsTrustedByUser.add(host);
        return allowed;
    }

    /**
     * @param {string} url URL to download
     * @param {string} name Download filename
     * @returns {Promise<boolean>} Whether the download is allowed
     */
    async canDownload (url, name) {
        if (!parseURL(url, FETCHABLE_PROTOCOLS)) return false;
        const {showModal} = await this.acquireModalLock(this.skipsPromptOnceTrusted('canDownload', url, name));
        return showModal(SecurityModals.Download, {url, name});
    }

    render () {
        if (this.state.type) {
            return (
                <SecurityManagerModal
                    type={this.state.type}
                    data={this.state.data}
                    showLoadAll={!isStudentSession() && Boolean(this.state.data && this.state.data.wholeProject) &&
                        canTrustLoadedProject(this.props.vm)}
                    onAllowed={this.handleAllowed}
                    onBlocked={this.handleBlocked}
                    onDenied={this.handleDenied}
                    onLoadAll={this.handleLoadAll}
                    key={this.state.modalCount}
                />
            );
        }
        return null;
    }
}

TWSecurityManagerComponent.propTypes = {
    vm: PropTypes.shape({
        addLoadProjectInterceptor: PropTypes.func,
        on: PropTypes.func.isRequired,
        off: PropTypes.func.isRequired,
        runtime: PropTypes.shape({
            on: PropTypes.func.isRequired,
            off: PropTypes.func.isRequired,
            projectName: PropTypes.string
        }).isRequired,
        extensionManager: PropTypes.shape({
            securityManager: PropTypes.shape(
                SECURITY_MANAGER_METHODS.reduce((obj, method) => {
                    obj[method] = PropTypes.func.isRequired;
                    return obj;
                }, {})
            ).isRequired
        }).isRequired
    }).isRequired,
    securityManager: PropTypes.shape(Object.fromEntries(SECURITY_MANAGER_METHODS.map(i => [i, PropTypes.func])))
};

TWSecurityManagerComponent.defaultProps = {
    securityManager: {}
};

const mapStateToProps = state => ({
    vm: state.scratchGui.vm
});

const mapDispatchToProps = () => ({});

const ConnectedSecurityManagerComponent = connect(
    mapStateToProps,
    mapDispatchToProps
)(TWSecurityManagerComponent);

export {
    ConnectedSecurityManagerComponent as default,
    TWSecurityManagerComponent,
    manuallyTrustExtension,
    allowUnsandboxedExtensionCreation,
    isTrustedExtension,
    isPlatformTrustedExtension,
    isOwnedPlatformProject,
    isLocalProjectUrl,
    canTrustLoadedProject,
    STUDENT_SECURITY_POLICY
};
