/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import ReactDOM from 'react-dom';
import {connect} from 'react-redux';
import {defineMessages, injectIntl, intlShape} from 'react-intl';

import WindowManager from '../../addons/window-system/window-manager';
import {isSplitEditor} from '../../lib/account/origins.js';
import {getIdentity, subscribeIdentity} from '../../lib/account/bridge.js';
import * as identity from '../../lib/rotur/identity.js';
import {captureScript, renderScriptSvg} from '../../lib/originchats/script-image.js';
import {chatDragActive} from '../../lib/originchats/script-drag.js';
import {placeInViewport} from '../../lib/backpack/code-payload.js';
import {
    MAX_WIDTH,
    MIN_WIDTH,
    closeChat,
    getChatUi,
    setChatMode,
    setChatWidth,
    setFloatingBounds,
    subscribeChatUi
} from '../../lib/originchats/chat-ui.js';
import {openRoturLoginModal} from '../../reducers/modals.js';
import IsolatedPanel from '../gui/isolated-panel.jsx';
import {laterComponent} from '../../lib/lazy-with-retry.js';
import styles from './chat-pane.css';

const ChatPane = laterComponent(() => import('./chat-pane.jsx'));

const WINDOW_ID = 'mw-chat-window';
const DOCK_MIN_VIEWPORT = 1000;

const messages = defineMessages({
    windowTitle: {
        defaultMessage: 'Chat',
        description: 'Title of the floating chat window in the editor',
        id: 'mw.chat.windowTitle'
    },
    resize: {
        defaultMessage: 'Resize chat',
        description: 'Accessible label for the handle that resizes the docked chat pane',
        id: 'mw.chat.resize'
    }
});

const useStore = (subscribe, read) => {
    const [value, setValue] = useState(read);
    useEffect(() => {
        setValue(read());
        return subscribe(setValue);
    }, [subscribe, read]);
    return value;
};

const useViewportWidth = () => {
    const [width, setWidth] = useState(() => window.innerWidth);
    useEffect(() => {
        const onResize = () => setWidth(window.innerWidth);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    return width;
};

const notifyLayout = () => requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));

const FloatingChat = ({children, title, open}) => {
    const windowRef = useRef(null);
    const [container, setContainer] = useState(null);
    useEffect(() => {
        const bounds = getChatUi().floating || {};
        const width = bounds.width || 380;
        const height = bounds.height || 560;
        const win = WindowManager.createWindow({
            id: WINDOW_ID,
            title,
            width,
            height,
            minWidth: MIN_WIDTH,
            minHeight: 320,
            x: Number.isFinite(bounds.x) ? bounds.x : Math.max(16, window.innerWidth - width - 24),
            y: Number.isFinite(bounds.y) ? bounds.y : 72,
            modal: false,
            resizable: true,
            minimizable: false,
            maximizable: false,
            onBeforeClose: () => {
                closeChat();
                return false;
            },
            onMove: (x, y) => setFloatingBounds({x, y}),
            onResize: (w, h) => setFloatingBounds({width: w, height: h})
        });
        const element = document.createElement('div');
        element.className = styles.windowContent;
        win.setContent(element);
        if (typeof win.fitToViewport === 'function') win.fitToViewport();
        windowRef.current = win;
        setContainer(element);
        return () => {
            setContainer(null);
            win.destroy(false);
        };
    }, [title]);
    useEffect(() => {
        if (open) windowRef.current.show();
        else windowRef.current.hide();
    }, [open, title]);
    return container ? ReactDOM.createPortal(children, container) : null;
};

FloatingChat.propTypes = {
    open: PropTypes.bool,
    children: PropTypes.node,
    title: PropTypes.string.isRequired
};

