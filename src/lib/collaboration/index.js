import md5 from 'js-md5';
import {withProjectReplacement} from '../project-replacement.js';
import {detachWorkspace} from '../workspace-state.js';
import {confirmProjectSize, passApproval} from '../../modules/project-file';
import {leaveProjectSource} from '../../modules/project-session';
import {getActiveWorkspace, getScratchBlocks, onActiveWorkspace} from '../../modules/blocks-registry';
import {local as localStore} from '../../modules/storage';
import {
    adoptBase, baseTargets, captureBase, FrameSession, localAsset, PageRelay, Session, VmBridge, WorkspaceView,
    frameBase, zipBase, NO_EXTENSION_URL
} from '../../modules/collab-client';
import {PROJECT_CODE, extensionAccess} from '../../modules/extension-access';
import {createFrameGuest, createFrameHost} from '../../modules/frame-link';
import {loadSession, refreshSession} from '../community/api.js';
import Emitter from './emitter.js';
import PresenceChannel from './presence.js';
import PresenterFollow from './presenter-follow.js';
import CursorOverlay from './cursor-overlay.js';
import {avatarForCollabUser} from './avatar.js';
import log from '../utils/log.js';
import {isStudentSession} from '../rotur/student-flag.js';
import {canLockEditor, lockedEditor, opensInFrame} from '../locked-editor.js';
import {isReviewedExtensionUrl} from '../trusted-extension.js';

const SERVER = process.env.MW_COLLAB_SERVER || 'https://collab.mistwarp.org';
const OWNER_KEY = 'mw:collab-owner';
const MAX_OWNED_ROOMS = 20;
const EDIT_ERROR_REPEAT_MS = 4000;
const SKIPPED_NOTICE_MS = 1000;
const ACTIVITY_MS = 5000;
const ASSET_TOO_LARGE = 'A costume or sound is too large to share, so other people cannot see it.';
const FRAME_LINK = 'mw:live-session';

const EDIT_REFUSED = {
    tooLarge: 'That change is too large to share, so it was taken back.',
    watching: 'You are watching this session, so your changes were not kept. Ask the host to let you edit.',
    invalid: 'The live session could not accept your last change, so it was undone.'
};
const FRAME_PROBLEMS = {
    'edit-too-large': EDIT_REFUSED.tooLarge,
    'file-too-large': ASSET_TOO_LARGE,
    'read-only': EDIT_REFUSED.watching
};

const roomCodeError = () => {
    const error = new Error('Class accounts can only join live sessions for class projects.');
    error.collabCode = 'CLASSROOM_ROOM_CODE';
    return error;
};

const cancelledError = () => Object.assign(new Error('Collaboration connection cancelled'), {cancelled: true});

const randomKey = () => Array.from(window.crypto.getRandomValues(new Uint8Array(24)),
    byte => byte.toString(16).padStart(2, '0')).join('');

const ownerSecretFor = roomId => {
    const stored = localStore.readJSON(OWNER_KEY, []);
    const rooms = Array.isArray(stored) ? stored.filter(item => item && typeof item.secret === 'string') : [];
    const known = rooms.find(item => item.roomId === roomId);
    if (known) return known.secret;
    const secret = randomKey();
    localStore.writeJSON(OWNER_KEY, [...rooms, {roomId, secret}].slice(-MAX_OWNED_ROOMS));
    return secret;
};

const authorization = async () => {
    if (!loadSession()) await refreshSession();
    const token = loadSession();
    return token ? `Bearer ${token}` : null;
};

class CollabService extends Emitter {
    constructor () {
        super();
        this.vm = null;
        this.isConnected = false;
        this.isHost = false;
        this.isViewer = false;
        this.roomId = null;
        this.username = null;
        this.handle = null;
        this.scope = null;
        this._goBack = null;
        this._frames = new Set();
        this._relay = null;
        this._isFrameFollowing = false;
        this._activity = {targetId: null, tab: 0, assetIndex: 0};
        this._stopWatchingLoads = null;
        this._stopWatchingWorkspace = null;
        this._reset();
    }

