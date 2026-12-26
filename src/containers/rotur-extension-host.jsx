import React from 'react';
import PropTypes from 'prop-types';
import {connect} from 'react-redux';
import bindAll from 'lodash.bindall';
import RoturConsentModal from '../components/mw-rotur-consent-modal/consent-modal.jsx';
import {
    hasFullGrant, commitGrant, grantedScopesFor, callRotur,
    activityAllowed, rememberActivityDecision
} from '../lib/rotur/extension-bridge.js';
import {
    authorizeProjectCall, grantsSilently, validateProjectScopes
} from '../lib/rotur/project-methods.js';
import {getRoturSettings, setRoturSetting} from '../lib/rotur/settings.js';
import {isLoggedIn} from '../lib/rotur/client.js';
import {getState as getRoturIdentityState} from '../lib/rotur/identity.js';
import {isStudentSession} from '../lib/rotur/student-flag.js';
import ProjectActivityScope from '../lib/rotur/project-activity-scope.js';
import {lockedGuest, onFrameClosed} from '../lib/locked-editor.js';
import {hasRotur, roturOfflineError} from '../lib/rotur/availability.js';
import {isSplitEditor} from '../lib/account/origins.js';
import * as accountBridge from '../lib/account/bridge.js';
import {
    blockProjectPrompts,
    isProjectPromptBlocked
} from '../lib/project-prompt-blocking.js';
import {session} from '../modules/storage';

// Project thumbnails are served from the MistWarp API origin, outside the /v1 prefix.
const MISTWARP_API_ORIGIN = (process.env.MW_API_BASE || 'https://api.mistwarp.org/v1').replace(/\/v1\/?$/, '');

const projectImage = id => (id ? `${MISTWARP_API_ORIGIN}/thumbnails/${encodeURIComponent(id)}.png` : '');

const newProjectSession = () => window.crypto.getRandomValues(new Uint32Array(4)).join('-');

