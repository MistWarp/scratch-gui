import {prepareProjectReplacement} from '../project-replacement.js';
import {beginProjectOperation, isProjectOperationActive} from '../project-operation.js';
import React from 'react';
import PropTypes from 'prop-types';
import {intlShape, injectIntl} from 'react-intl';
import bindAll from 'lodash.bindall';
import {connect} from 'react-redux';

import {setProjectUnchanged} from '../../reducers/project-changed.js';
import {defaultProjectTitleMessage, setProjectTitle} from '../../reducers/project-title.js';
import {
    LoadingStates,
    defaultProjectId,
    abortProjectSwitch,
    getIsCreatingNew,
    getIsFetchingWithId,
    getIsFetchingWithoutId,
    getIsLoading,
    getIsShowingProject,
    onFetchedProjectData,
    projectError,
    setProjectId
} from '../../reducers/project-state.js';
import {
    activateTab,
    BLOCKS_TAB_INDEX
} from '../../reducers/editor-tab.js';
import {openSimpleDialog} from '../../reducers/modals.js';
import {setScratchDetails} from '../../reducers/tw.js';

import log from '../utils/log.js';
import storage from '../persistence/storage.js';

import VM from 'scratch-vm';
import {cloneRepo, cloneRepoFromArchive, cloneRepoFromHistory, deleteRepo} from '../git/browser-git.js';
import {
    markProjectHistoryLoading,
    preloadProjectHistory,
    setRemoteProjectHistory
} from '../git/project-history.js';
import {buildSb3FromFractchTree} from '../git/fractch-tree.js';
import {buildSb3FromCurrentRepo, importMwp, isMwpArchive} from '../git/mwp.js';
import {approveSize, confirmProjectSize, passApproval} from '../../modules/project-file';
import {
    getAuth as getRoturGitAuth,
    downloadArchive,
    getRemoteUrl,
    isRoturGitUrl,
    parseRepoUrl
} from '../rotur/git-api.js';
import {
    getRememberedPlatformProjectState,
    getScratchOrigin,
    rememberPlatformProject,
    rememberSavedCloudServer,
    rememberScratchOrigin
} from '../community/publish.js';
import {
    extensionSourceUrl,
    getCustomExtensionUrls,
    getEditorProject as getMistWarpEditorProject,
    getProject as getMistWarpProject,
    getServerTrustedExtensions
} from '../community/api.js';
import {hasBridge, bridgeFetch} from '../community/embed-bridge.js';
import {projectCloudServer} from '../../modules/cloud-server';
import {isLockedPage} from '../../modules/extension-trust';
import {playerSoundsFromParam, readPlayerSounds} from '../../modules/player-sounds';
import {hasOpenProject, isExtensionPreview, lockedEditor, lockedGuest, opensInFrame} from '../locked-editor.js';
import {frameResources} from '../../modules/locked-editor';
import {cachedFetchBuffer} from '../community/cached-fetch.js';
import {createStarterProject, getStarter} from '../starter-projects.js';
import defaultProjectData from '../default-project/project-data.js';
import RestorePointAPI from '../api/restore-points';
import {isStudentSession} from '../rotur/student-flag.js';
import {isGalleryExtensionUrl} from '../trusted-extension.js';
import {withHistoryWorkspace} from '../../modules/project-history';
import {
    leaveProjectSource, projectSession, setLoadHandoff, takeLoadHandoff
} from '../../modules/project-session';
import {ScratchImportError, lookUpScratchProject} from '../../modules/scratch-import';

const isGallerySampleUrl = url => typeof url === 'string' && (
    isGalleryExtensionUrl(url) || url.startsWith('https://extensions-mistium.pages.dev/')
);

