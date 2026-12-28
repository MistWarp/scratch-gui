import React from 'react';
import PropTypes from 'prop-types';
import {connect} from 'react-redux';

import {
    loadProjectSave,
    saveProjectData,
    loadProjectInventory,
    grantProjectItem
} from '../lib/mistwarp-games/data-client.js';
import api from '../community/api';
import {getRememberedPlatformProjectState} from '../lib/community/publish.js';
import {MULTIPLAYER_ENABLED} from '../lib/mistwarp-games/config.js';
import {blockProjectPrompts, isProjectPromptBlocked} from '../lib/project-prompt-blocking.js';
import {lockedGuest, onFrameClosed} from '../lib/locked-editor.js';
import {GAME_METHODS} from '../modules/locked-editor';
import {hasRotur} from '../lib/rotur/availability.js';
import IsolatedPanel from '../components/gui/isolated-panel.jsx';
import {laterComponent} from '../lib/lazy-with-retry.js';

const GameMarketplaceModal = laterComponent(() => import('../community/components/GameMarketplaceModal.jsx'));

class MistWarpGameHost extends React.Component {
    constructor (props) {
        super(props);
        this.state = {
            marketplace: null
        };
        this.listeners = new Set();
        this.draftSave = {};
        this.draftSaveRevision = 0;
        this.handleBlockProject = this.handleBlockProject.bind(this);
        this.handleMarketplaceResult = this.handleMarketplaceResult.bind(this);
        this.handleCloseMarketplace = this.handleCloseMarketplace.bind(this);
        this.handleProjectLoading = this.handleProjectLoading.bind(this);
    }

    componentDidMount () {
        this.attach();
        this.stopWatchingFrame = onFrameClosed(this.props.vm, this.handleCloseMarketplace);
        this.props.vm.on('LOAD_PROGRESS', this.handleProjectLoading);
    }

    componentDidUpdate (previous) {
        if (previous.projectId !== this.props.projectId || previous.vm !== this.props.vm) {
            this.detach(previous.vm);
            this.attach();
        }
    }

    componentWillUnmount () {
        this.stopWatchingFrame();
        this.props.vm.off('LOAD_PROGRESS', this.handleProjectLoading);
        this.detach(this.props.vm);
    }

    isParentBridged () {
        try {
            return window.parent !== window && new URLSearchParams(window.location.search).get('mw_bridge') === '1';
        } catch (e) {
            return false;
        }
    }

    attach () {
        if (this.isParentBridged() || !this.props.vm || !this.props.vm.runtime) return;
        const guest = lockedGuest();
        this.props.vm.runtime.mistwarpGameHost = {
            whenReady: () => Promise.resolve(),
            getUser: () => (guest ? guest.user() : {
                loggedIn: Boolean(this.props.username),
                username: this.props.username || '',
                id: this.props.userId || ''
            }),
            subscribe: listener => {
                this.listeners.add(listener);
                return () => this.listeners.delete(listener);
            },
            call: (method, args) => (guest && guest.projectId() && GAME_METHODS.includes(method) ?
                guest.callGame(method, args || []) : this.call(method, args))
        };
        delete this.props.vm.runtime._mistwarpGamesHost;
    }

    detach (vm) {
        if (!vm || !vm.runtime) return;
        delete vm.runtime.mistwarpGameHost;
        delete vm.runtime._mistwarpGamesHost;
    }

    getProjectId () {
        const projectId = String(this.props.projectId || '');
        if (projectId && projectId !== '0') return projectId;
        const platformProject = getRememberedPlatformProjectState();
        return platformProject && platformProject.id ? String(platformProject.id) : '';
    }

    requireProject () {
        const projectId = this.getProjectId();
        if (!projectId || projectId === '0') throw new Error('Save this project to MistWarp before using game data');
        if (!this.props.username) throw new Error('Sign in to MistWarp to use account data');
        return projectId;
    }