    get hostUsername () {
        const session = this._session;
        const host = session && session.hostId ? session.users.get(session.hostId) : null;
        return host ? host.username : null;
    }

    _reset () {
        this._session = null;
        this._bridge = null;
        this._presence = null;
        this._presenceSession = null;
        this._follow = null;
        this._cursorOverlay = null;
        this._activityTimer = null;
        this._skippedTimer = null;
        this._skipped = new Set();
        this._baseAssets = new Map();
        this._frameBase = null;
        this._creatingFrame = null;
        this._frameReady = false;
        this._frameFiles = {ids: new Set(), size: 0};
        this._loads = Promise.resolve();
        this._loadToken = 0;
        this._ownLoads = 0;
        this._backedUp = false;
        this._role = null;
        this._privacy = 'private';
        this._invite = null;
    }

    init (vm) {
        if (this.vm && this._onEditError) this.vm.removeListener('EDIT_COMMAND_ERROR', this._onEditError);
        this.vm = vm;
        this._onEditError = error => this._reportEditError((error && error.message) || String(error));
        vm.on('EDIT_COMMAND_ERROR', this._onEditError);
    }

    _reportEditError (message) {
        const now = Date.now();
        if (message === this._lastEditError && now - this._lastEditErrorAt < EDIT_ERROR_REPEAT_MS) return;
        this._lastEditError = message;
        this._lastEditErrorAt = now;
        this.emit('edit-error', {error: message});
    }

    async connectToRoom (
        roomId, username, isHost = false, privacy = 'private', handle = null, scope = null, options = {}
    ) {
        if (!roomId) throw new Error('roomId is required to connect to a room');
        if (!this.vm) throw new Error('CollabService.init(vm) must be called first');
        if (!scope && isStudentSession()) throw roomCodeError();
        if (this._session) this.disconnect();

        this.roomId = roomId;
        this.username = handle || username || `User${Math.floor(Math.random() * 1000)}`;
        this.handle = handle || null;
        this.scope = scope;
        this.isHost = isHost;
        this.isViewer = Boolean(options.viewer) && !isHost;

        let create;
        if (isHost) {
            if (!opensInFrame(this.vm)) await this._leaveLockedEditor();
            const frame = opensInFrame(this.vm) && lockedEditor(this.vm);
            const generation = frame && frame.getState().generation;
            const captured = await this._readProject();
            if (this.roomId !== roomId || (frame && frame.getState().generation !== generation)) {
                this._returnToLockedEditor();
                throw cancelledError();
            }
            const {base, assets} = captured;
            if (frame) {
                this._frameBase = base;
                this._creatingFrame = generation;
            }
            this._baseAssets = assets;
            create = {base, privacy, inviteRole: options.inviteRole || 'watch'};
        }
        const session = this._createSession({create, invite: options.invite});
        try {
            const id = await session.start();
            if (this._session !== session) throw cancelledError();
            this.isConnected = true;
            this._watchProjectLoads();
            this._returnToLockedEditor();
            this.onEditingTargetChange();
            return id;
        } catch (error) {
            if (this._session === session) this._teardown();
            else if (error && typeof error === 'object') error.cancelled = true;
            throw error;
        }
    }

    async _leaveLockedEditor () {
        this._returnToLockedEditor();
        const goBack = await lockedEditor(this.vm).release();
        this._goBack = goBack;
    }

    _returnToLockedEditor () {
        if (this._goBack) this._goBack();
        this._goBack = null;
    }

