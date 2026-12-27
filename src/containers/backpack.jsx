import React, {useEffect} from 'react';
import PropTypes from 'prop-types';
import bindAll from 'lodash.bindall';
import {defineMessages, injectIntl, intlShape} from 'react-intl';
import {connect} from 'react-redux';
import VM from 'scratch-vm';

import BackpackComponent from '../components/backpack/backpack.jsx';
import {
    getBackpackContents,
    saveBackpackObject,
    deleteBackpackObject,
    updateBackpackObject,
    subscribeBackpackChanges,
    soundPayload,
    costumePayload,
    spritePayload,
    codePayload,
    fetchCode,
    fetchSprite,
    LOCAL_API
} from '../lib/api/backpack';
import {openBackpackItem} from '../lib/api/local-backpack.js';
import DragConstants from '../lib/constants/drag-constants';
import storage from '../lib/persistence/storage';
import {updateCallbacks} from '../lib/shortcuts/event-router.js';
import {placeInViewport} from '../lib/backpack/code-payload.js';
import {describeBlocks, humanizeOpcode, getWorkspaceBlockText} from '../lib/backpack/script-name.js';
import {getBackpackHeight, setBackpackHeight} from '../lib/backpack/preferences.js';
import {ensurePatched, subscribeBlockDrag} from '../lib/backpack/block-drag-hooks.js';
import installBlockContextMenu from '../lib/backpack/block-context-menu.js';
import collectStackBlocks from '../lib/backpack/script-stack.js';
import {framedBackpack} from '../lib/backpack/framed.js';
import {NOWHERE} from '../modules/framed-backpack';
import {registerBackpackSaver} from '../lib/backpack/save-to-backpack.js';
import lazyScratchBlocks from '../lib/tw-lazy-scratch-blocks';
import log from '../lib/utils/log';
import {updateAssetDrag} from '../reducers/asset-drag';
import {closeAlertWithId, showStandardAlert} from '../reducers/alerts';

const incomingDragTypes = [DragConstants.COSTUME, DragConstants.SOUND, DragConstants.SPRITE];

const STRIP_MIN_HEIGHT = 8.75 * 16;
const STRIP_DEFAULT_HEIGHT = STRIP_MIN_HEIGHT;
const MIN_WORKSPACE_HEIGHT = 240;
const ALERT_DURATION = 3000;
const CHANGE_REFRESH_DELAY = 100;
const COVER_CHECK_INTERVAL = 250;
const COVER_CHECK_GAP = 40;
const COVER_CHECK_EDGE = {x: 12, y: 3};
const COVERING_EVENTS = ['pointerup', 'contextmenu', 'keyup'];

const PASSED_DRAG_TYPES = {
    script: DragConstants.BACKPACK_CODE,
    costume: DragConstants.BACKPACK_COSTUME,
    sound: DragConstants.BACKPACK_SOUND,
    sprite: DragConstants.BACKPACK_SPRITE
};

const openFramedItem = item => openBackpackItem({...item, thumbnailData: new ArrayBuffer(0)});

const AfterRender = ({onRender}) => {
    useEffect(onRender);
    return null;
};

AfterRender.propTypes = {
    onRender: PropTypes.func.isRequired
};

const pointsAlong = (start, length, edge) => {
    const usable = length - (2 * edge);
    const steps = Math.max(1, Math.ceil(usable / COVER_CHECK_GAP));
    return Array.from({length: steps + 1}, (_, step) => start + edge + (usable * step / steps));
};

const isCovered = element => {
    const {left, top, width, height} = element.getBoundingClientRect();
    const rows = pointsAlong(top, height, COVER_CHECK_EDGE.y);
    return pointsAlong(left, width, COVER_CHECK_EDGE.x).some(x => rows.some(y => {
        const found = document.elementFromPoint(x, y);
        return Boolean(found) && !element.contains(found);
    }));
};

const messages = defineMessages({
    scriptAutoName: {
        defaultMessage: '{block} · {count, plural, one {# block} other {# blocks}}',
        description: 'Automatic name for a script saved to the backpack, showing its first block and block count',
        id: 'mw.backpack.scriptAutoName'
    },
    scriptAutoNameNoBlock: {
        defaultMessage: 'Script · {count, plural, one {# block} other {# blocks}}',
        description: 'Automatic name for a script saved to the backpack when its first block has no text',
        id: 'mw.backpack.scriptAutoNameNoBlock'
    },
    addToBackpack: {
        defaultMessage: 'Add to backpack',
        description: 'Right-click menu item that saves a script, sprite, costume or sound to the backpack',
        id: 'mw.backpack.addToBackpack'
    }
});