    isDraftProject () {
        const projectId = this.getProjectId();
        return !projectId || projectId === '0';
    }

    callForDraft (method, args) {
        if (method === 'data.load') {
            return Promise.resolve({revision: this.draftSaveRevision, value: this.draftSave});
        }
        if (method === 'data.save') {
            const request = args[0] || {};
            this.draftSave = request.value && typeof request.value === 'object' ? request.value : {};
            this.draftSaveRevision += 1;
            return Promise.resolve({revision: this.draftSaveRevision, value: this.draftSave});
        }
        if (method === 'inventory.load' || method === 'inventory.grant') {
            return Promise.resolve({revision: 0, items: []});
        }
        if (!MULTIPLAYER_ENABLED && method === 'multiplayer.connect') {
            return Promise.resolve({connected: false, self: '', players: [], status: 'multiplayer disabled'});
        }
        if (method === 'multiplayer.disconnect') return Promise.resolve({connected: false});
        if (method === 'multiplayer.players') return Promise.resolve([]);
        if (method === 'multiplayer.setState') return Promise.resolve(false);
        if (method === 'multiplayer.sendEvent') return Promise.resolve(false);
        if (method === 'marketplace.owns') {
            const productId = String(args[0] || '');
            const username = this.props.username || '';
            if (this.props.vm && this.props.vm.ownsProduct) {
                return Promise.resolve(this.props.vm.ownsProduct(productId, username));
            }
            return Promise.resolve(false);
        }
        if (method === 'marketplace.open' || method === 'marketplace.purchase') {
            return new Promise(resolve => {
                this.setState({
                    marketplace: {
                        projectId: 'draft',
                        productId: method === 'marketplace.purchase' ? String(args[0] || '') : '',
                        isDraft: true,
                        resolve
                    }
                });
            });
        }
        if (method === 'marketplace.configure' || method.startsWith('inventory.')) {
            return Promise.resolve(false);
        }
        return Promise.reject(new Error(`${method} is not available in an unsaved project`));
    }

    call (method, args) {
        if (method === 'multiplayer.connect') {
            return Promise.resolve({connected: false, self: '', players: [], status: 'multiplayer disabled'});
        }
        if (!MULTIPLAYER_ENABLED && method === 'multiplayer.disconnect') return Promise.resolve({connected: false});
        if (!MULTIPLAYER_ENABLED && method === 'multiplayer.players') return Promise.resolve([]);
        if (!MULTIPLAYER_ENABLED && (method === 'multiplayer.setState' || method === 'multiplayer.sendEvent')) {
            return Promise.resolve(false);
        }
        // Offline, as in the desktop app, every project works like an unsaved
        // one: saves stay local, and the shop is a preview with no payments.
        if (!hasRotur() || this.isDraftProject()) return this.callForDraft(method, args);
        const projectId = this.requireProject();
        if (method === 'data.load') return loadProjectSave(projectId, 'editor');
        if (method === 'data.save') return saveProjectData(projectId, 'editor', args[0]);
        if (method === 'inventory.load') return loadProjectInventory(projectId, 'editor');
        if (method === 'inventory.grant') {
            const request = args[0] || {};
            return grantProjectItem(projectId, 'editor', request.item, request.requestId);
        }
        if (method === 'marketplace.open' || method === 'marketplace.purchase') {
            if (isProjectPromptBlocked({id: projectId})) {
                return Promise.resolve({status: 'blocked'});
            }
            return new Promise(resolve => {
                this.setState({
                    marketplace: {
                        projectId,
                        productId: method === 'marketplace.purchase' ? String(args[0] || '') : '',
                        isDraft: false,
                        resolve
                    }
                });
            });
        }
        if (method === 'marketplace.owns') {
            const productId = String(args[0] || '');
            const username = this.props.username || '';
            if (this.props.vm && this.props.vm.ownsProduct && this.props.vm.ownsProduct(productId, username)) {
                return Promise.resolve(true);
            }
            return api.ownsGameProduct(projectId, productId).then(result => result.owned);
        }
        if (method === 'marketplace.configure') {
            const product = args[0] || {};
            return api.gameProducts(projectId).then(result => {
                const products = result.products || [];
                const next = products.filter(item => item.id !== product.id).map(item => ({
                    id: item.id,
                    name: item.name,
                    description: item.description,
                    price: item.price,
                    icon: item.icon || '',
                    grantsItem: item.grantsItem ? item.grantsItem.split(':').pop() : ''
                }));
                next.push(product);
                return api.updateProject(projectId, {gameProducts: next});
            })
                .then(() => true);
        }
        if (method === 'inventory.configureItem') {
            const item = args[0] || {};
            return api.gameInventoryConfig(projectId).then(config => {
                const items = (config.items || []).filter(current => current.id !== item.id);
                items.push(item);
                return api.updateProject(projectId, {gameItems: items});
            })
                .then(() => true);
        }
        if (method === 'inventory.setPolicy') {
            return api.gameInventoryConfig(projectId).then(config => api.updateProject(projectId, {
                inventoryPolicy: {...config.policy, mode: String(args[0] || 'none')}
            }))
                .then(() => true);
        }
        if (method === 'inventory.allowItem' || method === 'inventory.allowProject') {
            return api.gameInventoryConfig(projectId).then(config => {
                const policy = {...config.policy, mode: 'allowlist'};
                const field = method === 'inventory.allowItem' ? 'allowedItems' : 'allowedProjects';
                policy[field] = [...new Set([...(policy[field] || []), String(args[0] || '')])];
                return api.updateProject(projectId, {inventoryPolicy: policy});
            })
                .then(() => true);
        }
        return Promise.reject(new Error(`${method} is not available in this MistWarp Games build`));
    }