    _createSession ({create, invite}) {
        const options = {
            server: SERVER,
            roomId: this.roomId,
            username: this.username,
            viewer: this.isViewer,
            authorization,
            rebuild: () => this._frameBase || this._captureBase(),
            localAsset: id => localAsset(this.vm, id) || this._baseAssets.get(id) || null,
            onAssetTooLarge: () => this._reportEditError(ASSET_TOO_LARGE)
        };
        if (this.handle) options.handle = this.handle;
        if (this.scope) options.scope = {projectId: String(this.scope.projectId), branch: this.scope.branch};
        if (invite) options.invite = invite;
        if (create) {
            options.create = create;
            options.ownerSecret = ownerSecretFor(this.roomId);
        }
        const session = new Session(options);
        if (opensInFrame(this.vm)) this._session = session;
        else this._connectEditor(session);
        if (create) this._resumeBridge();
        this._listen(session);
        return session;
    }

    _connectEditor (session) {
        this._session = session;
        const view = new WorkspaceView(this.vm, {workspace: getActiveWorkspace, blocks: getScratchBlocks});
        this._bridge = new VmBridge({
            vm: this.vm,
            session,
            view,
            isReadOnly: () => this._isReadOnly(session),
            loadExtension: (id, record) => this._loadExtension(id, record),
            onExtensionRemoved: id => this._forgetExtension(id)
        });
        this._setupPresence(session);
        this._attachWorkspace(getActiveWorkspace());
        this._stopWatchingWorkspace = onActiveWorkspace(workspace => this._attachWorkspace(workspace));
    }

    _suspendBridge () {
        this._frameReady = false;
        if (this._bridge) this._bridge.suspend();
    }

    _joinFrame () {
        if (this._frameReady && this._admitted && !this._relay) lockedEditor(this.vm).run('joinLive');
    }

    _resumeBridge (captured) {
        if (this._bridge) this._bridge.resume(captured);
        else {
            this._frameReady = true;
            this._joinFrame();
        }
        this.emit('bridge-ready');
    }

    async joinThroughPage (prepare) {
        const session = new FrameSession({
            link: options => createFrameGuest({name: FRAME_LINK, ...options}),
            localAsset: id => localAsset(this.vm, id)
        });
        const project = await session.join().catch(() => null);
        if (!project) return false;
        await prepare(await session.wantedExtensions());
        if (!session.isConnected) return false;
        const {vm} = this;
        this.username = null;
        this.isViewer = session.isViewer;
        this._connectEditor(session);
        session.on('room', () => this._frameRoomChanged());
        session.on('left', user => this._presenceSession.emit('user-left', user));
        session.on('presence', ({from, envelope}) => this._presenceSession.emit('presence', from, envelope));
        session.on('follow', () => this.followPresenter());
        session.on('ended', () => {
            this._teardown();
            this.emit('disconnected', {isQuiet: true});
        });
        if (!project.captured) adoptBase(vm, project, null);
        this._resumeBridge(project.captured);
        this.isConnected = true;
        this.emit('connected-to-host');
        this._frameRoomChanged();
        vm.emitTargetsUpdate(false);
        vm.emitWorkspaceUpdate();
        this._follow.targetShown();
        this.setActivity();
        if (!this._isReadOnly(session)) await prepare(await session.wantedExtensions());
        return true;
    }

    _frameRoomChanged () {
        const session = this._session;
        this._shareView(session.isHost);
        this.emit('users-updated', {users: this.getConnectedUsers()});
    }

    shareLatestEdits () {
        if (this._bridge) this._bridge.finish();
    }

    _isShared () {
        return Boolean(this._session && this._admitted &&
            (this._frameReady || (this._bridge && !this._bridge.isSuspended)));
    }

    async _shared () {
        while (this._session && this._admitted && !this._isShared()) {
            await new Promise(resolve => this.once('bridge-ready', resolve));
        }
        return this._isShared();
    }

