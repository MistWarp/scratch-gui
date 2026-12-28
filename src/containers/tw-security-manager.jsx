import React from 'react';
import PropTypes from 'prop-types';
import {connect} from 'react-redux';
import bindAll from 'lodash.bindall';
import SecurityManagerModal from '../components/tw-security-manager-modal/security-manager-modal.jsx';
import FullAccessNotice from '../components/tw-security-manager-modal/full-access-notice.jsx';
import SecurityModals, {ASK_METHODS} from '../lib/constants/security-manager.js';
import isTrustedExtensionUrl, {isGalleryExtensionUrl, isReviewedExtensionUrl} from '../lib/trusted-extension.js';
import log from '../lib/utils/log.js';
import {framedDevices} from '../lib/framed-devices.js';
import {canLockEditor, lockedGuest} from '../lib/locked-editor.js';
import {readDataURL, toDataURL} from '../lib/extension-dev/syntax.js';
import {offersFullAccess} from '../lib/extension-link.js';
import {getRememberedPlatformProjectState} from '../lib/community/publish.js';
import {extensionSourceUrl, hashExtensionUrl, request} from '../lib/community/api.js';
import {bridgeFetch, hasBridge} from '../lib/community/embed-bridge.js';
import {blockProjectPrompts, isProjectPromptBlocked} from '../lib/project-prompt-blocking.js';
import {isStudentSession} from '../lib/rotur/student-flag.js';
import {ACCOUNT_ORIGIN, EDITOR_ORIGIN, PLAYER_ORIGIN, isPlayerOrigin} from '../lib/account/origins.js';
import {
    NEEDS_ISOLATION, extensionFreeGate, isRefusedOutsideRequest, loadsAssetsByAddress
} from '../modules/player-frame';
import {
    PROJECT_CODE, canEmbedPage, canOpenPage, downloadAction, extensionAccess
} from '../modules/extension-access';
import {askBeforeRecording, createAsker, leaveFullScreen} from '../modules/device-access';
import {
    checkStoreExtension, codeRunningExtension, isLockedPage, storeExtensionId
} from '../modules/extension-trust';
import {whenRelayReady} from '../modules/player-relay';
import {prepareExtensionLibraries} from '../lib/api/extension-libraries.js';
import {projectSession} from '../modules/project-session';
import {savedExtensionAddress} from '../modules/saved-extension';
import {showStandardAlert} from '../reducers/alerts';
import {getIsShowingProject} from '../reducers/project-state';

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

const OPEN_TO_LINKS = /^(?:unsaved$|starter:|link:|project:\d+$)/;

const READ_DIFFERENTLY = /#|;\s+base64\s*,/i;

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
        return isReviewedExtensionUrl(url) || extensionsTrustedByUser.has(url);
    }
    return isTrustedExtensionUrl(url) || extensionsTrustedByUser.has(url);
};

const runsProjectCode = url => url === PROJECT_CODE || codeRunningExtension(url) !== null;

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

const TAB_COOLDOWN = 1000;
let lastTab = -Infinity;

const mayOpenTabs = () => {
    if (!navigator.userActivation) return true;
    if (!navigator.userActivation.isActive || performance.now() - lastTab < TAB_COOLDOWN) return false;
    lastTab = performance.now();
    return true;
};

const FETCHABLE_PROTOCOLS = ['http:', 'https:', 'data:', 'blob:', 'ws:', 'wss:'];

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

const DEVICE_MODALS = {
    camera: SecurityModals.RecordVideo,
    location: SecurityModals.Geolocate,
    microphone: SecurityModals.RecordAudio
};

const SECURITY_MANAGER_METHODS = [
    'getSandboxMode',
    'canLoadExtensionFromProject',
    'canKeepExtension',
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
    'canRunUnsandboxedFromFile'
];

const linkTrustedExtensionUrls = new Set();

const isStudentGalleryExtension = url => typeof url === 'string' &&
    isReviewedExtensionUrl(url) && !storeExtensionId(url) && !codeRunningExtension(url);

const denyForStudents = () => Promise.resolve(false);

