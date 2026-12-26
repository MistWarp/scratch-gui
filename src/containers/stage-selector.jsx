import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import {intlShape, injectIntl} from 'react-intl';

import {connect} from 'react-redux';
import {openBackdropLibrary} from '../reducers/modals';
import {activateTab, COSTUMES_TAB_INDEX} from '../reducers/editor-tab';
import {showStandardAlert, closeAlertWithId} from '../reducers/alerts';
import {setHoveredSprite} from '../reducers/hovered-target';
import DragConstants from '../lib/constants/drag-constants';
import DropAreaHOC from '../lib/components/drop-area-hoc.jsx';
import ThrottledPropertyHOC from '../lib/components/throttled-property-hoc.jsx';
import {emptyCostume} from '../lib/utils/empty-assets';
import sharedMessages from '../lib/constants/shared-messages';
import {fetchCode} from '../lib/api/backpack';
import {getEventXY} from '../lib/utils/touch';

import StageSelectorComponent from '../components/stage-selector/stage-selector.jsx';

import {getBackdropLibrary} from '../lib/libraries/tw-async-libraries';
import {uploadCostumes} from '../lib/asset-upload.js';
import {placeInViewport} from '../lib/backpack/code-payload.js';
import log from '../lib/utils/log';

const dragTypes = [
    DragConstants.COSTUME,
    DragConstants.SOUND,
    DragConstants.BACKPACK_COSTUME,
    DragConstants.BACKPACK_SOUND,
    DragConstants.BACKPACK_CODE
];

const DroppableThrottledStage = DropAreaHOC(dragTypes)(
    ThrottledPropertyHOC('url', 500)(StageSelectorComponent)
);

class StageSelector extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleClick',
            'handleNewBackdrop',
            'handleSurpriseBackdrop',
            'handleEmptyBackdrop',
            'addBackdropFromLibraryItem',
            'handleFileUploadClick',
            'handleBackdropUpload',
            'handleMouseEnter',
            'handleMouseLeave',
            'handleTouchEnd',
            'handleDrop',
            'setFileInput',
            'setRef'
        ]);
    }
    componentDidMount () {
        document.addEventListener('touchend', this.handleTouchEnd);
    }
    componentWillUnmount () {
        document.removeEventListener('touchend', this.handleTouchEnd);
    }
    handleTouchEnd (e) {
        if (!this.ref) return;
        const {x, y} = getEventXY(e);
        const {top, left, bottom, right} = this.ref.getBoundingClientRect();
        if (x >= left && x <= right && y >= top && y <= bottom) {
            this.handleMouseEnter();
        }
    }
    addBackdropFromLibraryItem (item, shouldActivateTab = true) {
        const vmBackdrop = {
            name: item.name,
            md5: item.md5ext,
            rotationCenterX: item.rotationCenterX,
            rotationCenterY: item.rotationCenterY,
            bitmapResolution: item.bitmapResolution,
            skinId: null
        };
        return this.handleNewBackdrop(vmBackdrop, shouldActivateTab);
    }
    handleClick () {
        this.props.onSelect(this.props.id);
    }
    handleNewBackdrop (backdrops_, shouldActivateTab = true) {
        const backdrops = Array.isArray(backdrops_) ? backdrops_ : [backdrops_];
        return Promise.all(backdrops.map(backdrop =>
            this.props.vm.addBackdrop(backdrop.md5, backdrop)
        )).then(() => {
            if (shouldActivateTab) {
                return this.props.onActivateTab(COSTUMES_TAB_INDEX);
            }
        });
    }
    async handleSurpriseBackdrop (e) {
        e.stopPropagation(); // Prevent click from falling through to selecting stage.
        try {
            const backdropLibraryContent = await getBackdropLibrary();
            // @todo should this not add a backdrop you already have?
            const item = backdropLibraryContent[Math.floor(Math.random() * backdropLibraryContent.length)];
            if (!item) throw new Error('No backdrops are available');
            await this.addBackdropFromLibraryItem(item, false);
        } catch (error) {
            this.props.onShowImportError(error);
        }
    }
    handleEmptyBackdrop (e) {
        e.stopPropagation(); // Prevent click from falling through to stage selector, select it manually below
        this.props.vm.setEditingTarget(this.props.id);
        this.handleNewBackdrop(emptyCostume(this.props.intl.formatMessage(sharedMessages.backdrop, {index: 1})))
            .catch(this.props.onShowImportError);
    }
    handleBackdropUpload (e) {
        this.props.vm.setEditingTarget(this.props.id);
        return uploadCostumes({
            vm: this.props.vm,
            files: e.target,
            targetId: this.props.id,
            isBackdrop: true,
            onStart: this.props.onShowImporting,
            onEnd: this.props.onCloseImporting,
            onError: this.props.onShowImportError
        }).then(results => {
            if (results.some(Boolean)) this.props.onActivateTab(COSTUMES_TAB_INDEX);
        });
    }
    handleFileUploadClick (e) {
        e.stopPropagation(); // Prevent click from selecting the stage, that is handled manually in backdrop upload
        this.fileInput.click();
    }
    handleMouseEnter () {
        // Ensure id is a string before passing to dispatchSetHoveredSprite
        const spriteId = typeof this.props.id === 'string' ? this.props.id : String(this.props.id);
        this.props.dispatchSetHoveredSprite(spriteId);
    }
    handleMouseLeave () {
        this.props.dispatchSetHoveredSprite(null);
    }
    async handleDrop (dragInfo) {
        try {
            if (dragInfo.dragType === DragConstants.COSTUME) {
                await this.props.vm.shareCostumeToTarget(dragInfo.index, this.props.id);
            } else if (dragInfo.dragType === DragConstants.SOUND) {
                await this.props.vm.shareSoundToTarget(dragInfo.index, this.props.id);
            } else if (dragInfo.dragType === DragConstants.BACKPACK_COSTUME) {
                await this.props.vm.addCostume(dragInfo.payload.body, {
                    name: dragInfo.payload.name
                }, this.props.id);
            } else if (dragInfo.dragType === DragConstants.BACKPACK_SOUND) {
                await this.props.vm.addSound({
                    md5: dragInfo.payload.body,
                    name: dragInfo.payload.name
                }, this.props.id);
            } else if (dragInfo.dragType === DragConstants.BACKPACK_CODE) {
                const payload = await fetchCode(dragInfo.payload.bodyUrl);
                const centered = placeInViewport(
                    payload,
                    this.props.getWorkspaceMetrics().targets[this.props.id],
                    this.props.isRtl
                );
                await this.props.vm.shareBlocksToTarget(centered, this.props.id);
                this.props.vm.refreshWorkspace();
            }
        } catch (error) {
            log.error(error);
            this.props.onShowImportError();
        }
    }
    setFileInput (input) {
        this.fileInput = input;
    }
    setRef (ref) {
        this.ref = ref;
    }
    render () {
        const {
            asset, dispatchSetHoveredSprite, id, intl,
            onActivateTab, onSelect, onShowImporting, onCloseImporting,
            onShowImportError,
            isRtl, getWorkspaceMetrics,
            ...componentProps
        } = this.props;
        return (
            <DroppableThrottledStage
                componentRef={this.setRef}
                fileInputRef={this.setFileInput}
                onBackdropFileUpload={this.handleBackdropUpload}
                onBackdropFileUploadClick={this.handleFileUploadClick}
                onClick={this.handleClick}
                onDrop={this.handleDrop}
                onEmptyBackdropClick={this.handleEmptyBackdrop}
                onMouseEnter={this.handleMouseEnter}
                onMouseLeave={this.handleMouseLeave}
                onSurpriseBackdropClick={this.handleSurpriseBackdrop}
                {...componentProps}
            />
        );
    }
}
StageSelector.propTypes = {
    ...StageSelectorComponent.propTypes,
    id: PropTypes.string,
    intl: intlShape.isRequired,
    isRtl: PropTypes.bool,
    onCloseImporting: PropTypes.func,
    onShowImportError: PropTypes.func,
    onSelect: PropTypes.func,
    onShowImporting: PropTypes.func,
    getWorkspaceMetrics: PropTypes.func
};