    serveFrame (frame) {
        const editor = () => lockedEditor(this.vm);
        let relay = null;
        let joins = 0;
        const stop = () => {
            joins++;
            if (!relay) return;
            relay.close();
            if (this._relay === relay) this._relay = null;
            relay = null;
        };
        const link = createFrameHost({
            frame,
            name: FRAME_LINK,
            events: {
                edits: value => relay && relay.takeEdits(value),
                file: value => relay && relay.takeFile(value),
                following: value => relay && this._frameFollowed(value === true),
                presence: value => relay && !this.isViewer && relay.takePresence(value),
                resync: () => relay && relay.startOver()
            },
            handlers: {
                extensions: () => this._wantedExtensions(),
                file: id => (relay ? relay.file(id) : Promise.reject(new Error('The live session ended'))),
                join: async () => {
                    stop();
                    const join = joins;
                    const isShared = await this._shared();
                    if (join !== joins) throw new Error('This editor closed');
                    if (!isShared) return null;
                    if (this._creatingFrame !== null && this._creatingFrame !== editor().getState().generation) {
                        this.disconnect();
                        return null;
                    }
                    relay = this._createRelay(link);
                    this._relay = relay;
                    editor().setMirrored(true);
                    const captured = this._creatingFrame === null ? null : this._frameBase?.snapshot;
                    this._creatingFrame = null;
                    return captured ? {...relay.project, captured} : relay.project;
                }
            },
            onDisconnect: () => {
                const wasLive = relay !== null;
                stop();
                if (wasLive && !opensInFrame(this.vm)) editor().close();
            }
        });
        const end = () => {
            const wasLive = relay !== null;
            stop();
            if (!wasLive) return;
            editor().setMirrored(false);
            link.send('ended');
        };
        this._frames.add(end);
        let waiting = true;
        const watch = () => {
            if (!waiting || editor().getState().phase !== 'open') return;
            waiting = false;
            this._joinFrame();
        };
        const unsubscribe = opensInFrame(this.vm) ? editor().subscribe(watch) : null;
        if (unsubscribe) watch();
        return () => {
            if (unsubscribe) unsubscribe();
            this._frames.delete(end);
            stop();
            link.dispose();
        };
    }

    _wantedExtensions () {
        return extensionAccess(this.vm).withheld()
            .map(({url}) => url);
    }

    _createRelay (link) {
        this._isFrameFollowing = this.isViewer;
        return new PageRelay({
            session: this._session,
            canEdit: () => this._isShared() && !this._isReadOnly(this._session),
            isViewer: this.isViewer,
            keepFile: (id, bytes) => {
                if (!this._baseAssets.has(id)) this._baseAssets.set(id, bytes);
            },
            files: this._frameFiles,
            md5,
            onProblem: problem => this._reportEditError(FRAME_PROBLEMS[problem]),
            send: link.send,
            targets: () => (this._frameBase ? this._frameBase.targets : baseTargets(this.vm))
        });
    }

    _frameFollowed (isFollowing) {
        if (this._isFrameFollowing === isFollowing) return;
        this._isFrameFollowing = isFollowing;
        this.emit('follow-changed', isFollowing);
    }

    _isReadOnly (session) {
        return this.isViewer || (session.role || (this.isHost ? 'edit' : 'watch')) !== 'edit';
    }

    async _readProject () {
        if (!opensInFrame(this.vm)) return captureBase(this.vm);
        return frameBase(this.vm, await lockedEditor(this.vm).captureSession());
    }

    _captureBase () {
        const {base, assets} = captureBase(this.vm);
        this._baseAssets = assets;
        return base;
    }

    _provideAssets () {
        for (const [id, bytes] of this._baseAssets) this._session.assets.provide(id, bytes);
    }