const normalizeSearch = value => `${value || ''}`.normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const filterBackpackContents = (contents, value) => {
    const query = normalizeSearch(value).trim();
    if (!query) return contents;

    const terms = query.split(/\s+/);
    const aliases = {
        costume: 'costumes image images',
        script: 'scripts block blocks code',
        sound: 'sounds audio',
        sprite: 'sprites character characters'
    };

    return contents.map((item, index) => {
        const name = normalizeSearch(item.name || item.type || 'script');
        const searchable = `${name} ${item.type} ${aliases[item.type] || ''}`;
        if (!terms.every(term => searchable.includes(term))) return null;

        let score = 3;
        if (name === query) score = 0;
        else if (name.startsWith(query)) score = 1;
        else if (name.split(/\s+/).some(word => word.startsWith(query))) score = 2;
        return {item, index, score};
    }).filter(Boolean)
        .sort((a, b) => a.score - b.score || a.index - b.index)
        .map(result => result.item);
};

const isIncomingAssetDrag = dragInfo => Boolean(
    dragInfo && dragInfo.dragging && incomingDragTypes.includes(dragInfo.dragType)
);

const pointInElement = (element, x, y) => {
    if (!element || !element.isConnected) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
};

class Backpack extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleDrop',
            'handleToggle',
            'handleFilterChange',
            'handleDelete',
            'handleInsert',
            'handleRenameStart',
            'handleRenameSubmit',
            'handleRenameCancel',
            'getBackpackAssetURL',
            'getContents',
            'refreshContents',
            'handleExternalChange',
            'handleRefresh',
            'handleBlockDragEnd',
            'handleBlockDragUpdate',
            'handleBlockDragHook',
            'handleResizePointerDown',
            'handleResizePointerMove',
            'handleResizePointerUp',
            'handleGlobalPointerMove',
            'handleSaveRequest',
            'getAddToBackpackLabel',
            'setPanelRef',
            'setHandleRef',
            'handleMore',
            'handleSearchChange',
            'handleDragFromPage',
            'handleFramePlace',
            'insertItem',
            'handleLook',
            'handleMeasure',
            'handleMeasureSoon',
            'handlePressOutside',
            'handleShowLook',
            'saveFromFrame',
            'handleFrameFailure'
        ]);

        this.framed = framedBackpack();
        this.stripRef = React.createRef();
        this.framedStops = [];
        this.placeSent = '';
        this.lookSent = '';
        this.draggedItem = null;
        this.openedDrag = null;

        this.dropZones = {panel: null, handle: null};
        this.lastPointer = {x: null, y: null};
        this.resizeSession = null;
        this.contentsRequest = null;
        this.loadAllContents = false;
        this.hasLoaded = false;
        this.refreshQueued = false;
        this.refreshInFlight = false;
        this.morePending = false;
        this.changeTimer = null;
        this.unsubscribeChanges = null;
        this.dropRequest = null;
        this.dropRequestInfo = null;
        this.deletingItems = new Set();
        this.insertingItems = new Set();
        this.renamingItems = new Set();
        this.pendingBlockDrop = false;
        this.pendingBlockDropTimer = null;
        this.shortcutTimer = null;
        this.unsubscribeBlockDrag = null;
        this.alertTimer = null;
        this.shownAlert = null;
        this.unregisterSaver = registerBackpackSaver(this.handleSaveRequest);
        this.unmounted = false;

        this.state = {
            blockDragActive: false,
            blockDragOutsideWorkspace: false,
            blockDragOverBackpack: false,
            assetDragOver: false,
            error: false,
            itemsPerPage: 100,
            moreToLoad: false,
            loading: false,
            refreshing: false,
            expanded: false,
            contents: [],
            height: getBackpackHeight(STRIP_MIN_HEIGHT) || STRIP_DEFAULT_HEIGHT,
            searchQuery: '',
            filter: 'all',
            renamingId: null,
            busyId: null,
            look: {count: 0, height: STRIP_DEFAULT_HEIGHT, isExpanded: false},
            isFrameDragging: false,
            isOverFromFrame: false
        };

        if (props.host && !storage._hasAddedBackpackSource && props.host !== LOCAL_API) {
            storage.addWebSource(
                [storage.AssetType.ImageVector, storage.AssetType.ImageBitmap, storage.AssetType.Sound],
                this.getBackpackAssetURL
            );
            storage._hasAddedBackpackSource = true;
        }
    }
    componentDidMount () {
        this.unmounted = false;
        this.props.vm.addListener('BLOCK_DRAG_END', this.handleBlockDragEnd);
        this.props.vm.addListener('BLOCK_DRAG_UPDATE', this.handleBlockDragUpdate);

        document.addEventListener('pointermove', this.handleGlobalPointerMove);
        document.addEventListener('mousemove', this.handleGlobalPointerMove);

        this.unsubscribeBlockDrag = subscribeBlockDrag(this.handleBlockDragHook);
        installBlockContextMenu(this.getAddToBackpackLabel);
        updateCallbacks({toggleBackpack: this.handleToggle});
        this.shortcutTimer = setTimeout(() => {
            updateCallbacks({toggleBackpack: this.handleToggle});
        }, 0);
        this.unsubscribeChanges = subscribeBackpackChanges(this.props.host, this.handleExternalChange);
        this.getContents();
        if (this.framed) {
            this.framedStops = [
                this.framed.onDrag(this.handleDragFromPage),
                this.framed.onLook(this.handleLook),
                this.framed.onPress(this.handlePressOutside),
                this.framed.onInsert(item => this.insertItem(openFramedItem(item)))
            ];
            this.measureTimer = setInterval(this.handleMeasure, COVER_CHECK_INTERVAL);
            window.addEventListener('resize', this.handleMeasure);
            for (const type of COVERING_EVENTS) document.addEventListener(type, this.handleMeasureSoon, true);
        }
        if (this.props.frame) {
            this.framedStops = [this.props.frame.connect({
                onFail: this.handleFrameFailure,
                onPlace: this.handleFramePlace,
                onToggle: this.handleToggle,
                save: this.saveFromFrame
            })];
        }
    }
    UNSAFE_componentWillReceiveProps (nextProps) {
        const previous = this.props.dragInfo;
        const next = nextProps.dragInfo;
        if (previous === next) return;
        if (this.props.frame) this.passDrag(next);

        const wasIncoming = isIncomingAssetDrag(previous);
        const isIncoming = isIncomingAssetDrag(next);

        if (isIncoming && next.currentOffset) {
            const over = this.isPointOverDropZones(next.currentOffset.x, next.currentOffset.y);
            if (over !== this.state.assetDragOver) {
                this.setState({assetDragOver: over});
            }
        }
        if (wasIncoming && !isIncoming && this.state.assetDragOver) {
            this.handleDrop(previous);
            this.setState({assetDragOver: false});
        }
    }
    componentWillUnmount () {
        this.unmounted = true;
        this.props.vm.removeListener('BLOCK_DRAG_END', this.handleBlockDragEnd);
        this.props.vm.removeListener('BLOCK_DRAG_UPDATE', this.handleBlockDragUpdate);

        document.removeEventListener('pointermove', this.handleGlobalPointerMove);
        document.removeEventListener('mousemove', this.handleGlobalPointerMove);

        window.removeEventListener('pointermove', this.handleResizePointerMove);
        window.removeEventListener('pointerup', this.handleResizePointerUp);
        window.removeEventListener('pointercancel', this.handleResizePointerUp);

        if (this.unsubscribeBlockDrag) this.unsubscribeBlockDrag();
        if (this.unsubscribeChanges) this.unsubscribeChanges();
        this.unregisterSaver();
        clearInterval(this.measureTimer);
        window.removeEventListener('resize', this.handleMeasure);
        for (const type of COVERING_EVENTS) document.removeEventListener(type, this.handleMeasureSoon, true);
        for (const stop of this.framedStops) stop();
        if (this.framed) this.framed.setPlace(NOWHERE);
        clearTimeout(this.changeTimer);
        clearTimeout(this.shortcutTimer);
        clearTimeout(this.pendingBlockDropTimer);
        clearTimeout(this.alertTimer);
        this.setPanelRef(null);
        this.setHandleRef(null);
    }

    handleMeasure () {
        const strip = this.stripRef.current;
        if (!strip) return;
        const isDragging = this.isBlockDragActive() || isIncomingAssetDrag(this.props.dragInfo);
        const {left, width} = strip.getBoundingClientRect();
        const place = {
            isDragging,
            isOver: this.state.blockDragOverBackpack || this.state.assetDragOver,
            left,
            width: !isDragging && isCovered(strip) ? 0 : width,
            workspaceHeight: this.getWorkspaceHeight() || 0
        };
        const sent = JSON.stringify(place);
        if (sent === this.placeSent) return;
        this.placeSent = sent;
        this.framed.setPlace(place);
    }
    handleMeasureSoon () {
        requestAnimationFrame(() => {
            if (!this.unmounted) this.handleMeasure();
        });
    }
    handleLook (look) {
        const wasExpanded = this.state.look.isExpanded;
        this.setState({look}, () => {
            this.emitResize();
            if (!wasExpanded && look.isExpanded) this.handlePressOutside();
        });
    }
    handlePressOutside () {
        const strip = this.stripRef.current;
        if (!strip) return;
        const header = strip.querySelector('[data-backpack-drop-zone]');
        header.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
        for (const type of ['mousedown', 'mouseup', 'click']) {
            header.dispatchEvent(new MouseEvent(type, {bubbles: true}));
        }
        if (lazyScratchBlocks.isLoaded()) lazyScratchBlocks.get().hideChaff();
    }
    handleShowLook () {
        const {contents, expanded, height} = this.state;
        const look = {count: contents.length, height, isExpanded: expanded};
        const sent = JSON.stringify(look);
        if (sent === this.lookSent) return;
        this.lookSent = sent;
        this.props.frame.setLook(look);
    }
    passDrag ({currentOffset, dragging, dragType, payload}) {
        if (!dragging) {
            if (this.draggedItem) this.props.frame.drag({isDragging: false});
            this.draggedItem = null;
            return;
        }
        if (!payload || dragType !== DragConstants.FRAMED_BACKPACK) return;
        const isNew = this.draggedItem !== payload;
        this.draggedItem = payload;
        this.props.frame.drag({isDragging: true, offset: currentOffset, item: isNew ? payload : null});
    }
    handleDragFromPage ({isDragging, item, offset}) {
        if (item) this.openedDrag = openFramedItem(item);
        if (!isDragging) {
            this.openedDrag = null;
            this.props.onDrag({img: null, currentOffset: null, dragging: false, dragType: null, index: null});
            return;
        }
        if (!this.openedDrag) return;
        this.props.onDrag({
            img: null,
            currentOffset: offset,
            dragging: true,
            dragType: PASSED_DRAG_TYPES[this.openedDrag.type],
            index: null,
            payload: this.openedDrag
        });
    }
    handleFramePlace ({isDragging, isOver}) {
        this.setState({isFrameDragging: isDragging, isOverFromFrame: isOver});
    }
    async saveFromFrame (item) {
        this.setState({error: false});
        this.props.frame.hold();
        const isStored = await this.storeItem(item);
        this.props.frame.hold();
        return isStored;
    }
    handleFrameFailure (error) {
        this.handleError(error);
        this.props.frame.hold();
    }
    setDropZone (name, element) {
        this.dropZones[name] = element;
    }
    setPanelRef (element) {
        this.setDropZone('panel', element);
    }
    setHandleRef (element) {
        this.setDropZone('handle', element);
    }

    isPointOverDropZones (x, y) {
        if (typeof x !== 'number' || typeof y !== 'number') return false;
        return pointInElement(this.dropZones.panel, x, y) || pointInElement(this.dropZones.handle, x, y);
    }
    isPointerOverDropArea () {
        return this.isPointOverDropZones(this.lastPointer.x, this.lastPointer.y);
    }
    isBlockDragActive () {
        return this.state.blockDragActive || this.state.blockDragOutsideWorkspace;
    }

    handleGlobalPointerMove (e) {
        if (!e) return;
        if (typeof e.clientX === 'number' && typeof e.clientY === 'number') {
            this.lastPointer = {x: e.clientX, y: e.clientY};
        }
        ensurePatched();
        installBlockContextMenu();

        if (this.isBlockDragActive()) {
            const over = this.isPointerOverDropArea();
            if (over !== this.state.blockDragOverBackpack) {
                this.setState({blockDragOverBackpack: over});
            }
        }
    }

    getBackpackAssetURL (asset) {
        return `${this.props.host}/${asset.assetId}.${asset.dataFormat}`;
    }
    emitResize () {
        window.dispatchEvent(new Event('resize'));
    }
    getWorkspaceHeight () {
        if (this.props.frame) return this.props.frame.height();
        if (!lazyScratchBlocks.isLoaded()) return null;
        try {
            const workspace = lazyScratchBlocks.get().getMainWorkspace();
            const svg = workspace && workspace.getParentSvg();
            return svg ? svg.getBoundingClientRect().height : null;
        } catch (e) {
            return null;
        }
    }
    getMaxHeight (availableHeight) {
        const byWindow = Math.floor(window.innerHeight * 0.75);
        const byWorkspace = typeof availableHeight === 'number' ?
            Math.floor(availableHeight - MIN_WORKSPACE_HEIGHT) :
            byWindow;
        return Math.max(STRIP_MIN_HEIGHT, Math.min(byWindow, byWorkspace));
    }
    setExpanded (expanded) {
        if (expanded === this.state.expanded) return;
        const nextState = {expanded, renamingId: null};
        if (expanded) {
            const workspaceHeight = this.getWorkspaceHeight();
            if (workspaceHeight) {
                nextState.height = Math.min(this.state.height, this.getMaxHeight(workspaceHeight));
            }
        }
        this.setState(nextState, this.emitResize);
        if (!expanded) return;
        if (this.hasLoaded) {
            this.refreshContents();
        } else {
            this.getContents();
        }
    }
    handleToggle () {
        if (this.framed) {
            this.framed.toggle();
            return;
        }
        this.setExpanded(!this.state.expanded);
    }
    handleFilterChange (filter) {
        this.setState({filter});
    }
    showAlert (alertId) {
        clearTimeout(this.alertTimer);
        if (this.shownAlert && this.shownAlert !== alertId) this.props.onCloseAlert(this.shownAlert);
        this.shownAlert = alertId;
        this.props.onShowAlert(alertId);
        this.alertTimer = setTimeout(() => {
            this.props.onCloseAlert(alertId);
            this.shownAlert = null;
        }, ALERT_DURATION);
    }
    handleError (error) {
        if (this.unmounted) return false;
        log.error(error);
        this.setState({
            error: `${error}`,
            loading: false,
            busyId: null
        });
        return false;
    }
    getAddToBackpackLabel () {
        return this.props.intl.formatMessage(messages.addToBackpack);
    }
    handleSaveRequest (request) {
        if (!request) return Promise.resolve(false);
        if (request.kind === 'script') {
            const target = this.props.vm.editingTarget;
            if (!target) return Promise.resolve(false);
            const blocks = collectStackBlocks(target.blocks, request.blockId);
            if (blocks.length === 0) return Promise.resolve(false);
            return this.handleDrop({
                dragType: DragConstants.CODE,
                payload: {
                    blockObjects: this.props.vm.exportStandaloneBlocks(blocks),
                    topBlockId: request.blockId
                }
            });
        }
        if (!incomingDragTypes.includes(request.dragType)) return Promise.resolve(false);
        return this.handleDrop({dragType: request.dragType, payload: request.payload});
    }
    getScriptName (dragPayload, payload) {
        const {opcode, blockCount} = describeBlocks(dragPayload.blockObjects);
        const block = getWorkspaceBlockText(dragPayload.topBlockId) || humanizeOpcode(opcode);
        if (block) {
            return this.props.intl.formatMessage(messages.scriptAutoName, {block, count: blockCount});
        }
        if (blockCount > 0) {
            return this.props.intl.formatMessage(messages.scriptAutoNameNoBlock, {count: blockCount});
        }
        return payload.name;
    }
    handleDrop (dragInfo) {
        if (this.dropRequest && this.dropRequestInfo === dragInfo) return this.dropRequest;
        const previous = this.dropRequest || Promise.resolve();
        const request = previous
            .then(() => this.saveDrop(dragInfo))
            .then(result => {
                if (this.dropRequest === request) {
                    this.dropRequest = null;
                    this.dropRequestInfo = null;
                }
                return result;
            });
        this.dropRequest = request;
        this.dropRequestInfo = dragInfo;
        return request;
    }
    saveDrop (dragInfo) {
        let payloader = null;
        let presaveAsset = null;
        switch (dragInfo.dragType) {
        case DragConstants.COSTUME:
            payloader = costumePayload;
            presaveAsset = dragInfo.payload.asset;
            break;
        case DragConstants.SOUND:
            payloader = soundPayload;
            presaveAsset = dragInfo.payload.asset;
            break;
        case DragConstants.SPRITE:
            payloader = spritePayload;
            break;
        case DragConstants.CODE:
            payloader = codePayload;
            break;
        }
        if (!payloader) return Promise.resolve(false);

        let isSent = false;
        this.setState({loading: true, error: false});
        return Promise.resolve()
            .then(() => payloader(dragInfo.payload, this.props.vm))
            .then(payload => {
                if (dragInfo.dragType === DragConstants.CODE) {
                    payload.name = this.getScriptName(dragInfo.payload, payload);
                }
                if (presaveAsset && !presaveAsset.clean && this.props.host !== LOCAL_API) {
                    return storage.store(
                        presaveAsset.assetType,
                        presaveAsset.dataFormat,
                        presaveAsset.data,
                        presaveAsset.assetId
                    ).then(() => payload);
                }
                return payload;
            })
            .then(payload => {
                isSent = true;
                return this.framed ? this.framed.save(payload) : this.storeItem(payload);
            })
            .then(isSaved => {
                if (this.unmounted) return false;
                this.setState({loading: false});
                if (isSaved) this.showAlert('backpackSaved');
                return isSaved;
            })
            .catch(error => {
                if (this.framed && !isSent) this.framed.fail();
                return this.handleError(error);
            });
    }
    async storeItem (payload) {
        const item = await saveBackpackObject({
            host: this.props.host,
            token: this.props.token,
            username: this.props.username,
            ...payload
        });
        if (this.unmounted) return false;
        this.queueRefreshIfLoading();
        this.setState(oldState => ({
            contents: [item].concat(oldState.contents.filter(existing => existing.id !== item.id))
        }));
        return true;
    }
    handleDelete (id) {
        if (this.deletingItems.has(id)) return Promise.resolve(false);
        this.deletingItems.add(id);
        this.setState({loading: true, error: false});
        return deleteBackpackObject({
            host: this.props.host,
            token: this.props.token,
            username: this.props.username,
            id: id
        })
            .then(() => {
                if (this.unmounted) return false;
                this.queueRefreshIfLoading();
                this.setState(oldState => ({
                    loading: false,
                    contents: oldState.contents.filter(o => o.id !== id),
                    renamingId: oldState.renamingId === id ? null : oldState.renamingId
                }));
                return true;
            })
            .catch(error => this.handleError(error))
            .then(result => {
                this.deletingItems.delete(id);
                return result;
            });
    }
    findItemById (id) {
        return this.state.contents.find(i => i.id === id);
    }
    getViewport () {
        if (!lazyScratchBlocks.isLoaded()) return null;
        try {
            const workspace = lazyScratchBlocks.get().getMainWorkspace();
            const metrics = workspace && workspace.getMetrics();
            if (!metrics) return null;
            return {width: metrics.viewWidth, height: metrics.viewHeight};
        } catch (e) {
            return null;
        }
    }
    async insertItem (item) {
        const {vm} = this.props;
        const target = vm.editingTarget;
        if (!target) return false;
        const targetId = target.id;
        if (item.type === 'script') {
            const payload = await fetchCode(item.bodyUrl);
            const metrics = this.props.workspaceMetrics.targets[targetId];
            placeInViewport(payload, metrics, this.props.isRtl, this.getViewport());
            await vm.shareBlocksToTarget(payload, targetId);
            vm.refreshWorkspace();
        } else if (item.type === 'costume') {
            await vm.addCostume(item.body, {name: item.name}, targetId);
        } else if (item.type === 'sound') {
            await vm.addSound({md5: item.body, name: item.name}, targetId);
        } else if (item.type === 'sprite') {
            const sprite3Zip = await fetchSprite(item.bodyUrl);
            await vm.addSprite(sprite3Zip);
            const added = vm.editingTarget;
            if (added && added.sprite && item.name && added.sprite.name !== item.name) {
                vm.renameSprite(added.id, item.name);
            }
        }
        if (this.unmounted) return false;
        this.showAlert('backpackInserted');
        return true;
    }
    async handleInsert (id) {
        if (this.insertingItems.has(id)) return false;
        const item = this.findItemById(id);
        if (!item) return false;

        this.insertingItems.add(id);
        this.setState({busyId: id, error: false});
        try {
            const isInserted = await (this.props.frame ? this.props.frame.insert(item) : this.insertItem(item));
            if (this.unmounted) return false;
            this.setState({busyId: null});
            return isInserted;
        } catch (error) {
            return this.handleError(error);
        } finally {
            this.insertingItems.delete(id);
        }
    }
    handleRenameStart (id) {
        if (!this.canRename() || !this.findItemById(id)) return false;
        this.setState({renamingId: id});
        return true;
    }
    handleRenameCancel () {
        this.setState({renamingId: null});
    }
    async handleRenameSubmit (id, value) {
        if (this.state.renamingId === id) {
            this.setState({renamingId: null});
        }
        if (this.renamingItems.has(id)) return false;
        const item = this.findItemById(id);
        if (!item) return false;
        const newName = `${value === null || typeof value === 'undefined' ? '' : value}`.trim();
        if (!newName || newName === item.name) return false;

        this.renamingItems.add(id);
        try {
            this.setState({loading: true, error: false});
            const newItem = await updateBackpackObject({
                host: this.props.host,
                ...item,
                name: newName
            });
            if (this.unmounted) return false;
            this.queueRefreshIfLoading();
            this.setState(oldState => ({
                loading: false,
                contents: oldState.contents.map(i => (i.id === id ? newItem : i))
            }));
            return true;
        } catch (error) {
            const result = this.handleError(error);
            if (!this.unmounted) this.refreshContents();
            return result;
        } finally {
            this.renamingItems.delete(id);
        }
    }
    canRename () {
        return this.props.host === LOCAL_API;
    }
    canLoadContents () {
        if (this.framed) return false;
        return this.props.host === LOCAL_API || Boolean(this.props.token && this.props.username);
    }
    getContents (loadAll = false) {
        if (!this.canLoadContents()) return;

        this.loadAllContents = this.loadAllContents || loadAll;
        if (this.contentsRequest) {
            if (!loadAll && this.refreshInFlight) this.morePending = true;
            return;
        }
        this.loadContents(false);
    }
    refreshContents () {
        if (!this.canLoadContents()) return;
        if (this.contentsRequest) {
            this.refreshQueued = true;
            return;
        }
        this.loadContents(true);
    }
    queueRefreshIfLoading () {
        if (this.contentsRequest) this.refreshQueued = true;
    }
    loadContents (refresh) {
        this.hasLoaded = true;
        this.refreshQueued = false;
        this.refreshInFlight = refresh;
        const wantsMore = this.morePending;
        this.morePending = false;
        this.loadAllContents = this.loadAllContents || Boolean(this.state.searchQuery.trim());
        this.setState({loading: true, refreshing: refresh, error: false});
        const pageSize = this.state.itemsPerPage;
        const loaded = refresh ? [] : this.state.contents.slice();
        const shownCount = this.state.contents.length + (wantsMore ? pageSize : 0);
        const minimumCount = refresh ?
            Math.max(pageSize, Math.ceil(shownCount / pageSize) * pageSize) :
            0;
        const loadPage = () => getBackpackContents({
            host: this.props.host,
            token: this.props.token,
            username: this.props.username,
            offset: loaded.length,
            limit: pageSize
        }).then(contents => {
            loaded.push(...contents);
            const fullPage = contents.length === pageSize;
            const stale = refresh && this.refreshQueued;
            if (fullPage && !stale && (this.loadAllContents || loaded.length < minimumCount)) {
                return loadPage();
            }
            return fullPage;
        });

        this.contentsRequest = loadPage()
            .then(moreToLoad => {
                if (this.unmounted) return false;
                if (refresh && this.refreshQueued && this.canLoadContents()) {
                    if (wantsMore) this.morePending = true;
                    return false;
                }
                const loadedIds = new Set(loaded.map(item => item.id));
                this.setState(oldState => {
                    if (refresh) {
                        return {
                            contents: loaded,
                            moreToLoad,
                            loading: false,
                            refreshing: false,
                            renamingId: loadedIds.has(oldState.renamingId) ? oldState.renamingId : null
                        };
                    }
                    const newerItems = oldState.contents.filter(item => !loadedIds.has(item.id));
                    return {
                        contents: newerItems.concat(loaded),
                        moreToLoad,
                        loading: false,
                        refreshing: false
                    };
                });
                return true;
            })
            .catch(error => {
                const result = this.handleError(error);
                if (!this.unmounted) this.setState({refreshing: false});
                return result;
            })
            .then(() => {
                this.contentsRequest = null;
                this.refreshInFlight = false;
                this.loadAllContents = false;
                if (this.unmounted) return;
                if (this.refreshQueued) {
                    this.refreshQueued = false;
                    this.refreshContents();
                } else if (this.morePending) {
                    this.morePending = false;
                    this.getContents();
                }
            });
    }
    handleExternalChange () {
        clearTimeout(this.changeTimer);
        this.changeTimer = setTimeout(this.refreshContents, CHANGE_REFRESH_DELAY);
    }
    handleRefresh () {
        if (this.state.refreshing) return;
        this.refreshContents();
    }
    handleBlockDragHook (type) {
        if (this.unmounted) return;
        if (type === 'start') {
            clearTimeout(this.pendingBlockDropTimer);
            this.pendingBlockDrop = false;
            this.setState({
                blockDragActive: true,
                blockDragOverBackpack: this.isPointerOverDropArea()
            });
            return;
        }
        this.pendingBlockDrop = this.state.blockDragOverBackpack || this.isPointerOverDropArea();
        clearTimeout(this.pendingBlockDropTimer);
        this.pendingBlockDropTimer = setTimeout(() => {
            this.pendingBlockDrop = false;
        }, 500);
        this.setState({blockDragActive: false, blockDragOverBackpack: false});
    }
    handleBlockDragUpdate (isOutsideWorkspace) {
        this.setState({
            blockDragOutsideWorkspace: isOutsideWorkspace,
            blockDragOverBackpack: (isOutsideWorkspace || this.state.blockDragActive) ?
                this.isPointerOverDropArea() : false
        });
    }
    handleBlockDragEnd (blocks, topBlockId) {
        const shouldDrop = this.pendingBlockDrop || this.state.blockDragOverBackpack || this.isPointerOverDropArea();
        this.pendingBlockDrop = false;
        clearTimeout(this.pendingBlockDropTimer);
        if (shouldDrop) {
            this.handleDrop({
                dragType: DragConstants.CODE,
                payload: {
                    blockObjects: this.props.vm.exportStandaloneBlocks(blocks),
                    topBlockId: topBlockId
                }
            });
        }
        this.setState({
            blockDragOverBackpack: false,
            blockDragOutsideWorkspace: false,
            blockDragActive: false
        });
    }

    handleResizePointerDown (e) {
        if (!e) return;
        if (!this.state.expanded) return;
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (e.currentTarget && e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId);

        const workspaceHeight = this.getWorkspaceHeight();
        this.resizeSession = {
            startY: e.clientY,
            startHeight: this.state.height,
            maxHeight: this.getMaxHeight(workspaceHeight === null ? null : workspaceHeight + this.state.height)
        };

        window.addEventListener('pointermove', this.handleResizePointerMove);
        window.addEventListener('pointerup', this.handleResizePointerUp);
        window.addEventListener('pointercancel', this.handleResizePointerUp);
    }

    handleResizePointerMove (e) {
        if (!this.resizeSession) return;
        const maxHeight = this.resizeSession.maxHeight;
        const delta = this.resizeSession.startY - e.clientY;
        const next = Math.max(
            STRIP_MIN_HEIGHT,
            Math.min(maxHeight, Math.round(this.resizeSession.startHeight + delta))
        );
        if (next !== this.state.height) {
            this.setState({height: next}, this.emitResize);
        }
    }

    handleResizePointerUp () {
        this.resizeSession = null;
        window.removeEventListener('pointermove', this.handleResizePointerMove);
        window.removeEventListener('pointerup', this.handleResizePointerUp);
        window.removeEventListener('pointercancel', this.handleResizePointerUp);
        setBackpackHeight(this.state.height);
    }
    handleMore () {
        this.getContents();
    }
    handleSearchChange (event) {
        const value = event.target.value;
        this.setState({searchQuery: value});
        if (value.trim() && (this.state.moreToLoad || this.contentsRequest)) this.getContents(true);
    }
    getFilteredContents () {
        const byType = this.state.filter === 'all' ?
            this.state.contents :
            this.state.contents.filter(item => item.type === this.state.filter);
        return filterBackpackContents(byType, this.state.searchQuery);
    }
    render () {
        if (this.framed) {
            const {count, height, isExpanded} = this.state.look;
            return (
                <div ref={this.stripRef}>
                    <BackpackComponent
                        dragActive={this.isBlockDragActive()}
                        dragOver={this.state.blockDragOverBackpack}
                        expanded={isExpanded}
                        handleRef={this.setHandleRef}
                        height={height}
                        panelRef={this.setPanelRef}
                        totalCount={count}
                        onToggle={this.handleToggle}
                    />
                    <AfterRender onRender={this.handleMeasure} />
                </div>
            );
        }
        const dragOver = this.state.blockDragOverBackpack || this.state.isOverFromFrame;
        const strip = (
            <BackpackComponent
                busyId={this.state.busyId}
                canRename={this.canRename()}
                canToggle={Boolean(this.props.host)}
                contents={this.getFilteredContents()}
                dragActive={this.isBlockDragActive() || this.state.isFrameDragging}
                dragOver={dragOver}
                error={this.state.error}
                expanded={this.state.expanded}
                filter={this.state.filter}
                isForFrame={Boolean(this.props.frame)}
                handleRef={this.setHandleRef}
                height={this.state.height}
                loading={this.state.loading && this.state.contents.length === 0}
                panelRef={this.setPanelRef}
                refreshing={this.state.refreshing}
                renamingId={this.state.renamingId}
                searchQuery={this.state.searchQuery}
                showMore={!this.state.searchQuery && this.state.moreToLoad}
                totalCount={this.state.contents.length}
                onDelete={this.handleDelete}
                onFilterChange={this.handleFilterChange}
                onInsert={this.handleInsert}
                onMore={this.handleMore}
                onRefresh={this.handleRefresh}
                onRenameCancel={this.handleRenameCancel}
                onRenameStart={this.handleRenameStart}
                onRenameSubmit={this.handleRenameSubmit}
                onResizePointerDown={this.handleResizePointerDown}
                onSearchChange={this.handleSearchChange}
                onToggle={this.handleToggle}
            />
        );
        return this.props.frame ? (
            <React.Fragment>
                {strip}
                <AfterRender onRender={this.handleShowLook} />
            </React.Fragment>
        ) : strip;
    }
}