const cloneProjectFromRepo = async url => {
    let cloned;
    if (isRoturGitUrl(url)) {
        // Rotur Git refuses its Git endpoints from a browser, but its REST API
        // serves the object database, so the history is rebuilt from that.
        const parsed = parseRepoUrl(url);
        if (!parsed) {
            throw new Error('That is not a Rotur Git repository URL');
        }
        const remoteUrl = getRemoteUrl(parsed.owner, parsed.name);
        try {
            cloned = await cloneRepoFromHistory({url: remoteUrl, owner: parsed.owner, name: parsed.name});
        } catch (e) {
            // A repository the API cannot give back exactly still opens, just
            // without its history.
            const {bytes, branch} = await downloadArchive(parsed.owner, parsed.name);
            cloned = await cloneRepoFromArchive({url: remoteUrl, bytes, branch});
        }
    } else {
        cloned = await cloneRepo({url, onAuth: getRoturGitAuth});
    }
    const {fs, dir} = cloned;
    const sb3 = await buildSb3FromFractchTree({fs, dir});
    return {data: sb3 instanceof ArrayBuffer ? sb3 : await sb3.arrayBuffer()};
};

const isHttpUrl = url => /^https?:\/\//.test(url);

let fetchInitiatedLoad = false;

const clearProjectSourceFromUrl = () => {
    if (typeof location === 'undefined' || typeof URLSearchParams === 'undefined') return;
    const params = new URLSearchParams(location.search);
    let changed = false;
    const sourceKeys = [
        'clone', 'project_url', 'platform_project', 'mw_assets', 'mw_assets_mirror', 'mw_sounds', 'mw_te',
        'starter', 'restore', 'from'
    ];
    for (const key of sourceKeys) {
        if (params.has(key)) {
            params.delete(key);
            changed = true;
        }
    }
    const hasMwHash = /^#mw-/.test(location.hash);
    if (!changed && !hasMwHash) return;
    const query = params.toString();
    const hash = hasMwHash ? '' : location.hash;
    try {
        history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${hash}`);
    } catch (e) {
        // ignore
    }
};

const vmsClearingProjectSource = new WeakSet();

const clearProjectSourceOnForeignLoads = vm => {
    if (!vm || vmsClearingProjectSource.has(vm)) return;
    vmsClearingProjectSource.add(vm);
    vm.addLoadProjectInterceptor((input, options, next) => {
        const fetched = fetchInitiatedLoad;
        const foreign = !fetched && !(options && options.mwPreserveProjectSource);
        fetchInitiatedLoad = false;
        if (fetched) {
            const {openedFrom} = projectSession(vm);
            leaveProjectSource(vm);
            projectSession(vm).openedFrom = openedFrom;
        } else if (foreign && !(options && options.mwSameProject)) {
            leaveProjectSource(vm);
        }
        return Promise.resolve(next()).then(result => {
            if (fetched) rememberSavedCloudServer(projectCloudServer(vm));
            if (foreign) {
                clearProjectSourceFromUrl();
                rememberScratchOrigin(null);
            }
            return result;
        });
    });
};

const fetchArrayBuffer = url => cachedFetchBuffer(url);

const resourcesForProject = async asset => {
    await confirmProjectSize(asset.data);
    const project = asset.platformProject;
    const link = asset.linkStores;
    const sourceAddresses = project?.id && project.projectJsonUrl ?
        async json => Object.fromEntries(await Promise.all(getCustomExtensionUrls(json)
            .map(async url => [url, await extensionSourceUrl(project, url)]))) :
        null;
    return frameResources(asset.data, {
        base: project ? project.assetsBase : link?.base,
        mirror: project ? project.assetsMirrorBase : link?.mirror,
        sourceAddresses,
        readFile: address => (hasBridge() ? bridgeFetch(address) : fetchArrayBuffer(address))
    });
};

const BLANK_PROJECT_ROLES = ['owner', 'maintainer', 'editor', 'viewer'];

const fillDefaultMessage = (message, values = {}) => message.defaultMessage
    .replace(/\{(\w+)\}/g, (match, name) => (Object.prototype.hasOwnProperty.call(values, name) ?
        String(values[name]) : match));

const loadEditorProject = async id => {
    try {
        return (await getMistWarpEditorProject(id)).project;
    } catch (error) {
        if (!error || error.status !== 403) throw error;
        const viewed = await getMistWarpProject(id).catch(() => null);
        if (viewed && viewed.project && viewed.project.myRole === 'viewer') return viewed.project;
        throw error;
    }
};

const loadPlatformProject = async (id, source) => {
    const project = source || await loadEditorProject(id);
    if (!source && !project.projectJsonUrl) {
        if (!project.isOwner && !BLANK_PROJECT_ROLES.includes(project.myRole)) {
            throw new Error('This project has not been saved yet.');
        }
        return {
            data: JSON.stringify(defaultProjectData(fillDefaultMessage)),
            title: project.title,
            platformProject: {...project, trustedExtensions: project.trustedExtensions || []}
        };
    }
    const [data, trustedExtensions] = await Promise.all([
        hasBridge() ? bridgeFetch(project.projectJsonUrl) : fetchArrayBuffer(project.projectJsonUrl),
        source ? getServerTrustedExtensions(id, source.projectJsonUrl) : project.trustedExtensions
    ]);
    return {data, title: project.title, platformProject: {...project, trustedExtensions: trustedExtensions || []}};
};

const setIndexable = indexable => {
    const tag = document.querySelector('meta[name="robots"][content="noindex"]');
    if (indexable && tag) tag.remove();
    if (indexable || tag) return;
    const added = document.createElement('meta');
    added.name = 'robots';
    added.content = 'noindex';
    document.head.appendChild(added);
};

const findScratchProject = projectId => {
    if (projectId === defaultProjectId) return Promise.resolve({title: null, token: null});
    const token = new URLSearchParams(location.search).get('token') ||
        new URLSearchParams(location.hash.split('?')[1]).get('token');
    if (token) return Promise.resolve({title: null, token});
    return lookUpScratchProject(projectId).then(found => {
        setIndexable(true);
        return found;
    }, error => {
        if (error instanceof ScratchImportError) setIndexable(false);
        throw error;
    });
};

/* Higher Order Component to provide behavior for loading projects by id. If
 * there's no id, the default project is loaded.
 * @param {React.Component} WrappedComponent component to receive projectData prop
 * @returns {React.Component} component with project loading behavior
 */
const ProjectFetcherHOC = function (WrappedComponent) {
    class ProjectFetcherComponent extends React.Component {
        constructor (props) {
            super(props);
            bindAll(this, [
                'fetchProject'
            ]);
            storage.setProjectHost(props.projectHost);
            storage.setProjectToken(props.projectToken);
            storage.setAssetHost(props.assetHost);
            storage.setTranslatorFunction(props.intl.formatMessage);
            clearProjectSourceOnForeignLoads(props.vm);
            this.state = {projectFetchError: null};
            this.fetchGeneration = 0;
            if (typeof location !== 'undefined' && typeof URLSearchParams !== 'undefined') {
                const initialPlatformId = new URLSearchParams(location.search).get('platform_project') ||
                    (location.hash.match(/^#mw-([\w-]+)/) || [])[1];
                rememberPlatformProject(initialPlatformId ? {id: initialPlatformId} : null);
            }
            // props.projectId might be unset, in which case we use our default;
            // or it may be set by an even higher HOC, and passed to us.
            // Either way, we now know what the initial projectId should be, so
            // set it in the redux store.
            if (
                props.projectId !== '' &&
                props.projectId !== null &&
                typeof props.projectId !== 'undefined'
            ) {
                this.props.setProjectId(props.projectId.toString());
            }
        }
        componentDidUpdate (prevProps) {
            if (prevProps.projectHost !== this.props.projectHost) {
                storage.setProjectHost(this.props.projectHost);
            }
            if (prevProps.projectToken !== this.props.projectToken) {
                storage.setProjectToken(this.props.projectToken);
            }
            if (prevProps.assetHost !== this.props.assetHost) {
                storage.setAssetHost(this.props.assetHost);
            }
            if (this.props.isFetchingWithId && !prevProps.isFetchingWithId) {
                this.previousProjectId = prevProps.reduxProjectId;
                this.fetchProject(this.props.reduxProjectId, this.props.loadingState);
            }
            if (this.props.isShowingProject && !prevProps.isShowingProject &&
                !prevProps.isLoadingProject && !prevProps.isFetchingWithId) {
                this.props.onProjectUnchanged();
            }
            if (this.props.isShowingProject && (prevProps.isLoadingProject || prevProps.isCreatingNew)) {
                this.props.onActivateTab(BLOCKS_TAB_INDEX);
            }
        }
        componentWillUnmount () {
            this.fetchGeneration++;
        }
        // Returns to the project that was open before the switch started. Only
        // the first project load has nothing to go back to, so that one stays fatal.
        abandonProjectSwitch (error) {
            const hasPreviousProject = hasOpenProject(this.props.vm);
            if (!hasPreviousProject) {
                this.props.onError(error);
                return;
            }
            this.props.onAbortProjectSwitch(this.previousProjectId);
            if (!error.declined) this.props.onShowProjectSwitchError(error);
        }
        async fetchProject (projectId, loadingState) {
            if (isProjectOperationActive(this.props.vm)) {
                this.abandonProjectSwitch(new Error(
                    'Wait for the current save or project change to finish before opening another project.'
                ));
                return;
            }
            const release = beginProjectOperation(this.props.vm);
            this.setState({projectFetchError: null});
            let handedOff = false;
            let rollback;
            if (hasOpenProject(this.props.vm)) {
                try {
                    const project = getRememberedPlatformProjectState();
                    const previousScratchOrigin = getScratchOrigin();
                    const restore = await prepareProjectReplacement(this.props.vm, 'Before switching projects');
                    const previousProjectId = this.previousProjectId;
                    const frame = opensInFrame(this.props.vm) ? lockedEditor(this.props.vm) : null;
                    const generation = frame?.getState().generation;
                    rollback = async ({abort = true, error = null} = {}) => {
                        await restore({restoreCode: !frame || frame.getState().generation !== generation});
                        rememberPlatformProject(project, {resetSaveBase: true});
                        rememberScratchOrigin(previousScratchOrigin);
                        setRemoteProjectHistory(project);
                        if (!abort) return;
                        this.props.onAbortProjectSwitch(previousProjectId);
                        if (error && !error.declined) this.props.onShowProjectSwitchError(error);
                    };
                } catch (error) {
                    release();
                    this.abandonProjectSwitch(error);
                    return;
                }
            }
            const fetchGeneration = ++this.fetchGeneration;
            // Stop scripts while fetching, but keep the current project intact until replacement data exists.
            this.props.vm.quit();
            markProjectHistoryLoading();

            const isInitialFetch = !this.hasFetchedProject;
            if (!isInitialFetch && getIsFetchingWithoutId(loadingState)) {
                clearProjectSourceFromUrl();
            }

            let assetPromise;
            const searchParams = typeof URLSearchParams === 'undefined' ?
                null :
                new URLSearchParams(location.search);
            const student = isStudentSession();
            const lockedPlayer = student && this.props.isEmbedded && isLockedPage();
            const pageChoseProject = lockedPlayer && hasBridge();
            const cloneUrl = !student && searchParams && searchParams.get('clone');
            const platformProject = searchParams && searchParams.get('platform_project');
            const hashMatch = typeof location === 'undefined' ?
                null :
                location.hash.match(/^#mw-([\w-]+)/);
            const hashProjectId = hashMatch && hashMatch[1];
            const mistwarpAssets = (!student || pageChoseProject) && searchParams && searchParams.get('mw_assets');
            const mirrorParam = mistwarpAssets && searchParams.get('mw_assets_mirror');
            const assetsMirror = mirrorParam && isHttpUrl(mirrorParam) ? mirrorParam : null;
            if (!opensInFrame(this.props.vm) && mistwarpAssets && isHttpUrl(mistwarpAssets)) {
                storage.addMistWarpAssetStore(mistwarpAssets, assetsMirror);
                const playerSounds = this.props.isEmbedded && searchParams.get('mw_sounds');
                if (playerSounds) storage.setPlayerSounds(playerSoundsFromParam(playerSounds));
            }
            let projectUrl = searchParams && searchParams.get('project_url');
            if (student && !pageChoseProject && !isGallerySampleUrl(projectUrl)) projectUrl = null;
            let sourceProvidesHistory = false;
            let scratchOrigin = null;
            let openedFrom = null;
            if (lockedGuest() && !isExtensionPreview()) {
                assetPromise = lockedGuest().project.then(({project, title, assets, assetData}) => {
                    if (assets) storage.addMistWarpAssetStore(assets.base, assets.mirror);
                    if (assetData) {
                        storage.addHelper({
                            load: (type, id, format) => {
                                const data = assetData[`${id}.${format}`];
                                return data ?
                                    Promise.resolve(storage.createAsset(type, format, new Uint8Array(data), id)) :
                                    null;
                            }
                        }, 50);
                    }
                    approveSize(project);
                    return {data: project, title, historyPrepared: true};
                });
            } else if (hashProjectId || platformProject) {
                sourceProvidesHistory = true;
                const id = hashProjectId || platformProject;
                const source = this.props.isEmbedded && platformProject && !hashProjectId && projectUrl ? {
                    id,
                    projectJsonUrl: projectUrl,
                    assetsBase: mistwarpAssets,
                    assetsMirrorBase: assetsMirror
                } : null;
                assetPromise = lockedPlayer && !source ?
                    getMistWarpProject(id).then(({project}) => loadPlatformProject(id, project)) :
                    loadPlatformProject(id, source);
            } else if (cloneUrl) {
                sourceProvidesHistory = true;
                openedFrom = `clone:${cloneUrl}`;
                assetPromise = withHistoryWorkspace(async () => {
                    if (fetchGeneration !== this.fetchGeneration) return null;
                    rememberPlatformProject(null);
                    setRemoteProjectHistory(null);
                    const projectAsset = await cloneProjectFromRepo(cloneUrl);
                    return fetchGeneration === this.fetchGeneration ?
                        {...projectAsset, historyPrepared: true} :
                        null;
                });
            } else if (projectUrl) {
                if (
                    !projectUrl.startsWith('http:') &&
                    !projectUrl.startsWith('https:') &&
                    !projectUrl.startsWith('data:')
                ) {
                    projectUrl = `https://${projectUrl}`;
                }
                const jsonUrl = projectUrl;
                openedFrom = `link:${jsonUrl}`;
                assetPromise = (hasBridge() ? bridgeFetch(jsonUrl) : fetchArrayBuffer(jsonUrl))
                    .then(async buffer => {
                        await confirmProjectSize(buffer);
                        if (!(await isMwpArchive(buffer))) {
                            return {data: buffer, linkStores: {base: mistwarpAssets, mirror: assetsMirror}};
                        }
                        return withHistoryWorkspace(async () => {
                            if (fetchGeneration !== this.fetchGeneration) return null;
                            rememberPlatformProject(null);
                            setRemoteProjectHistory(null);
                            const sb3 = await buildSb3FromCurrentRepo(await importMwp(buffer));
                            const data = await sb3.arrayBuffer();
                            passApproval(buffer, data);
                            return fetchGeneration === this.fetchGeneration ?
                                {data, historyPrepared: true} :
                                null;
                        });
                    });
            } else if (isInitialFetch && searchParams && searchParams.has('restore')) {
                const id = Number(searchParams.get('restore'));
                openedFrom = `backup:${id}`;
                assetPromise = Number.isSafeInteger(id) && id > 0 ?
                    RestorePointAPI.exportRestorePoint(id)
                        .then(async ({blob, title}) => ({data: await blob.arrayBuffer(), title})) :
                    Promise.reject(new Error('This device backup is not available. Open Device backups from File.'));
            } else if (isInitialFetch && searchParams && searchParams.has('starter')) {
                const starter = getStarter(searchParams.get('starter'));
                openedFrom = starter ? `starter:${starter.id}` : null;
                assetPromise = starter ? Promise.resolve({
                    data: JSON.stringify(createStarterProject(starter.id, this.props.intl.formatMessage)),
                    title: starter.title
                }) : Promise.reject(new Error('This starter is not available. Choose a starter from the homepage.'));
            } else if (student && String(projectId) !== String(defaultProjectId)) {
                assetPromise = Promise.reject(new Error('Scratch projects are not available for class accounts.'));
            } else {
                if (/^\d+$/.test(String(projectId)) && String(projectId) !== String(defaultProjectId)) {
                    scratchOrigin = String(projectId);
                }
                const untitled = scratchOrigin ? this.props.intl.formatMessage(defaultProjectTitleMessage) : null;
                openedFrom = String(projectId) === String(defaultProjectId) ? 'unsaved' : `project:${projectId}`;
                assetPromise = findScratchProject(String(projectId))
                    .then(async ({token, ...scratch}) => {
                        storage.setProjectToken(token);
                        const asset = await storage.load(
                            storage.AssetType.Project, projectId, storage.DataFormat.JSON
                        );
                        const hasDetails = scratch.author || scratch.instructions || scratch.credits;
                        return asset && {
                            data: asset.data,
                            title: scratch.title || untitled,
                            scratchDetails: hasDetails ? {...scratch, projectId: String(projectId)} : null
                        };
                    });
            }

            let downloadFailed = false;
            return assetPromise
                .catch(error => {
                    downloadFailed = true;
                    throw error;
                })
                .then(async projectAsset => {
                    if (fetchGeneration !== this.fetchGeneration) return;
                    if (projectAsset) {
                        const hasStores = projectAsset.platformProject || projectAsset.linkStores;
                        const resources = opensInFrame(this.props.vm) && hasStores ?
                            await resourcesForProject(projectAsset) : null;
                        if (fetchGeneration !== this.fetchGeneration) return;
                        if (!projectAsset.historyPrepared) {
                            const startEmpty = isInitialFetch && !rollback && opensInFrame(this.props.vm);
                            const historyReady = await withHistoryWorkspace(async () => {
                                if (fetchGeneration !== this.fetchGeneration) return false;
                                if (projectAsset.platformProject) {
                                    const project = projectAsset.platformProject;
                                    if (!resources && project.assetsBase && isHttpUrl(project.assetsBase)) {
                                        const mirror = project.assetsMirrorBase && isHttpUrl(project.assetsMirrorBase) ?
                                            project.assetsMirrorBase :
                                            null;
                                        storage.addMistWarpAssetStore(project.assetsBase, mirror);
                                        if (this.props.isEmbedded && project.playerSounds) {
                                            storage.setPlayerSounds(readPlayerSounds(project.playerSounds));
                                        }
                                    }
                                    rememberPlatformProject(project, {resetSaveBase: true});
                                    await deleteRepo({startEmpty});
                                    projectSession(this.props.vm).historyHydration = null;
                                    setRemoteProjectHistory(project);
                                } else if (!sourceProvidesHistory) {
                                    rememberPlatformProject(null);
                                    setRemoteProjectHistory(null);
                                    await deleteRepo({startEmpty});
                                }
                                return fetchGeneration === this.fetchGeneration;
                            });
                            if (!historyReady || fetchGeneration !== this.fetchGeneration) return;
                        }
                        fetchInitiatedLoad = true;
                        if (projectAsset.title) {
                            this.props.onSetProjectTitle(projectAsset.title);
                        }
                        if (projectAsset.scratchDetails) {
                            this.props.onSetScratchDetails(projectAsset.scratchDetails);
                        }
                        rememberScratchOrigin(scratchOrigin);
                        projectSession(this.props.vm).openedFrom = openedFrom;
                        handedOff = true;
                        this.hasFetchedProject = true;
                        setLoadHandoff(this.props.vm, {
                            resources,
                            prepareHistory: lockedGuest() ? null :
                                () => preloadProjectHistory(this.props.vm, {force: true}),
                            release,
                            rollback
                        });
                        this.props.onFetchedProjectData(projectAsset.data, loadingState);
                    } else {
                        // Treat failure to load as an error
                        // Throw to be caught by catch later on
                        throw new Error('Could not find project');
                    }
                })
                .catch(async err => {
                    log.error(err);
                    if (takeLoadHandoff(this.props.vm).release) handedOff = false;
                    // Download failures keep the retry screen; anything else
                    // goes back to the previous project once it is restored.
                    let restored = false;
                    if (rollback) {
                        restored = await rollback({abort: !downloadFailed, error: downloadFailed ? null : err})
                            .then(() => true, rollbackError => {
                                log.error('Could not restore the previous project:', rollbackError);
                                return false;
                            });
                    }
                    if (fetchGeneration !== this.fetchGeneration) return;
                    if (downloadFailed) {
                        this.handleRetryProjectFetch = () => this.fetchProject(projectId, loadingState);
                        this.setState({projectFetchError: err});
                    } else if (!restored) {
                        this.props.onError(err);
                    }
                })
                .finally(() => {
                    if (!handedOff) release();
                });
        }
        render () {
            const {
                /* eslint-disable no-unused-vars */
                assetHost,
                intl,
                isLoadingProject: isLoadingProjectProp,
                loadingState,
                onAbortProjectSwitch,
                onActivateTab,
                onError: onErrorProp,
                onFetchedProjectData: onFetchedProjectDataProp,
                onProjectUnchanged,
                onSetScratchDetails,
                onShowProjectSwitchError,
                projectHost,
                projectId,
                reduxProjectId,
                setProjectId: setProjectIdProp,
                /* eslint-enable no-unused-vars */
                isFetchingWithId: isFetchingWithIdProp,
                ...componentProps
            } = this.props;
            return (
                <WrappedComponent
                    fetchingProject={isFetchingWithIdProp}
                    {...componentProps}
                    projectFetchError={this.state.projectFetchError}
                    onRetryProjectFetch={this.handleRetryProjectFetch}
                />
            );
        }
    }
    ProjectFetcherComponent.propTypes = {
        assetHost: PropTypes.string,
        canSave: PropTypes.bool,
        intl: intlShape.isRequired,
        isCreatingNew: PropTypes.bool,
        isEmbedded: PropTypes.bool,
        isFetchingWithId: PropTypes.bool,
        isLoadingProject: PropTypes.bool,
        isShowingProject: PropTypes.bool,
        loadingState: PropTypes.oneOf(LoadingStates),
        onActivateTab: PropTypes.func,
        onError: PropTypes.func,
        onFetchedProjectData: PropTypes.func,
        onProjectUnchanged: PropTypes.func,
        onAbortProjectSwitch: PropTypes.func,
        onSetProjectTitle: PropTypes.func,
        onSetScratchDetails: PropTypes.func,
        onShowProjectSwitchError: PropTypes.func,
        projectHost: PropTypes.string,
        projectToken: PropTypes.string,
        projectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        reduxProjectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        setProjectId: PropTypes.func,
        vm: PropTypes.instanceOf(VM)
    };
    ProjectFetcherComponent.defaultProps = {
        assetHost: 'https://assets.scratch.mit.edu',
        projectHost: 'https://projects.scratch.mit.edu'
    };

    const mapStateToProps = state => ({
        isCreatingNew: getIsCreatingNew(state.scratchGui.projectState.loadingState),
        isEmbedded: state.scratchGui.mode.isEmbedded,
        isFetchingWithId: getIsFetchingWithId(state.scratchGui.projectState.loadingState),
        isLoadingProject: getIsLoading(state.scratchGui.projectState.loadingState),
        isShowingProject: getIsShowingProject(state.scratchGui.projectState.loadingState),
        loadingState: state.scratchGui.projectState.loadingState,
        reduxProjectId: state.scratchGui.projectState.projectId,
        vm: state.scratchGui.vm
    });
    const mapDispatchToProps = dispatch => ({
        onAbortProjectSwitch: previousProjectId => dispatch(abortProjectSwitch(previousProjectId)),
        onActivateTab: tab => dispatch(activateTab(tab)),
        onError: error => dispatch(projectError(error)),
        onShowProjectSwitchError: error => dispatch(openSimpleDialog({
            type: 'alert',
            title: 'Could not open the project',
            message: `${error && error.message ? error.message : error} Your previous project was restored.`
        })),
        onFetchedProjectData: (projectData, loadingState) =>
            dispatch(onFetchedProjectData(projectData, loadingState)),
        setProjectId: projectId => dispatch(setProjectId(projectId)),
        onProjectUnchanged: () => dispatch(setProjectUnchanged()),
        onSetProjectTitle: title => dispatch(setProjectTitle(title)),
        onSetScratchDetails: details => dispatch(setScratchDetails(details))
    });
    // Allow incoming props to override redux-provided props. Used to mock in tests.
    const mergeProps = (stateProps, dispatchProps, ownProps) => Object.assign(
        {}, stateProps, dispatchProps, ownProps
    );
    return injectIntl(connect(
        mapStateToProps,
        mapDispatchToProps,
        mergeProps
    )(ProjectFetcherComponent));
};

export {
    ProjectFetcherHOC as default
};