    _listen (session) {
        session.on('admitted', ({created}) => {
            this.isConnected = true;
            if (created) this._provideAssets();
            if (created) this._refuseSharedCode();
            if (this._admitted) return;
            this._admitted = true;
            if (created) this._joinFrame();
            this.emit(created ? 'room-created' : 'join-approved', {roomId: this.roomId, hostId: session.hostId});
            this.emit('connected-to-host');
            this.onEditingTargetChange();
            if (created) this.emit('session-ready');
        });
        session.on('project', ({base, replaced}) => {
            if (replaced) this.emit('host-restarted');
            this._queueProject(base);
        });
        session.on('room', () => this._roomChanged());
        session.on('joined', user => {
            this.emit('user-joined', user);
            this.setActivity();
        });
        session.on('left', user => {
            this._presenceSession?.emit('user-left', user);
            this.emit('user-left', user);
            this._roomChanged();
        });
        session.on('presence', ({from, envelope}) => this._presenceSession?.emit('presence', from, envelope));
        session.on('request', ({id, username, handle}) => this.emit('join-request-received', {
            requesterId: id, requesterUsername: username, requesterHandle: handle || null
        }));
        session.on('request-cancelled', ({id}) => this.emit('join-request-cancelled', {requesterId: id}));
        session.on('waiting', () => this.emit('join-pending'));
        session.on('reconnecting', info => this.emit('reconnecting', info));
        session.on('reconnected', () => this.emit('reconnected'));
        session.on('edit-refused', ({reason}) => this._reportEditError(
            reason === 'too-large' ? EDIT_REFUSED.tooLarge : EDIT_REFUSED[reason]));
        session.on('connection-failed', error => {
            if (['BANNED', 'DENIED'].includes(error.collabCode)) {
                this.emit('join-denied', error.message === error.collabCode ? '' : error.message);
            } else {
                this.emit('connection-failed', {error: error.message, code: error.collabCode});
            }
            this.disconnect();
        });
        session.on('rebase-refused', () => {
            this.disconnect();
            this.emit('left-for-other-project');
        });
        session.on('kicked', () => {
            this.emit('kicked-from-room', {});
            this.disconnect();
        });
        session.on('ended', () => {
            this.emit('host-left');
            this.disconnect();
        });
    }

    _roomChanged () {
        const session = this._session;
        if (!session) return;
        const wasHost = this.isHost;
        this.isHost = session.isHost;
        this._shareView(this.isHost);
        if (this._privacy !== session.privacy) {
            this._privacy = session.privacy;
            this.emit('room-privacy-changed', session.privacy);
        }
        if (this._role !== session.role) {
            const first = this._role === null;
            this._role = session.role;
            if (!first) this.emit('role-changed', session.role);
        }
        const invite = `${session.inviteKey}:${session.inviteRole}`;
        if (this._invite !== invite) {
            this._invite = invite;
            this.emit('invite-changed');
        }
        if (wasHost !== this.isHost) this.emit('host-changed', {isHost: this.isHost, username: this.hostUsername});
        this.emit('users-updated', {users: this.getConnectedUsers()});
    }

    _shareView (isPresenting) {
        if (!this._follow) return;
        this._follow.shareView(isPresenting ?
            this.getConnectedUsers().filter(user => user.role === 'watch').length : 0);
    }

    _setupPresence (session) {
        const relay = new Emitter();
        Object.defineProperties(relay, {
            id: {get: () => session.id},
            users: {get: () => session.users}
        });
        relay.submitLocalPresence = ({type, payload}) => {
            if (!this._relay) session.sharePresence(type, payload);
        };
        this._presenceSession = relay;
        this._presence = new PresenceChannel({session: relay, silent: this.isViewer});
        this._activityTimer = setInterval(() => this.setActivity(), ACTIVITY_MS);
        this._follow = new PresenterFollow({
            vm: this.vm,
            presence: this._presence,
            getHostId: () => session.hostId,
            watching: this.isViewer,
            onFollowChanged: following => {
                if (this._relay) return;
                if (session.shareFollowing) session.shareFollowing(following);
                this.emit('follow-changed', following);
            },
            onActivity: activity => this.emit('presenter-activity', activity)
        });
        this._cursorOverlay = new CursorOverlay({
            vm: this.vm,
            presence: this._presence,
            getUsername: userId => (session.users.get(userId) || {username: ''}).username,
            getAvatarUrl: userId => avatarForCollabUser(session.users.get(userId))
        });
        this._presence.on('editing-changed', (userId, activity) => {
            const user = session.users.get(userId);
            this.emit('presence-editing-changed', {
                userId,
                username: user ? user.username : '',
                handle: user ? user.handle || null : null,
                activity
            });
        });
    }