const DockedChat = ({children, intl, width, open}) => {
    const [dragWidth, setDragWidth] = useState(null);
    const dragRef = useRef(null);
    const layoutFrame = useRef(null);
    const current = dragWidth === null ? width : dragWidth;

    useEffect(() => {
        notifyLayout();
        return () => {
            cancelAnimationFrame(layoutFrame.current);
            notifyLayout();
        };
    }, []);

    useEffect(() => {
        if (layoutFrame.current) return;
        layoutFrame.current = requestAnimationFrame(() => {
            layoutFrame.current = null;
            window.dispatchEvent(new Event('resize'));
        });
    }, [current]);

    const onPointerDown = event => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        dragRef.current = {startX: event.clientX, startWidth: width};
        setDragWidth(width);
    };
    const onPointerMove = event => {
        if (!dragRef.current) return;
        const rtl = document.documentElement.dir === 'rtl';
        const delta = (dragRef.current.startX - event.clientX) * (rtl ? -1 : 1);
        setDragWidth(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, dragRef.current.startWidth + delta)));
    };
    const onPointerUp = () => {
        if (!dragRef.current) return;
        dragRef.current = null;
        setChatWidth(dragWidth);
        setDragWidth(null);
    };
    const onKeyDown = event => {
        const step = event.shiftKey ? 40 : 16;
        if (event.key === 'ArrowLeft') setChatWidth(width + step);
        else if (event.key === 'ArrowRight') setChatWidth(width - step);
        else return;
        event.preventDefault();
    };

    return (
        <aside
            className={styles.dock}
            style={{width: current, display: open ? 'flex' : 'none'}}
            data-chat-dock
        >
            <div
                className={styles.resizer}
                role="separator"
                aria-orientation="vertical"
                aria-label={intl.formatMessage(messages.resize)}
                aria-valuemin={MIN_WIDTH}
                aria-valuemax={MAX_WIDTH}
                aria-valuenow={current}
                tabIndex={0}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onKeyDown={onKeyDown}
                onDoubleClick={() => setChatWidth(340)}
            />
            {children}
        </aside>
    );
};

DockedChat.propTypes = {
    open: PropTypes.bool,
    children: PropTypes.node,
    intl: intlShape.isRequired,
    width: PropTypes.number.isRequired
};


const readInviteParam = () => {
    try {
        const code = new URLSearchParams(window.location.search).get('chat-invite');
        return code && /^[A-Za-z0-9_-]{4,64}$/.test(code) ? code : null;
    } catch (e) {
        return null;
    }
};

const pointInside = (element, point) => {
    if (!element || !point) return false;
    const rect = element.getBoundingClientRect();
    return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
};