const dataURIs = new WeakMap();

const getDataURI = asset => {
    let entry = dataURIs.get(asset);
    if (!entry || entry.data !== asset.data || entry.assetId !== asset.assetId) {
        entry = {data: asset.data, assetId: asset.assetId, url: asset.encodeDataURI()};
        dataURIs.set(asset, entry);
    }
    return entry.url;
};

const mapStateToProps = (state, {asset, id}) => ({
    isRtl: state.locales.isRtl,
    url: asset && getDataURI(asset),
    vm: state.scratchGui.vm,
    receivedBlocks: state.scratchGui.hoveredTarget.receivedBlocks &&
            state.scratchGui.hoveredTarget.sprite === id,
    raised: state.scratchGui.blockDrag
});

const mapDispatchToProps = dispatch => ({
    onNewBackdropClick: e => {
        e.stopPropagation();
        dispatch(openBackdropLibrary());
    },
    onActivateTab: tabIndex => {
        dispatch(activateTab(tabIndex));
    },
    dispatchSetHoveredSprite: spriteId => {
        dispatch(setHoveredSprite(spriteId));
    },
    onCloseImporting: () => dispatch(closeAlertWithId('importingAsset')),
    onShowImporting: () => dispatch(showStandardAlert('importingAsset')),
    onShowImportError: () => dispatch(showStandardAlert('assetImportError'))
});

// Custom mergeProps to provide on-demand access to workspace metrics
const mergeProps = (stateProps, dispatchProps, ownProps) => ({
    ...stateProps,
    ...dispatchProps,
    ...ownProps,
    getWorkspaceMetrics: () => {
        // Access the store directly through the connect context
        // This avoids subscribing to workspace metrics changes
        const store = ownProps.store || (typeof window !== 'undefined' && window.ReduxStore);
        return store ? store.getState().scratchGui.workspaceMetrics : {};
    }
});

export default injectIntl(connect(
    mapStateToProps,
    mapDispatchToProps,
    mergeProps
)(StageSelector));

export {StageSelector};