    async _loadExtension (id, {url}) {
        const manager = this.vm.extensionManager;
        const builtin = manager.isBuiltinExtension(id);
        const skip = details => {
            if (!builtin) manager.recordUnloadedExtension(id, url || NO_EXTENSION_URL, details);
            if (canLockEditor()) return false;
            this._skipped.add(id);
            clearTimeout(this._skippedTimer);
            this._skippedTimer = setTimeout(() => {
                this.emit('extensions-skipped', {ids: Array.from(this._skipped)});
                this._skipped.clear();
            }, SKIPPED_NOTICE_MS);
            return false;
        };
        if (!builtin && (!url || manager.isBuiltinExtension(url) ||
            (isStudentSession() && !isReviewedExtensionUrl(url)))) return skip({denied: true});
        try {
            const checked = builtin ? (id === 'patching' ? 'builtin:patching' : null) : url;
            if (checked && this.vm.securityManager &&
                !(await this.vm.securityManager.canLoadExtensionFromProject(checked))) return skip({denied: true});
            await this.vm.editingCommands.extensions.loadExtensionURL(builtin ? id : url);
            return true;
        } catch (error) {
            log.warn(`Could not load extension ${id} for collaboration`, error);
            return skip({error});
        }
    }

    _forgetExtension (id) {
        const manager = this.vm.extensionManager;
        const url = id === 'patching' ? PROJECT_CODE : manager.getExtensionURLs()[id];
        if (manager.isExtensionUnloaded(id)) manager.forgetProjectExtension(id);
        if (url) extensionAccess(this.vm).release(url);
    }

    async _refuseSharedCode () {
        if (opensInFrame(this.vm)) return;
        const manager = this.vm.extensionManager;
        try {
            await this.vm.checkIncomingCode(manager._loadedExtensions.keys());
        } catch (error) {
            log.warn('Could not check the extensions of the live project', error);
        }
        manager.setProjectCodeAllowed(false);
    }

    _queueProject (base) {
        const session = this._session;
        const token = ++this._loadToken;
        const active = () => this._session === session && this._loadToken === token;
        this._suspendBridge();
        this.emit('project-sync-download-start', {});
        this._loads = this._loads.then(() => (active() ? this._loadProject(base, active) : null)).catch(error => {
            if (error.declined ? this._session !== session : !active()) return;
            if (!error.declined) log.error('The live project could not be loaded', error);
            this.emit('project-sync-download-error', {error, willRetry: false});
            if (error.declined) {
                this.disconnect();
                return;
            }
            this.emit('connection-failed', {error: error.message, code: 'SNAPSHOT_FAILED'});
            this.disconnect();
        });
    }

    async _loadProject (base, active) {
        const {vm, scope} = this;
        const files = await this._session.assets.downloadAll(Object.values(base.files), (loaded, total) => {
            if (active()) {
                this.emit('project-sync-download-progress', {
                    loaded, total, progress: Math.round((loaded / Math.max(1, total)) * 100)
                });
            }
        });
        if (!active()) return;
        this.emit('project-sync-download-complete');
        this.emit('project-sync-apply-start');
        this._baseAssets = files;
        if (opensInFrame(vm)) {
            this._frameBase = base;
            this._creatingFrame = null;
        }
        const editing = vm.editingTarget ? vm.editingTarget.id : null;
        const session = this._session;
        const input = await zipBase(vm, base, files);
        if (!active()) return;
        passApproval(session, input);
        await confirmProjectSize(input);
        passApproval(input, session);
        if (!active()) return;
        this._ownLoads++;
        try {
            const load = () => {
                if (!scope) leaveProjectSource(vm);
                return vm.loadProject(input, {
                    mwPreserveProjectSource: true,
                    skipGitImport: true,
                    editSessionActive: active,
                    ...(scope && {mwSavedProject: String(scope.projectId)})
                });
            };
            if (this._backedUp) {
                await load();
            } else {
                await withProjectReplacement(vm, 'Before live synchronization', load);
                this._backedUp = true;
            }
            if (!active()) return;
            if (!scope) detachWorkspace(vm);
            if (!opensInFrame(vm)) adoptBase(vm, base, editing);
            await this._refuseSharedCode();
            if (!active()) return;
            this._resumeBridge();
            if (!opensInFrame(vm)) {
                vm.emitTargetsUpdate(false);
                vm.emitWorkspaceUpdate();
            }
        } finally {
            this._ownLoads--;
            if (this._session) this.emit('project-sync-apply-complete');
        }
        this._follow?.targetShown();
        this.emit('session-ready');
        this.setActivity();
    }

