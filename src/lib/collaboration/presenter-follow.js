const POINTER_EVENTS = ['mousedown', 'touchstart', 'pointerdown'];
const EDITABLE = '.blocklyDraggable, .blocklyFlyout, .blocklyToolboxDiv, .blocklyBubbleCanvas';
const OWN_SCROLL_CHECK_MS = 250;
const SHARE_VIEW_MS = 100;
const SETTLE_MS = 800;

const readViewport = workspace => (workspace && typeof workspace.scrollX === 'number' ?
    {scrollX: workspace.scrollX, scrollY: workspace.scrollY, scale: workspace.scale} : null);

const sameViewport = (a, b) => Boolean(a && b) && Math.abs(a.scrollX - b.scrollX) < 1 &&
    Math.abs(a.scrollY - b.scrollY) < 1 && Math.abs(a.scale - b.scale) < 0.005;

class PresenterFollow {
    constructor ({vm, presence, getHostId, watching, onFollowChanged, onActivity}) {
        this.vm = vm;
        this.presence = presence;
        this.getHostId = getHostId;
        this.watching = watching;
        this.following = watching;
        this.onFollowChanged = onFollowChanged;
        this.onActivity = onActivity;
        this.workspace = null;
        this.locked = null;
        this.viewport = null;
        this.activity = null;
        this.applied = null;
        this.settleUntil = 0;
        this.lastShared = null;
        this.sharing = null;
        this.watchers = 0;
        this.onViewport = (userId, viewport) => {
            if (userId !== this.getHostId()) return;
            this.viewport = viewport;
            if (this.following) this.show();
        };
        this.onEditing = (userId, activity) => {
            if (userId !== this.getHostId() || !activity) return;
            this.activity = activity;
            if (this.following) this.onActivity(activity);
        };
        if (!watching) return;
        presence.on('viewport', this.onViewport);
        presence.on('editing-changed', this.onEditing);
        this.scrollTimer = setInterval(() => this.checkOwnScroll(), OWN_SCROLL_CHECK_MS);
    }

    attach (workspace) {
        this.workspace = workspace;
        if (!this.watching) return;
        this.lock(workspace);
        if (this.following) this.apply();
    }

    detach () {
        this.unlock();
        this.workspace = null;
    }

    destroy () {
        this.detach();
        clearInterval(this.scrollTimer);
        this.shareView(0);
        this.presence.off('viewport', this.onViewport);
        this.presence.off('editing-changed', this.onEditing);
    }

    lock (workspace) {
        if (!workspace || (this.locked && this.locked.workspace === workspace)) return;
        this.unlock();
        const previous = workspace.options ? workspace.options.readOnly : false;
        if (workspace.options) workspace.options.readOnly = true;
        const svg = workspace.getParentSvg && workspace.getParentSvg();
        const container = svg ? svg.parentNode : null;
        const block = event => {
            const target = event.target;
            if (!target || typeof target.closest !== 'function' || !target.closest(EDITABLE)) return;
            event.stopPropagation();
            event.preventDefault();
        };
        if (container) {
            for (const name of POINTER_EVENTS) {
                container.addEventListener(name, block, {capture: true, passive: false});
            }
        }
        this.locked = {workspace, previous, container, block};
    }

    unlock () {
        if (!this.locked) return;
        const {workspace, previous, container, block} = this.locked;
        this.locked = null;
        if (workspace.options) workspace.options.readOnly = Boolean(previous);
        if (!container) return;
        for (const name of POINTER_EVENTS) container.removeEventListener(name, block, {capture: true});
    }

    show () {
        const {targetId} = this.viewport || {};
        const target = this.vm.editingTarget;
        if (targetId && target && target.id !== targetId) this.onActivity({...this.activity, targetId});
        this.apply();
    }

    apply () {
        const {workspace, viewport} = this;
        const target = this.vm.editingTarget;
        if (!workspace || !viewport || !target) return;
        if (viewport.targetId && target.id !== viewport.targetId) return;
        if (!this.applied || this.applied.targetId !== target.id) this.settleUntil = Date.now() + SETTLE_MS;
        try {
            workspace.scale = viewport.scale;
            workspace.scrollX = viewport.scrollX;
            workspace.scrollY = viewport.scrollY;
            workspace.resize();
        } catch {
            return;
        }
        this.applied = {...readViewport(workspace), targetId: target.id};
    }

    checkOwnScroll () {
        if (!this.following) return;
        const target = this.vm.editingTarget;
        const current = readViewport(this.workspace);
        const isShown = this.applied && target && this.applied.targetId === target.id;
        if (isShown && (!current || sameViewport(current, this.applied))) return;
        if (!isShown || Date.now() < this.settleUntil) {
            this.apply();
            return;
        }
        this.following = false;
        this.onFollowChanged(false);
    }

    follow () {
        if (!this.watching) return;
        this.following = true;
        if (this.activity) this.onActivity(this.activity);
        this.show();
        this.onFollowChanged(true);
    }

    targetShown () {
        this.applied = null;
        if (this.following) this.apply();
    }

    shareView (watchers) {
        if (watchers > this.watchers) this.lastShared = null;
        this.watchers = watchers;
        const wanted = watchers > 0;
        if (wanted === (this.sharing !== null)) return;
        clearInterval(this.sharing);
        this.sharing = null;
        this.lastShared = null;
        if (wanted) this.sharing = setInterval(() => this.share(), SHARE_VIEW_MS);
    }

    share () {
        const current = readViewport(this.workspace);
        const target = this.vm.editingTarget;
        const targetId = target ? target.id : null;
        if (!current || (sameViewport(current, this.lastShared) && this.lastShared.targetId === targetId)) return;
        this.lastShared = {...current, targetId};
        this.presence.sendViewport({...current, ...(target ? {targetId} : {})});
    }
}

export default PresenterFollow;