Backpack.propTypes = {
    dragInfo: PropTypes.shape({
        currentOffset: PropTypes.shape({
            x: PropTypes.number,
            y: PropTypes.number
        }),
        dragType: PropTypes.string,
        dragging: PropTypes.bool,
        payload: PropTypes.object
    }),
    frame: PropTypes.shape({
        connect: PropTypes.func,
        drag: PropTypes.func,
        height: PropTypes.func,
        hold: PropTypes.func,
        insert: PropTypes.func,
        setLook: PropTypes.func
    }),
    host: PropTypes.string,
    intl: intlShape,
    isRtl: PropTypes.bool,
    onCloseAlert: PropTypes.func,
    onDrag: PropTypes.func,
    onShowAlert: PropTypes.func,
    token: PropTypes.string,
    username: PropTypes.string,
    vm: PropTypes.instanceOf(VM),
    workspaceMetrics: PropTypes.shape({
        targets: PropTypes.objectOf(PropTypes.object)
    })
};

Backpack.defaultProps = {
    dragInfo: {dragging: false, currentOffset: null},
    isRtl: false,
    onCloseAlert: () => {},
    onDrag: () => {},
    onShowAlert: () => {},
    workspaceMetrics: {targets: {}}
};

const getTokenAndUsername = state => {
    if (state.session && state.session.session && state.session.session.user) {
        return {
            token: state.session.session.user.token,
            username: state.session.session.user.username
        };
    }
    const tokenMatches = window.location.href.match(/[?&]token=([^&]*)&?/);
    const usernameMatches = window.location.href.match(/[?&]username=([^&]*)&?/);
    return {
        token: tokenMatches ? tokenMatches[1] : null,
        username: usernameMatches ? usernameMatches[1] : null
    };
};

const mapStateToProps = state => Object.assign(
    {
        dragInfo: state.scratchGui.assetDrag,
        isRtl: state.locales.isRtl,
        vm: state.scratchGui.vm,
        workspaceMetrics: state.scratchGui.workspaceMetrics
    },
    getTokenAndUsername(state)
);

const mapDispatchToProps = dispatch => ({
    onCloseAlert: alertId => dispatch(closeAlertWithId(alertId)),
    onDrag: drag => dispatch(updateAssetDrag(drag)),
    onShowAlert: alertId => dispatch(showStandardAlert(alertId))
});

export {Backpack, filterBackpackContents};
export default injectIntl(connect(mapStateToProps, mapDispatchToProps)(Backpack));