const STUDENT_SECURITY_POLICY = {
    getSandboxMode: url => {
        if (isStudentGalleryExtension(url)) return prepareExtensionLibraries().then(() => 'unsandboxed');
        return Promise.reject(new Error(`Custom extensions are not available for class accounts: ${url}`));
    },
    canLoadExtensionFromProject: url => Promise.resolve(isStudentGalleryExtension(url)),
    canKeepExtension: url => Promise.resolve(isStudentGalleryExtension(url)),
    canFetch: denyForStudents,
    canOpenWindow: denyForStudents,
    canRedirect: denyForStudents,
    canEmbed: denyForStudents,
    canGeolocate: denyForStudents,
    canNotify: denyForStudents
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
            'handleExtensionAdded',
            'handleExtensionLoadError',
            'handleProjectLoading',
            'handleTurnOn'
        ]);
        bindAll(this, SECURITY_MANAGER_METHODS);
        this.deviceAsker = createAsker(async kind => {
            const {showModal} = await this.acquireModalLock();
            if (!this.projectPromptsBlocked()) await leaveFullScreen();
            return showModal(DEVICE_MODALS[kind]);
        });
        this.nextModalCallbacks = [];
        this.modalLocked = false;
        this.projectLoads = 0;
        this.loadsSavedProject = true;
        this.keepsNewExtensions = false;
        this.leftOutLinks = [];
        this.takesLinks = new Promise(resolve => {
            this.decideLinks = resolve;
        });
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
            vmSecurityManager[method] = withStudentPolicy(method, propsSecurityManager[method] || this[method]);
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
        this.stopWatchingLoads = this.props.vm.addLoadProjectInterceptor?.((input, options, next) => {
            this.keepsNewExtensions = Boolean(options?.mwKeepsNewExtensions);
            if (!options?.mwSameProject) {
                this.loadsSavedProject = !options?.mwPreserveProjectSource ||
                    this.isRememberedProject(options.mwSavedProject);
            }
            return next();
        });
        if (!isLockedPage()) this.props.vm.extensionManager.setProjectCodeAllowed(false);
        if (!framedDevices()) {
            this.stopAsking = askBeforeRecording(kind => vmSecurityManager[ASK_METHODS[kind]]());
        }
        this.props.vm.on('LOAD_PROGRESS', this.handleProjectLoading);
        this.props.vm.on('EXTENSION_LOAD_ERROR', this.handleExtensionLoadError);
        this.props.vm.on('EXTENSION_ADDED', this.handleExtensionAdded);
    }

    componentDidUpdate (prevProps) {
        this.reportLeftOutLinks();
        if (!prevProps.isPlayerOnly || !this.locksHere()) return;
        for (const [id, url] of this.sandboxedExtensions()) this.withhold(url, {name: id});
    }

    componentWillUnmount () {
        if (this.stopWatchingRequests) this.stopWatchingRequests();
        if (this.stopWatchingLoads) this.stopWatchingLoads();
        if (this.stopAsking) this.stopAsking();
        this.props.vm.off('LOAD_PROGRESS', this.handleProjectLoading);
        this.props.vm.off('EXTENSION_LOAD_ERROR', this.handleExtensionLoadError);
        this.props.vm.off('EXTENSION_ADDED', this.handleExtensionAdded);
    }

    // eslint-disable-next-line valid-jsdoc
    /**
     * @returns {Promise<() => Promise<boolean>>} Resolves with a function that you can call to show the modal.
     * The resolved function returns a promise that resolves with true if the request was approved.
     */
    async acquireModalLock () {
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

    async canCreateUnsandboxedExtension () {
        if (!isLockedPage()) {
            if (unsandboxedCreationsAllowed <= 0) return false;
            unsandboxedCreationsAllowed--;
        }
        await prepareExtensionLibraries();
        return true;
    }

    /**
     * @param {string} fileName Name of the dropped extension file
     * @param {string} source The file's source
     * @returns {Promise<boolean>} Whether the user allowed it to run without the sandbox
     */
    async canRunUnsandboxedFromFile (fileName, source) {
        if (typeof source !== 'string') return false;
        if (isLockedPage()) {
            await prepareExtensionLibraries();
            return true;
        }
        if (canLockEditor()) return false;
        const {showModal} = await this.acquireModalLock();
        const allowed = await showModal(SecurityModals.UnsandboxedFromFile, {
            fileName: String(fileName || 'extension.js'),
            source
        });
        if (allowed !== true) return false;
        await prepareExtensionLibraries();
        return true;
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

    handleProjectLoading ({stage}) {
        if (stage !== 'building') return;
        this.projectLoads++;
        this.decideLinks(
            this.loadsSavedProject && !getRememberedPlatformProjectState() &&
            OPEN_TO_LINKS.test(projectSession(this.props.vm).openedFrom || '')
        );
        extensionAccess(this.props.vm).beginProject(({fromLink, isNew}) => (
            (fromLink && this.projectLoads === 1) || (this.keepsNewExtensions && Boolean(fromLink || isNew))
        ));
        if (this.locksHere()) {
            for (const [id] of this.sandboxedExtensions()) this.props.vm.extensionManager.removeExtension(id);
        }
        extensionsTrustedByUser.clear();
        platformProjectExtensionUrls.clear();
        this.deviceAsker.reset();
    }

    projectPromptsBlocked () {
        return isProjectPromptBlocked({name: this.props.vm.runtime.projectName || ''});
    }

    handleExtensionLoadError ({extensionID, url, error}) {
        if (!offersFullAccess(url, error)) return;
        this.withhold(url, {name: extensionID});
    }

    handleExtensionAdded ({id}) {
        queueMicrotask(() => {
            if (!this.locksHere()) return;
            const added = this.sandboxedExtensions().find(([sandboxed]) => sandboxed === id);
            if (added) this.withhold(added[1], {name: id});
        });
        if (id !== 'patching' || this.props.vm.extensionManager.projectCodeAllowed !== false) return;
        extensionAccess(this.props.vm).withhold({url: PROJECT_CODE});
    }

    async handleTurnOn (extension) {
        const {url, fromLink} = extension;
        const {vm} = this.props;
        const manager = vm.extensionManager;
        extensionAccess(vm).release(url);
        const load = async () => {
            if (url !== PROJECT_CODE) {
                await manager.loadExtensionURL(url);
                return;
            }
            manager.setProjectCodeAllowed(true);
            if (!manager.isExtensionLoaded('patching')) await manager.loadExtensionIdSync('patching');
        };
        if (url !== PROJECT_CODE) {
            if (fromLink) linkTrustedExtensionUrls.add(url);
            manuallyTrustExtension(url);
        }
        try {
            await load();
        } catch (error) {
            if (url === PROJECT_CODE) manager.setProjectCodeAllowed(false);
            log.error(error);
            extensionAccess(vm).withhold(extension);
            this.props.onExtensionLoadError();
        }
    }

    usesPinnedCopy (url) {
        const project = this.loadsSavedProject && isPlatformProjectLoad() && getRememberedPlatformProjectState();
        return Boolean(
            project &&
            project.id &&
            project.projectJsonUrl &&
            platformProjectExtensionUrls.has(url) &&
            !linkTrustedExtensionUrls.has(url) &&
            !isGalleryExtensionUrl(url)
        );
    }

    async getSandboxMode (url, options) {
        const mode = await this.chooseSandboxMode(url, options);
        if (mode === 'unsandboxed') await prepareExtensionLibraries();
        return mode;
    }

    async chooseSandboxMode (url, options) {
        await whenRelayReady();
        if (isLockedPage()) return 'unsandboxed';
        if (runsProjectCode(url)) {
            return extensionAccess(this.props.vm).isWithheld(url) ? 'iframe' : 'unsandboxed';
        }
        if (isTrustedExtension(url)) return 'unsandboxed';
        const sameCode = url.startsWith('data:') ||
            (this.usesPinnedCopy(url) && !(options && options.pinned === false));
        return sameCode && await isPlatformTrustedExtension(url) ? 'unsandboxed' : 'iframe';
    }

    isRememberedProject (id) {
        return Boolean(id) && String(getRememberedPlatformProjectState()?.id) === id;
    }

    locksHere () {
        return canLockEditor() && !this.props.isPlayerOnly;
    }

    sandboxedExtensions () {
        const manager = this.props.vm.extensionManager;
        return Object.entries(manager.getExtensionURLs()).filter(([id]) => {
            const mode = manager.getExtensionMode(id);
            return mode && mode !== 'unsandboxed';
        });
    }

    async opensLocked (url) {
        return this.locksHere() && await this.getSandboxMode(url) !== 'unsandboxed';
    }

    async isLeftOutLink (url) {
        return canLockEditor() && !runsProjectCode(url) && await this.getSandboxMode(url) !== 'unsandboxed' &&
            !await this.takesLinks;
    }

    reportLeftOutLinks () {
        if (!this.props.isShowingProject || !this.leftOutLinks.length) return;
        const access = extensionAccess(this.props.vm);
        const isMissing = this.leftOutLinks.some(url => (
            !access.isWithheld(url) && !this.props.vm.extensionManager.isExtensionURLLoaded(url)
        ));
        this.leftOutLinks = [];
        if (isMissing) this.props.onLinkLeftOut();
    }

    isCurrentLoad (load, fromLink) {
        return load === this.projectLoads || (fromLink && this.projectLoads <= 1);
    }

    async withhold (url, {name = codeRunningExtension(url), fromLink = false} = {}) {
        const load = this.projectLoads;
        const source = await this.savedCopyOf(url);
        if (!this.isCurrentLoad(load, fromLink)) return;
        extensionAccess(this.props.vm).withhold({url, name, fromLink, ...(source && {source})});
    }

    savedCopyOf (url) {
        return this.usesPinnedCopy(url) ?
            extensionSourceUrl(getRememberedPlatformProjectState(), url) :
            Promise.resolve(null);
    }

    async rewriteExtensionURL (url) {
        if (isLockedPage()) {
            const isUnclear = url.startsWith('data:') && READ_DIFFERENTLY.test(url);
            const code = lockedGuest()?.sourceOf(url) ?? (isUnclear ? await readDataURL(url) : null);
            if (code !== null) return toDataURL(code);
        }
        const address = await this.savedCopyOf(url);
        if (!address) return url;
        return savedExtensionAddress(address, hasBridge() ? bridgeFetch : null);
    }

    async canLoadExtensionFromProject (url, options) {
        const isSavedWithProject = isPlatformProjectLoad() && options?.wholeProject === true;
        if (isLockedPage()) {
            if (isSavedWithProject) platformProjectExtensionUrls.add(url);
            return true;
        }
        const load = this.projectLoads;
        const fromLink = Boolean(options && options.fromLink === true);
        await checkStoreExtension(url, request);
        if (fromLink && await this.isLeftOutLink(url)) {
            this.leftOutLinks.push(url);
            this.reportLeftOutLinks();
            return false;
        }
        if (!this.isCurrentLoad(load, fromLink)) return false;
        if (isSavedWithProject) platformProjectExtensionUrls.add(url);
        if (!runsProjectCode(url) && !await this.opensLocked(url)) return true;
        if (this.isCurrentLoad(load, fromLink)) await this.withhold(url, {fromLink});
        return false;
    }

    async canKeepExtension (url, {wholeProject}) {
        if (isLockedPage()) return true;
        await checkStoreExtension(url, request);
        if (runsProjectCode(url)) return false;
        return !wholeProject || await this.getSandboxMode(url) === 'unsandboxed';
    }

    /**
     * @param {string} url The resource to fetch
     * @returns {Promise<boolean>} True if the resource is allowed to be fetched
     */
    canFetch (url) {
        const parsed = parseURL(url, FETCHABLE_PROTOCOLS);
        return Promise.resolve(Boolean(parsed) &&
            !(isAlwaysTrustedForFetching(parsed) && isUntrustedPath(parsed)));
    }

    /**
     * @param {string} url The website to open
     * @returns {Promise<boolean>} True if the website can be opened
     */
    canOpenWindow (url) {
        return Promise.resolve(canOpenPage(url) && mayOpenTabs());
    }

    canRedirect (url) {
        if (canOpenPage(url) && mayOpenTabs()) window.open(url, '_blank', 'noreferrer');
        return Promise.resolve(false);
    }

    askForDevice (kind) {
        return (framedDevices() || this.deviceAsker).ask(kind);
    }

    /**
     * @returns {Promise<boolean>} True if audio can be recorded
     */
    canRecordAudio () {
        return this.askForDevice('microphone');
    }

    /**
     * @returns {Promise<boolean>} True if video can be recorded
     */
    canRecordVideo () {
        return this.askForDevice('camera');
    }

    /**
     * @returns {Promise<boolean>} True if the clipboard can be read
     */
    canReadClipboard () {
        return Promise.resolve(true);
    }

    canNotify () {
        return Promise.resolve(true);
    }

    /**
     * @returns {Promise<boolean>} True if geolocation is allowed.
     */
    canGeolocate () {
        return this.askForDevice('location');
    }

    /**
     * @param {string} url Frame URL
     * @returns {Promise<boolean>} True if embed is allowed.
     */
    canEmbed (url) {
        return Promise.resolve(canEmbedPage(
            url, window.location.origin, [ACCOUNT_ORIGIN, EDITOR_ORIGIN, PLAYER_ORIGIN]
        ));
    }

    /**
     * @param {string} url URL to download
     * @returns {Promise<boolean>} Whether the download is allowed
     */
    canDownload (url) {
        const action = downloadAction(url);
        if (action === 'new-tab' && mayOpenTabs()) window.open(url, '_blank', 'noreferrer');
        return Promise.resolve(action === 'allow');
    }

    render () {
        return (
            <React.Fragment>
                {canLockEditor() && !this.props.isPlayerOnly ? null : (
                    <FullAccessNotice
                        canTurnOn={!this.props.isPlayerOnly && window.top === window && !canLockEditor()}
                        live={this.props.live}
                        runsInEditor={canLockEditor()}
                        vm={this.props.vm}
                        onTurnOn={this.handleTurnOn}
                    />
                )}
                {this.state.type ? (
                    <SecurityManagerModal
                        type={this.state.type}
                        data={this.state.data}
                        onAllowed={this.handleAllowed}
                        onBlocked={this.handleBlocked}
                        onDenied={this.handleDenied}
                        key={this.state.modalCount}
                    />
                ) : null}
            </React.Fragment>
        );
    }
}

TWSecurityManagerComponent.propTypes = {
    isPlayerOnly: PropTypes.bool,
    live: PropTypes.bool,
    isShowingProject: PropTypes.bool,
    onExtensionLoadError: PropTypes.func,
    onLinkLeftOut: PropTypes.func,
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
            getExtensionMode: PropTypes.func,
            getExtensionURLs: PropTypes.func,
            isExtensionLoaded: PropTypes.func,
            isExtensionURLLoaded: PropTypes.func,
            loadExtensionIdSync: PropTypes.func,
            loadExtensionURL: PropTypes.func,
            projectCodeAllowed: PropTypes.bool,
            removeExtension: PropTypes.func,
            setProjectCodeAllowed: PropTypes.func,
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
    onExtensionLoadError: () => {},
    onLinkLeftOut: () => {},
    securityManager: {}
};

const mapStateToProps = state => ({
    isPlayerOnly: state.scratchGui.mode.isPlayerOnly,
    isShowingProject: getIsShowingProject(state.scratchGui.projectState.loadingState),
    live: state.scratchGui.collaboration.isConnected,
    vm: state.scratchGui.vm
});

const mapDispatchToProps = dispatch => ({
    onExtensionLoadError: () => dispatch(showStandardAlert('extensionLoadError')),
    onLinkLeftOut: () => dispatch(showStandardAlert('linkedExtensionLeftOut'))
});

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
    STUDENT_SECURITY_POLICY
};