    _watchProjectLoads () {
        if (this._stopWatchingLoads) return;
        this._stopWatchingLoads = this.vm.addLoadProjectInterceptor((input, options, next) => (
            this._ownLoads > 0 || !this.isConnected ? next() : this._onOtherProjectLoad(next)
        ));
    }

    async _onOtherProjectLoad (load) {
        if (!this.isHost) {
            this.disconnect();
            this.emit('left-for-other-project');
            return load();
        }
        const session = this._session;
        const direct = opensInFrame(this.vm);
        const current = () => (direct ?
            lockedEditor(this.vm).getState().generation : this.vm.runtime.getTargetForStage());
        const stage = current();
        this._suspendBridge();
        try {
            return await load();
        } finally {
            await this._refuseSharedCode();
            if (this._session === session) {
                if (current() !== stage) {
                    if (direct) {
                        try {
                            const {base, assets} = await this._readProject();
                            if (this._session === session) {
                                this._baseAssets = assets;
                                this._frameBase = base;
                                this._creatingFrame = lockedEditor(this.vm).getState().generation;
                                session.replaceProject(base);
                            }
                        } catch (error) {
                            if (this._session === session) this.disconnect();
                            this._reportEditError(error.message);
                        }
                    } else {
                        session.replaceProject(this._captureBase());
                    }
                    if (this._session === session) this._provideAssets();
                }
                if (this._session === session) this._resumeBridge();
            }
        }
    }

    disconnect () {
        const wasConnected = this.isConnected;
        this._teardown();
        if (wasConnected) this.emit('disconnected');
    }

    _teardown () {
        this.isConnected = false;
        for (const end of this._frames) end();
        this._relay = null;
        if (this._admitted) queueMicrotask(() => lockedEditor(this.vm).restart(this._wantedExtensions()));
        this._returnToLockedEditor();
        const wasViewer = this.isViewer;
        this.isViewer = false;
        this.isHost = false;
        this.scope = null;
        this.roomId = null;
        this._admitted = false;
        if (this._stopWatchingLoads) this._stopWatchingLoads();
        this._stopWatchingLoads = null;
        if (this._stopWatchingWorkspace) this._stopWatchingWorkspace();
        this._stopWatchingWorkspace = null;
        clearInterval(this._activityTimer);
        clearTimeout(this._skippedTimer);
        const {_bridge: bridge, _session: session, _follow: follow} = this;
        const {_cursorOverlay: overlay, _presence: presence} = this;
        this._reset();
        if (bridge) bridge.close();
        if (follow) follow.destroy();
        if (overlay) overlay.destroy();
        if (presence) presence.destroy();
        if (session) session.leave();
        this.emit('bridge-ready');
        if (wasViewer) this.emit('follow-changed', false);
    }

    _attachWorkspace (workspace) {
        if (!workspace) {
            this._cursorOverlay.detach();
            this._follow.detach();
            return;
        }
        if (typeof workspace._mwEditingTargetId === 'undefined') {
            workspace._mwEditingTargetId = this.vm.editingTarget ? this.vm.editingTarget.id : null;
        }
        this._cursorOverlay.attach(workspace);
        this._follow.attach(workspace);
    }

    isFollowingPresenter () {
        return this._relay ? this._isFrameFollowing : Boolean(this._follow && this._follow.following);
    }

