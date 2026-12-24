import Emitter from './emitter.js';

const PRESENCE = {
    CURSOR: 'cursor',
    CURSOR_LEAVE: 'cursor-leave',
    CURSOR_CHAT: 'cursor-chat',
    EDITING_TARGET: 'editing-target',
    VIEWPORT: 'viewport'
};

const CURSOR_MIN_INTERVAL_MS = 50; // 20Hz
const VIEWPORT_MIN_INTERVAL_MS = 100;

const isFiniteNumber = value => typeof value === 'number' && Number.isFinite(value);
const isOptionalText = value => value === null || typeof value === 'undefined' || typeof value === 'string';

const CHECKS = {
    [PRESENCE.CURSOR]: ({x, y, targetId}) => isFiniteNumber(x) && isFiniteNumber(y) && isOptionalText(targetId),
    [PRESENCE.CURSOR_LEAVE]: () => true,
    [PRESENCE.CURSOR_CHAT]: ({text}) => isOptionalText(text),
    [PRESENCE.EDITING_TARGET]: ({targetId}) => isOptionalText(targetId),
    [PRESENCE.VIEWPORT]: ({scrollX, scrollY, scale, targetId}) => (
        isFiniteNumber(scrollX) && isFiniteNumber(scrollY) && isFiniteNumber(scale) &&
        scale >= 0.05 && scale <= 20 && isOptionalText(targetId)
    )
};

const isSound = ({type, payload}) => Object.hasOwn(CHECKS, type) && Boolean(payload) && CHECKS[type](payload);

const sameActivity = (a, b) => (
    a === b ||
    Boolean(a && b && a.targetId === b.targetId && a.tab === b.tab && a.assetIndex === b.assetIndex)
);

class PresenceChannel extends Emitter {
    constructor ({session, silent = false}) {
        super();
        this.session = session;
        this.silent = silent;
        this.activities = new Map(); // userId -> {targetId, tab, assetIndex}

        this._lastCursorSentAt = 0;
        this._pendingCursor = null;
        this._cursorTimer = null;
        this._lastViewportSentAt = 0;
        this._pendingViewport = null;
        this._viewportTimer = null;

        this._onPresence = (userId, envelope) => {
            if (!userId || userId === this.session.id || !isSound(envelope)) return;
            const payload = envelope.payload;
            switch (envelope.type) {
            case PRESENCE.CURSOR:
                this.emit('cursor-move', userId, payload);
                break;
            case PRESENCE.CURSOR_LEAVE:
                this.emit('cursor-leave', userId);
                break;
            case PRESENCE.CURSOR_CHAT:
                this.emit('cursor-chat', userId, payload.text || null);
                break;
            case PRESENCE.VIEWPORT:
                this.emit('viewport', userId, {
                    scrollX: payload.scrollX,
                    scrollY: payload.scrollY,
                    scale: payload.scale,
                    targetId: payload.targetId || null
                });
                break;
            case PRESENCE.EDITING_TARGET: {
                const previous = this.activities.get(userId) || null;
                const next = payload.targetId ? {
                    targetId: payload.targetId,
                    tab: payload.tab || 0,
                    assetIndex: payload.assetIndex || 0
                } : null;
                if (sameActivity(previous, next)) break;
                if (next === null) {
                    this.activities.delete(userId);
                } else {
                    this.activities.set(userId, next);
                }
                this.emit('editing-changed', userId, next, previous);
                break;
            }
            default:
                break;
            }
        };
        this._onUserLeft = user => {
            const previous = this.activities.get(user.id) || null;
            this.activities.delete(user.id);
            if (previous) this.emit('editing-changed', user.id, null, previous);
            this.emit('user-gone', user.id);
        };
        session.on('presence', this._onPresence);
        session.on('user-left', this._onUserLeft);
    }

    destroy () {
        this.session.off('presence', this._onPresence);
        this.session.off('user-left', this._onUserLeft);
        if (this._cursorTimer) {
            clearTimeout(this._cursorTimer);
            this._cursorTimer = null;
        }
        if (this._viewportTimer) {
            clearTimeout(this._viewportTimer);
            this._viewportTimer = null;
        }
        this.activities.clear();
        this.removeAllListeners();
    }

    getActivities () {
        return new Map(this.activities);
    }

    _send (type, payload) {
        if (this.silent) return;
        this.session.submitLocalPresence({type, payload});
    }

    sendViewport (payload) {
        const now = Date.now();
        const elapsed = now - this._lastViewportSentAt;
        if (elapsed >= VIEWPORT_MIN_INTERVAL_MS) {
            this._pendingViewport = null;
            if (this._viewportTimer) clearTimeout(this._viewportTimer);
            this._viewportTimer = null;
            this._lastViewportSentAt = now;
            this._send(PRESENCE.VIEWPORT, payload);
            return;
        }
        this._pendingViewport = payload;
        if (this._viewportTimer) return;
        this._viewportTimer = setTimeout(() => {
            this._viewportTimer = null;
            if (!this._pendingViewport) return;
            this._lastViewportSentAt = Date.now();
            this._send(PRESENCE.VIEWPORT, this._pendingViewport);
            this._pendingViewport = null;
        }, VIEWPORT_MIN_INTERVAL_MS - elapsed);
    }

    /**
     * Send our cursor position, rate limited to 20Hz with a trailing
     * update so the final position always lands.
     * @param {object} payload {x, y, targetId, isStage}.
     */
    sendCursor (payload) {
        const now = Date.now();
        const elapsed = now - this._lastCursorSentAt;
        const people = this.session.users ? this.session.users.size : 1;
        const interval = people > 16 ? 200 : people > 8 ? 100 : CURSOR_MIN_INTERVAL_MS;
        if (elapsed >= interval) {
            this._pendingCursor = null;
            if (this._cursorTimer) clearTimeout(this._cursorTimer);
            this._cursorTimer = null;
            this._lastCursorSentAt = now;
            this._send(PRESENCE.CURSOR, payload);
            return;
        }
        this._pendingCursor = payload;
        if (this._cursorTimer) return;
        this._cursorTimer = setTimeout(() => {
            this._cursorTimer = null;
            if (!this._pendingCursor) return;
            this._lastCursorSentAt = Date.now();
            this._send(PRESENCE.CURSOR, this._pendingCursor);
            this._pendingCursor = null;
        }, interval - elapsed);
    }

    sendCursorLeave () {
        this._pendingCursor = null;
        this._send(PRESENCE.CURSOR_LEAVE, {});
    }

    /**
     * Share (or clear, with null/empty) our cursor chat bubble.
     * @param {string|null} text Chat text.
     */
    sendCursorChat (text) {
        this._send(PRESENCE.CURSOR_CHAT, text ? {text: text.slice(0, 500)} : {});
    }

    /**
     * Announce where we are working (null targetId to clear).
     * @param {object} activity {targetId, tab, assetIndex}.
     */
    sendActivity (activity) {
        this._send(PRESENCE.EDITING_TARGET, activity && activity.targetId ? {
            targetId: activity.targetId,
            tab: activity.tab || 0,
            assetIndex: activity.assetIndex || 0
        } : {});
    }
}

export default PresenceChannel;