    handleMarketplaceResult (result) {
        const marketplace = this.state.marketplace;
        if (marketplace) {
            if (result && result.status === 'purchased' && marketplace.productId) {
                if (this.props.vm && this.props.vm.grantProduct) {
                    this.props.vm.grantProduct(marketplace.productId, this.props.username || '');
                }
            }
            marketplace.resolve(result);
        }
        this.setState({marketplace: null});
    }

    handleProjectLoading ({stage}) {
        if (stage === 'building') this.handleCloseMarketplace();
    }

    handleCloseMarketplace () {
        if (this.state.marketplace) this.handleMarketplaceResult({status: 'cancelled'});
    }

    handleBlockProject () {
        const marketplace = this.state.marketplace;
        if (!marketplace) return;
        blockProjectPrompts({id: marketplace.projectId});
        this.handleMarketplaceResult({status: 'blocked'});
    }

    render () {
        const marketplace = this.state.marketplace;
        return (
            <React.Fragment>
                {marketplace ? (
                    <IsolatedPanel
                        name="Game shop"
                        onClose={this.handleCloseMarketplace}
                    >
                        <GameMarketplaceModal
                            isDraft={Boolean(marketplace.isDraft)}
                            projectId={marketplace.projectId}
                            productId={marketplace.productId}
                            username={this.props.username}
                            vm={this.props.vm}
                            onBlockProject={marketplace.isDraft ? null : this.handleBlockProject}
                            onResult={this.handleMarketplaceResult}
                        />
                    </IsolatedPanel>
                ) : null}
            </React.Fragment>
        );
    }
}

MistWarpGameHost.propTypes = {
    projectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    userId: PropTypes.string,
    username: PropTypes.string,
    vm: PropTypes.object.isRequired
};

const mapStateToProps = state => ({
    projectId: state.scratchGui.projectState.projectId,
    userId: state.scratchGui.rotur.id,
    username: state.scratchGui.rotur.username,
    vm: state.scratchGui.vm
});

export {MistWarpGameHost};
export default connect(mapStateToProps)(MistWarpGameHost);