    followPresenter () {
        if (this._relay) this._relay.follow();
        else if (this._follow) this._follow.follow();
    }

    onPresenterTargetShown () {
        if (this._follow) this._follow.targetShown();
    }

    flushProcedureBlocks () {
        const {_bridge: bridge, vm} = this;
        const workspace = getActiveWorkspace();
        const blocks = getScratchBlocks();
        if (!bridge || bridge.isSuspended || !workspace || !blocks || !vm.editingTarget) return;
        for (const block of workspace.getAllBlocks(false)) {
            if (block.type !== 'procedures_definition' || vm.editingTarget.blocks.getBlock(block.id)) continue;
            vm.blockListener({type: 'create', blockId: block.id, xml: blocks.Xml.blockToDom(block)});
        }
    }

    setActivity (partial) {
        const target = this.vm && this.vm.editingTarget;
        const next = {...this._activity, targetId: target ? target.id : null, ...partial};
        if (partial && typeof partial.tab === 'number' && partial.tab !== this._activity.tab) {
            next.assetIndex = typeof partial.assetIndex === 'number' ? partial.assetIndex : 0;
        }
        this._activity = next;
        if (this._presence && this.isConnected) this._presence.sendActivity(next);
    }

    onEditingTargetChange () {
        this.setActivity({assetIndex: 0});
    }

    getCurrentUserId () {
        return this._session ? this._session.id : null;
    }

    isConnectedToHostPeer () {
        return Boolean(this.isConnected && this._session && this._session.isConnected);
    }

    getConnectedUsers () {
        return this._session ? Array.from(this._session.users.values()) : [];
    }

    getMaxMembers () {
        return this._session ? this._session.maxMembers : null;
    }

    getMyRole () {
        if (!this._session) return null;
        return this._session.role || (this.isHost ? 'edit' : null);
    }

    getInviteLink () {
        const key = this.isHost && this._session ? this._session.inviteKey : null;
        if (!key) return null;
        const url = new URL(window.location.href);
        url.search = '';
        url.hash = '';
        url.searchParams.set('room', this.roomId);
        url.searchParams.set('invite', key);
        return url.toString();
    }

    getInviteRole () {
        return this.isHost && this._session ? this._session.inviteRole : null;
    }

    getRoomPrivacy () {
        return this._session ? this._session.privacy : 'public';
    }

    getPendingJoinRequests () {
        return this.isHost && this._session ? Array.from(this._session.requests.values()) : [];
    }

    _hostCommand (message) {
        if (!this.isHost || !this._session) return false;
        this._session.command(message);
        return true;
    }

    setInviteRole (role) {
        if (!this._hostCommand({type: 'invite', role})) throw new Error('Only the host can change the invite link');
    }

    setUserRole (id, role) {
        return this._hostCommand({type: 'role', id, role});
    }

    kickUser (id) {
        this._hostCommand({type: 'kick', id});
    }

    approveJoinRequest (id, role = 'edit') {
        this._forgetRequest(id);
        return this._hostCommand({type: 'approve', id, role});
    }

    denyJoinRequest (id, reason) {
        this._forgetRequest(id);
        this._hostCommand({type: 'deny', id, ...(reason ? {reason} : {})});
    }

    _forgetRequest (id) {
        if (this._session) this._session.requests.delete(id);
    }

    changeRoomPrivacy (privacy) {
        if (!this._hostCommand({type: 'privacy', privacy})) throw new Error('Only the host can change room privacy');
    }

    endForEveryone () {
        this._hostCommand({type: 'end'});
    }

    cancelJoinRequest () {
        this.disconnect();
    }

    changeUsername (username) {
        this.username = username;
        if (this._session && this._session.rename) this._session.rename(username);
    }
}

let instance = null;

const CollabServiceModule = {
    getInstance () {
        if (!instance) instance = new CollabService();
        return instance;
    }
};

if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
    window.CollaborationService = CollabServiceModule;
}

export {CollabService};
export default CollabServiceModule;