// Attaches a Rotur "host" onto vm.runtime so builtin Rotur extensions can act as
// the logged-in user without ever seeing the token. The token stays inside the
// GUI's Rotur client (lib/rotur/client.js); this host only exposes identity,
// per-project consent, and allowlisted calls (lib/rotur/project-methods.js).
// The host, not the caller, decides which calls need a grant or a confirmation.
// Mirrors tw-security-manager's modal-lock.
class RoturExtensionHost extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleAllowed', 'handleBlocked', 'handleDenied', 'handleShareThis', 'handleShareAll', 'handleShareNo',
            'getUser', 'ensureConsent', 'ensureActivitySharing', 'call', 'getProjectId', 'grantMeta',
            'handleProjectLoading', 'endPrompts'
        ]);
        this.nextModalCallbacks = [];
        this.modalLocked = false;
        this.promptsEnded = 0;
        this.activityScope = new ProjectActivityScope(callRotur);
        this.projectKey = null;
        this.projectSession = newProjectSession();
        this.state = {type: null, data: null, callback: null, modalCount: 0};
    }

    componentDidMount () {
        const guest = lockedGuest();
        if (guest) {
            this.props.vm.runtime.roturHost = {
                getUser: guest.user,
                ensureConsent: guest.askConsent,
                call: (method, args) => guest.callRotur(method, args || []),
                projectId: guest.projectId,
                projectName: () => this.props.vm.runtime.projectName || '',
                projectImage: () => projectImage(guest.projectId()),
                grantedScopes: guest.grantedScopes
            };
            return;
        }
        this.props.vm.on('LOAD_PROGRESS', this.handleProjectLoading);
        this.stopWatchingFrame = onFrameClosed(this.props.vm, this.endPrompts);
        this.projectKey = this.activityKey();
        this.props.vm.runtime.roturHost = {
            getUser: this.getUser,
            ensureConsent: this.ensureConsent,
            call: this.call,
            projectId: this.getProjectId,
            projectName: () => this.props.vm.runtime.projectName || '',
            projectImage: () => projectImage(this.getProjectId()),
            grantedScopes: () => grantedScopesFor(this.grantMeta())
        };
    }

    componentDidUpdate () {
        this.followProject();
    }

    componentWillUnmount () {
        if (this.stopWatchingFrame) this.stopWatchingFrame();
        this.props.vm.off('LOAD_PROGRESS', this.handleProjectLoading);
        if (isSplitEditor()) this.clearSplitProject();
        this.activityScope.clear();
        if (this.props.vm.runtime.roturHost) {
            delete this.props.vm.runtime.roturHost;
            delete this.props.vm.runtime._roturHostResolved;
        }
    }

    followProject () {
        if (lockedGuest()) return;
        const nextProjectKey = this.activityKey();
        if (nextProjectKey !== this.projectKey) {
            if (isSplitEditor()) this.clearSplitProject();
            this.activityScope.clear();
            this.activityScope = new ProjectActivityScope(callRotur);
            this.projectKey = nextProjectKey;
        }
    }

    handleProjectLoading ({stage}) {
        if (stage !== 'building') return;
        this.endPrompts();
        this.projectSession = newProjectSession();
        this.followProject();
    }

    endPrompts () {
        this.promptsEnded++;
        this.clearSplitProject();
        if (this.modalLocked && this.state.callback) this.state.callback(null);
    }

    async acquireModalLock () {
        const {promptsEnded} = this;
        if (this.projectPromptsBlocked()) {
            return {showModal: () => Promise.resolve(false)};
        }
        if (this.modalLocked) {
            await new Promise(resolve => this.nextModalCallbacks.push(resolve));
        } else {
            this.modalLocked = true;
        }
        const releaseLock = () => {
            if (this.nextModalCallbacks.length) {
                this.nextModalCallbacks.shift()();
            } else {
                this.modalLocked = false;
                this.setState({type: null});
            }
        };
        const showModal = async (type, data) => {
            if (this.promptsEnded !== promptsEnded) {
                releaseLock();
                return null;
            }
            if (this.projectPromptsBlocked()) {
                releaseLock();
                return false;
            }
            const result = await new Promise(resolve => {
                this.setState(old => ({
                    type,
                    data: data || {},
                    callback: resolve,
                    modalCount: old.modalCount + 1
                }));
            });
            releaseLock();
            return result;
        };
        return {showModal};
    }

    handleAllowed () {
        this.state.callback(true);
    }

    handleBlocked () {
        blockProjectPrompts(this.projectPromptDetails());
        this.state.callback(false);
    }

    handleDenied () {
        this.state.callback(false);
    }

    handleShareThis () {
        this.state.callback('this');
    }

    handleShareAll () {
        this.state.callback('all');
    }

    handleShareNo () {
        this.state.callback('no');
    }

    activityKey () {
        return this.getProjectId() || `name:${this.projectSession}:${this.props.projectTitle || ''}`;
    }

    projectPromptDetails () {
        return {
            id: this.getProjectId(),
            name: this.props.vm.runtime.projectName || ''
        };
    }

    projectPromptsBlocked () {
        return isProjectPromptBlocked(this.projectPromptDetails());
    }

    async ensureActivitySharing () {
        if (isStudentSession()) return false;
        const mode = getRoturSettings().activitySharing;
        const key = this.activityKey();
        const decision = activityAllowed(mode, key);
        if (decision !== null) {
            return decision;
        }
        const {showModal} = await this.acquireModalLock();
        const choice = await showModal('share', {
            username: this.currentUser().username,
            name: this.props.vm.runtime.projectName || ''
        });
        if (choice === null) return false;
        if (choice === 'all') {
            setRoturSetting('activitySharing', 'all');
            return true;
        }
        if (choice === 'this') {
            rememberActivityDecision(key, true);
            return true;
        }
        rememberActivityDecision(key, false);
        return false;
    }

    getProjectId () {
        try {
            return JSON.parse(session.readString('mw:mistwarp-current-project')).id || '';
        } catch (e) {
            return '';
        }
    }

    currentUser () {
        const user = getRoturIdentityState().user || {};
        return {
            loggedIn: isLoggedIn() || Boolean(this.props.username),
            username: user.username || this.props.username || '',
            id: (user.id === null || typeof user.id === 'undefined' ? '' : String(user.id)) ||
                this.props.id || ''
        };
    }

    getUser () {
        if (isStudentSession()) return null;
        return this.currentUser();
    }

    grantMeta () {
        return {name: this.props.vm.runtime.projectName || '', session: this.projectSession};
    }

    splitProject () {
        const project = this.grantMeta();
        const id = this.getProjectId();
        if (id) project.id = id;
        return project;
    }

    clearSplitProject () {
        if (!this.splitProjectUsed) return;
        this.splitProjectUsed = false;
        accountBridge.call('projectRotur', {action: 'clear', project: this.lastSplitProject}).catch(() => null);
    }

    splitCall (args) {
        this.splitProjectUsed = true;
        this.lastSplitProject = args.project;
        return accountBridge.call('projectRotur', args);
    }

    async ensureConsent (requested) {
        if (isStudentSession()) return false;
        if (!hasRotur()) throw roturOfflineError();
        if (isSplitEditor()) {
            if (this.projectPromptsBlocked()) return false;
            return this.splitCall({action: 'ensureConsent', project: this.splitProject(), scopes: requested});
        }
        const scopes = validateProjectScopes(requested);
        if (!scopes) {
            throw new Error('Projects cannot ask for that Rotur permission');
        }
        if (!this.currentUser().loggedIn) {
            throw new Error('Log in to Rotur to let this project connect');
        }
        const meta = this.grantMeta();
        if (hasFullGrant(meta, scopes)) {
            return true;
        }
        if (grantsSilently(scopes)) {
            await commitGrant(meta, scopes);
            return true;
        }
        const {showModal} = await this.acquireModalLock();
        const allowed = await showModal('consent', {
            scopes,
            username: this.currentUser().username,
            name: meta && meta.name
        });
        if (!allowed) {
            return false;
        }
        await commitGrant(meta, scopes);
        return true;
    }

    async call (method, args) {
        if (isStudentSession()) throw new Error('Rotur extensions are not available for class accounts.');
        if (!hasRotur()) throw roturOfflineError();
        if (isSplitEditor()) {
            return this.splitCall({action: 'call', project: this.splitProject(), method, args: args || []});
        }
        const call = authorizeProjectCall(
            method,
            args,
            grantedScopesFor(this.grantMeta()),
            this.getProjectId() || 'mistwarp'
        );
        if (call.spec.activity) {
            const allowed = await this.ensureActivitySharing();
            if (!allowed) {
                return '';
            }
        }
        if (call.confirm) {
            const {showModal} = await this.acquireModalLock();
            const confirmed = await showModal('confirm', {
                label: call.confirm.label,
                confirmation: call.confirm.confirmation || null,
                username: this.currentUser().username
            });
            if (!confirmed) {
                throw new Error('You cancelled this Rotur action');
            }
        }
        return this.activityScope.call(method, call.args);
    }

    render () {
        if (this.state.type) {
            return (
                <RoturConsentModal
                    type={this.state.type}
                    data={this.state.data}
                    onAllowed={this.handleAllowed}
                    onBlocked={this.handleBlocked}
                    onDenied={this.handleDenied}
                    onShareThis={this.handleShareThis}
                    onShareAll={this.handleShareAll}
                    onShareNo={this.handleShareNo}
                    key={this.state.modalCount}
                />
            );
        }
        return null;
    }
}

RoturExtensionHost.propTypes = {
    vm: PropTypes.shape({
        off: PropTypes.func,
        on: PropTypes.func,
        runtime: PropTypes.object.isRequired
    }).isRequired,
    username: PropTypes.string,
    id: PropTypes.string,
    projectTitle: PropTypes.string
};

const mapStateToProps = state => ({
    vm: state.scratchGui.vm,
    username: state.scratchGui.rotur.username,
    id: state.scratchGui.rotur.id,
    projectTitle: state.scratchGui.projectTitle
});

export {
    RoturExtensionHost
};

export default connect(mapStateToProps)(RoturExtensionHost);