const ChatDock = ({intl, isRtl, onOpenLogin, username, vm, workspaceMetrics}) => {
    const ui = useStore(subscribeChatUi, getChatUi);
    const account = useStore(isSplitEditor() ? subscribeIdentity : identity.subscribe,
        isSplitEditor() ? getIdentity : identity.getState);
    const currentUser = account.status === 'ready' && account.user?.id && !account.user.isStudent ?
        account.user : null;
    const viewport = useViewportWidth();
    const [inviteCode] = useState(readInviteParam);
    const [blockDrag, setBlockDrag] = useState(false);
    const paneRef = useRef(null);
    const metricsRef = useRef(workspaceMetrics);
    metricsRef.current = workspaceMetrics;

    const composer = useRef(null);
    const [dragging, setDragging] = useState(false);
    const chattingIn = useCallback(() => getChatUi().open && Boolean(composer.current), []);

    useEffect(() => {
        if (!vm) return;
        let outside = false;
        let point = null;
        const over = () => outside && !chatDragActive() && chattingIn() && pointInside(paneRef.current, point);
        const onMove = event => {
            const pointer = event.touches?.[0] || event;
            point = {x: pointer.clientX, y: pointer.clientY};
            if (outside) setBlockDrag(over());
        };
        const onUpdate = isOutside => {
            outside = isOutside;
            setDragging(Boolean(outside));
            setBlockDrag(over());
        };
        const onEnd = (blocks, topBlockId) => {
            const dropped = !chatDragActive() && chattingIn() && pointInside(paneRef.current, point);
            outside = false;
            setDragging(false);
            setBlockDrag(false);
            if (!dropped) return;
            const offer = composer.current;
            const captured = captureScript(topBlockId);
            if (!captured) return;
            let payload;
            try {
                payload = vm.exportStandaloneBlocks(blocks);
            } catch (e) {
                return;
            }
            renderScriptSvg(captured, payload)
                .then(svg => {
                    const file = new File([svg], 'script.svg', {type: 'image/svg+xml'});
                    if (offer && composer.current === offer) offer(file);
                })
                .catch(() => null);
        };
        const onPointerUp = () => {
            setTimeout(() => {
                outside = false;
                setDragging(false);
                setBlockDrag(false);
            }, 200);
        };
        vm.on('BLOCK_DRAG_UPDATE', onUpdate);
        vm.on('BLOCK_DRAG_END', onEnd);
        document.addEventListener('pointermove', onMove, true);
        document.addEventListener('mousemove', onMove, true);
        document.addEventListener('touchmove', onMove, true);
        document.addEventListener('pointerup', onPointerUp, true);
        return () => {
            vm.removeListener('BLOCK_DRAG_UPDATE', onUpdate);
            vm.removeListener('BLOCK_DRAG_END', onEnd);
            document.removeEventListener('pointermove', onMove, true);
            document.removeEventListener('mousemove', onMove, true);
            document.removeEventListener('touchmove', onMove, true);
            document.removeEventListener('pointerup', onPointerUp, true);
        };
    }, [vm, chattingIn]);

    const addScript = useCallback(async payload => {
        const target = vm && vm.editingTarget;
        if (!target) return false;
        try {
            const copy = JSON.parse(JSON.stringify(payload));
            const metrics = metricsRef.current && metricsRef.current.targets[target.id];
            placeInViewport(copy, metrics, isRtl);
            await vm.shareBlocksToTarget(copy, target.id);
            if (vm.editingTarget && vm.editingTarget.id === target.id) vm.refreshWorkspace();
            return true;
        } catch (e) {
            return false;
        }
    }, [vm, isRtl]);

    const owner = currentUser?.id;
    const [opened, setOpened] = useState(null);
    useEffect(() => {
        if (ui.open || !owner) setOpened(owner || null);
        notifyLayout();
    }, [ui.open, owner]);
    const leave = useCallback(() => {
        setOpened(null);
        closeChat();
    }, []);
    if ((!ui.open && (!owner || opened !== owner)) || !username) return null;
    const floating = ui.mode === 'floating' || viewport < DOCK_MIN_VIEWPORT;
    const pane = (
        <IsolatedPanel
            name="Chat"
            onClose={closeChat}
        >
            <ChatPane
                key={currentUser ? currentUser.username + currentUser.id : 'login'}
                accountId={String(currentUser?.id || '')}
                blockDrag={blockDrag}
                canDock={viewport >= DOCK_MIN_VIEWPORT}
                composer={composer}
                dragging={dragging}
                floating={floating}
                intl={intl}
                invite={inviteCode || ''}
                paneRef={paneRef}
                username={currentUser?.username || ''}
                onAdd={addScript}
                onLeave={leave}
                onSignIn={onOpenLogin}
                onToggleMode={() => setChatMode(floating ? 'docked' : 'floating')}
            />
        </IsolatedPanel>
    );

    if (floating) {
        return (
            <FloatingChat
                open={ui.open}
                title={intl.formatMessage(messages.windowTitle)}
            >{pane}</FloatingChat>
        );
    }
    return (
        <DockedChat
            intl={intl}
            open={ui.open}
            width={ui.width}
        >{pane}</DockedChat>
    );
};

ChatDock.propTypes = {
    intl: intlShape.isRequired,
    isRtl: PropTypes.bool,
    onOpenLogin: PropTypes.func.isRequired,
    username: PropTypes.string,
    vm: PropTypes.object,
    workspaceMetrics: PropTypes.object
};

export default injectIntl(connect(
    state => ({
        isRtl: state.locales.isRtl,
        username: state.scratchGui.rotur.username,
        vm: state.scratchGui.vm,
        workspaceMetrics: state.scratchGui.workspaceMetrics
    }),
    dispatch => ({
        onOpenLogin: () => dispatch(openRoturLoginModal())
    })
)(ChatDock));
