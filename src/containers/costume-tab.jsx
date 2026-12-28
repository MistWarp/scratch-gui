import PropTypes from 'prop-types';
import React from 'react';
import bindAll from 'lodash.bindall';
import {defineMessages, intlShape, injectIntl} from 'react-intl';
import VM from 'scratch-vm';

import AssetPanel from '../components/asset-panel/asset-panel.jsx';
import PaintEditorWrapper from './paint-editor-wrapper.jsx';
import {connect} from 'react-redux';
import {uploadCostumes} from '../lib/asset-upload.js';
import errorBoundaryHOC from '../lib/components/error-boundary-hoc.jsx';
import DragConstants from '../lib/constants/drag-constants';
import {emptyCostume} from '../lib/utils/empty-assets';
import sharedMessages from '../lib/constants/shared-messages';
import downloadBlob from '../lib/utils/download-blob';
import {projectFilename} from '../lib/utils/safe-filename.js';

import {
    openCostumeLibrary,
    openBackdropLibrary
} from '../reducers/modals';

import {
    activateTab,
    consumeCostumeRequest,
    SOUNDS_TAB_INDEX
} from '../reducers/editor-tab';

import {setRestore} from '../reducers/restore-deletion';
import {showStandardAlert, closeAlertWithId} from '../reducers/alerts';

import addLibraryBackdropIcon from '../components/asset-panel/icon--add-backdrop-lib.svg';
import addLibraryCostumeIcon from '../components/asset-panel/icon--add-costume-lib.svg';
import fileUploadIcon from '../components/action-menu/icon--file-upload.svg';
import paintIcon from '../components/action-menu/icon--paint.svg';
import surpriseIcon from '../components/action-menu/icon--surprise.svg';
import searchIcon from '../components/action-menu/icon--search.svg';

import {getCostumeLibrary, getBackdropLibrary} from '../lib/libraries/tw-async-libraries';
import CollaborationService from '../lib/collaboration/index.js';
import {moveToTopBottomToggle} from '../modules/retired-addons';

let messages = defineMessages({
    addLibraryBackdropMsg: {
        defaultMessage: 'Choose a Backdrop',
        description: 'Button to add a backdrop in the editor tab',
        id: 'gui.costumeTab.addBackdropFromLibrary'
    },
    addLibraryCostumeMsg: {
        defaultMessage: 'Choose a Costume',
        description: 'Button to add a costume in the editor tab',
        id: 'gui.costumeTab.addCostumeFromLibrary'
    },
    addBlankCostumeMsg: {
        defaultMessage: 'Paint',
        description: 'Button to add a blank costume in the editor tab',
        id: 'gui.costumeTab.addBlankCostume'
    },
    addSurpriseCostumeMsg: {
        defaultMessage: 'Surprise',
        description: 'Button to add a surprise costume in the editor tab',
        id: 'gui.costumeTab.addSurpriseCostume'
    },
    addFileBackdropMsg: {
        defaultMessage: 'Upload Backdrop',
        description: 'Button to add a backdrop by uploading a file in the editor tab',
        id: 'gui.costumeTab.addFileBackdrop'
    },
    addFileCostumeMsg: {
        defaultMessage: 'Upload Costume',
        description: 'Button to add a costume by uploading a file in the editor tab',
        id: 'gui.costumeTab.addFileCostume'
    }
});

messages = {...messages, ...sharedMessages};

class CostumeTab extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleSelectCostume',
            'handleDeleteCostume',
            'handleDuplicateCostume',
            'handleExportCostume',
            'handleMoveCostumeToTop',
            'handleMoveCostumeToBottom',
            'handleMoveToTopBottomChange',
            'handleNewCostume',
            'handleNewBlankCostume',
            'handleSurpriseCostume',
            'handleSurpriseBackdrop',
            'handleFileUploadClick',
            'handleCostumeUpload',
            'handleDrop',
            'setFileInput'
        ]);
        const {
            editingTarget,
            sprites,
            stage
        } = props;
        const target = editingTarget && sprites[editingTarget] ? sprites[editingTarget] : stage;
        this.state = {
            selectedCostumeIndex: target && target.currentCostume ? target.currentCostume : 0,
            moveToTopBottom: moveToTopBottomToggle.get()
        };
        this.deletingCostumes = new Set();
    }
    componentDidMount () {
        this.unsubscribeMoveToTopBottom = moveToTopBottomToggle.subscribe(this.handleMoveToTopBottomChange);
        this.applyRequestedCostume();
    }
    UNSAFE_componentWillReceiveProps (nextProps) {
        const {
            editingTarget,
            sprites,
            stage
        } = nextProps;

        const target = editingTarget && sprites[editingTarget] ? sprites[editingTarget] : stage;
        if (!target || !target.costumes) {
            return;
        }

        const oldTarget = this.props.editingTarget && this.props.sprites[this.props.editingTarget] ?
            this.props.sprites[this.props.editingTarget] : this.props.stage;
        if (this.props.editingTarget !== editingTarget ||
            !oldTarget || oldTarget.costumeCount !== target.costumeCount) {
            this.deletingCostumes.clear();
        }

        if (this.props.editingTarget === editingTarget) {
            // If costumes have been added or removed, change costumes to the editing target's
            // current costume.
            // @todo: Find and switch to the index of the costume that is new. This is blocked by
            // https://github.com/LLK/scratch-vm/issues/967
            // Right now, you can land on the wrong costume if a costume changing script is running.
            if (!oldTarget || oldTarget.costumeCount !== target.costumeCount) {
                this.setState({selectedCostumeIndex: target.currentCostume});
            }
        } else {
            // If switching editing targets, update the costume index
            this.setState({selectedCostumeIndex: target.currentCostume});
        }
    }
    componentDidUpdate (prevProps) {
        if (prevProps.requestedCostume !== this.props.requestedCostume) this.applyRequestedCostume();
    }
    componentWillUnmount () {
        this.unsubscribeMoveToTopBottom();
    }
    handleMoveToTopBottomChange (enabled) {
        this.setState({moveToTopBottom: enabled});
    }
    applyRequestedCostume () {
        const {requestedCostume} = this.props;
        if (!requestedCostume) return;
        this.props.onConsumeCostumeRequest(requestedCostume.nonce);
        const target = this.props.vm.editingTarget;
        if (!target || requestedCostume.targetId !== target.id) return;
        if (requestedCostume.index >= target.getCostumes().length) return;
        this.handleSelectCostume(requestedCostume.index);
    }
    handleSelectCostume (costumeIndex) {
        if (this.props.vm.editingCommands && this.props.vm.editingCommands.handler) {
            this.props.vm.editingCommands.request('selectCostume', [costumeIndex]);
        } else this.props.vm.editingTarget.setCostume(costumeIndex);
        this.setState({selectedCostumeIndex: costumeIndex});
        CollaborationService.getInstance().setActivity({assetIndex: costumeIndex});
    }
    handleDeleteCostume (costumeIndex) {
        if (!this.deletingCostumes) this.deletingCostumes = new Set();
        if (this.deletingCostumes.has(costumeIndex)) return false;
        this.deletingCostumes.add(costumeIndex);
        try {
            const restoreCostumeFun = this.props.vm.deleteCostume(costumeIndex);
            this.props.dispatchUpdateRestore({
                restoreFun: restoreCostumeFun,
                deletedItem: 'Costume'
            });
            return true;
        } catch (error) {
            this.deletingCostumes.delete(costumeIndex);
            this.props.onShowDeleteError(error);
            return false;
        }
    }
    handleDuplicateCostume (costumeIndex) {
        try {
            return Promise.resolve(this.props.vm.duplicateCostume(costumeIndex))
                .catch(this.props.onShowImportError);
        } catch (error) {
            this.props.onShowImportError(error);
            return Promise.resolve(false);
        }
    }
    handleExportCostume (costumeIndex) {
        try {
            const item = this.props.vm.editingTarget.sprite.costumes[costumeIndex];
            const blob = new Blob([
                this.props.vm.getExportedCostume(item)
            ], {type: item.asset.assetType.contentType});
            downloadBlob(projectFilename(item.name, 'Costume', item.asset.dataFormat), blob);
        } catch (error) {
            this.props.onShowExportError(error);
        }
    }
    moveCostume (costumeIndex, newIndex) {
        const target = this.props.vm.editingTarget;
        if (!target) return;
        const index = Math.min(newIndex, target.getCostumes().length - 1);
        const previous = target.getCostumes()[index];
        if (!this.props.vm.reorderCostume(target.id, costumeIndex, newIndex)) return;
        if (target.getCostumes()[index] === previous) return;
        this.props.vm.emitTargetsUpdate();
        this.handleSelectCostume(index);
    }
    handleMoveCostumeToTop (costumeIndex) {
        this.moveCostume(costumeIndex, 0);
    }
    handleMoveCostumeToBottom (costumeIndex) {
        this.moveCostume(costumeIndex, Number.MAX_SAFE_INTEGER);
    }
    handleNewCostume (costume, fromCostumeLibrary, targetId) {
        const costumes = Array.isArray(costume) ? costume : [costume];

        return Promise.all(costumes.map(c => {
            if (fromCostumeLibrary) {
                if (targetId) {
                    return this.props.vm.addCostume(c.md5, c, targetId, 2);
                }
                return this.props.vm.addCostumeFromLibrary(c.md5, c);
            }
            // If targetId is falsy, VM should default it to editingTarget.id
            // However, targetId should be provided to prevent #5876,
            // if making new costume takes a while
            return this.props.vm.addCostume(c.md5, c, targetId);
        }));
    }
    handleNewBlankCostume () {
        const targetId = this.props.vm.editingTarget.id;
        const name = this.props.vm.editingTarget.isStage ?
            this.props.intl.formatMessage(messages.backdrop, {index: 1}) :
            this.props.intl.formatMessage(messages.costume, {index: 1});
        return this.handleNewCostume(emptyCostume(name), false, targetId).catch(this.props.onShowImportError);
    }
    async handleSurpriseCostume () {
        const targetId = this.props.vm.editingTarget.id;
        try {
            const costumeLibraryContent = await getCostumeLibrary();
            const item = costumeLibraryContent[Math.floor(Math.random() * costumeLibraryContent.length)];
            if (!item) throw new Error('No costumes are available');
            const vmCostume = {
                name: item.name,
                md5: item.md5ext,
                rotationCenterX: item.rotationCenterX,
                rotationCenterY: item.rotationCenterY,
                bitmapResolution: item.bitmapResolution,
                skinId: null
            };
            await this.handleNewCostume(vmCostume, true /* fromCostumeLibrary */, targetId);
        } catch (error) {
            this.props.onShowImportError(error);
        }
    }
    async handleSurpriseBackdrop () {
        const targetId = this.props.vm.editingTarget.id;
        try {
            const backdropLibraryContent = await getBackdropLibrary();
            const item = backdropLibraryContent[Math.floor(Math.random() * backdropLibraryContent.length)];
            if (!item) throw new Error('No backdrops are available');
            const vmCostume = {
                name: item.name,
                md5: item.md5ext,
                rotationCenterX: item.rotationCenterX,
                rotationCenterY: item.rotationCenterY,
                bitmapResolution: item.bitmapResolution,
                skinId: null
            };
            await this.handleNewCostume(vmCostume, false, targetId);
        } catch (error) {
            this.props.onShowImportError(error);
        }
    }
    handleCostumeUpload (e) {
        return uploadCostumes({
            vm: this.props.vm,
            files: e.target,
            targetId: this.props.vm.editingTarget.id,
            onStart: this.props.onShowImporting,
            onEnd: this.props.onCloseImporting,
            onError: this.props.onShowImportError
        });
    }
    handleFileUploadClick () {
        if (!this.fileInput) return false;
        this.fileInput.click();
        return true;
    }
    handleDrop (dropInfo) {
        if (dropInfo.dragType === DragConstants.COSTUME) {
            const sprite = this.props.vm.editingTarget.sprite;
            const activeCostume = sprite.costumes[this.state.selectedCostumeIndex];
            this.props.vm.reorderCostume(this.props.vm.editingTarget.id,
                dropInfo.index, dropInfo.newIndex);
            this.setState({selectedCostumeIndex: sprite.costumes.indexOf(activeCostume)});
        } else if (dropInfo.dragType === DragConstants.BACKPACK_COSTUME) {
            return this.props.vm.addCostume(dropInfo.payload.body, {
                name: dropInfo.payload.name
            }).catch(this.props.onShowImportError);
        } else if (dropInfo.dragType === DragConstants.BACKPACK_SOUND) {
            this.props.onActivateSoundsTab();
            return this.props.vm.addSound({
                md5: dropInfo.payload.body,
                name: dropInfo.payload.name
            }).catch(this.props.onShowImportError);
        }
    }
    setFileInput (input) {
        this.fileInput = input;
    }
    formatCostumeDetails (size, optResolution) {
        // If no resolution is given, assume that the costume is an SVG
        const resolution = optResolution ? optResolution : 1;
        // Convert size to stage units by dividing by resolution
        // Round up width and height for scratch-flash compatibility
        // https://github.com/LLK/scratch-flash/blob/9fbac92ef3d09ceca0c0782f8a08deaa79e4df69/src/ui/media/MediaInfo.as#L224-L237
        return `${Math.ceil(size[0] / resolution)} x ${Math.ceil(size[1] / resolution)}`;
    }
    render () {
        const {
            dispatchUpdateRestore, // eslint-disable-line no-unused-vars
            intl,
            isRtl,
            onNewLibraryBackdropClick,
            onNewLibraryCostumeClick,
            vm
        } = this.props;

        if (!vm.editingTarget) {
            return null;
        }

        const isStage = vm.editingTarget.isStage;
        const target = vm.editingTarget.sprite;

        const addLibraryMessage = isStage ? messages.addLibraryBackdropMsg : messages.addLibraryCostumeMsg;
        const addFileMessage = isStage ? messages.addFileBackdropMsg : messages.addFileCostumeMsg;
        const addSurpriseFunc = isStage ? this.handleSurpriseBackdrop : this.handleSurpriseCostume;
        const addLibraryFunc = isStage ? onNewLibraryBackdropClick : onNewLibraryCostumeClick;
        const addLibraryIcon = isStage ? addLibraryBackdropIcon : addLibraryCostumeIcon;

        const costumeData = target.costumes ? target.costumes.map(costume => ({
            name: costume.name,
            asset: costume.asset,
            details: costume.size ? this.formatCostumeDetails(costume.size, costume.bitmapResolution) : null,
            dragPayload: costume
        })) : [];
        return (
            <AssetPanel
                buttons={[
                    {
                        title: intl.formatMessage(addLibraryMessage),
                        img: addLibraryIcon,
                        onClick: addLibraryFunc
                    },
                    {
                        title: intl.formatMessage(addFileMessage),
                        img: fileUploadIcon,
                        onClick: this.handleFileUploadClick,
                        fileAccept: '.svg, .png, .bmp, .jpg, .jpeg, .jfif, .webp, .gif',
                        fileChange: this.handleCostumeUpload,
                        fileInput: this.setFileInput,
                        fileMultiple: true
                    },
                    {
                        title: intl.formatMessage(messages.addSurpriseCostumeMsg),
                        img: surpriseIcon,
                        onClick: addSurpriseFunc
                    },
                    {
                        title: intl.formatMessage(messages.addBlankCostumeMsg),
                        img: paintIcon,
                        onClick: this.handleNewBlankCostume
                    },
                    {
                        title: intl.formatMessage(addLibraryMessage),
                        img: searchIcon,
                        onClick: addLibraryFunc
                    }
                ]}
                dragType={DragConstants.COSTUME}
                isRtl={isRtl}
                items={costumeData}
                selectedItemIndex={this.state.selectedCostumeIndex}
                onDeleteClick={target && target.costumes && target.costumes.length > 1 ?
                    this.handleDeleteCostume : null}
                onDrop={this.handleDrop}
                onDuplicateClick={this.handleDuplicateCostume}
                onExportClick={this.handleExportCostume}
                onItemClick={this.handleSelectCostume}
                onMoveToBottomClick={this.state.moveToTopBottom ? this.handleMoveCostumeToBottom : null}
                onMoveToTopClick={this.state.moveToTopBottom ? this.handleMoveCostumeToTop : null}
            >
                {target.costumes ?
                    <PaintEditorWrapper
                        selectedCostumeIndex={this.state.selectedCostumeIndex}
                    /> :
                    null
                }
            </AssetPanel>
        );
    }
}

CostumeTab.propTypes = {
    onConsumeCostumeRequest: PropTypes.func.isRequired,
    requestedCostume: PropTypes.shape({
        targetId: PropTypes.string,
        index: PropTypes.number,
        nonce: PropTypes.number
    }),
    dispatchUpdateRestore: PropTypes.func,
    editingTarget: PropTypes.string,
    intl: intlShape,
    isRtl: PropTypes.bool,
    onActivateSoundsTab: PropTypes.func.isRequired,
    onCloseImporting: PropTypes.func.isRequired,
    onShowExportError: PropTypes.func.isRequired,
    onShowDeleteError: PropTypes.func.isRequired,
    onShowImportError: PropTypes.func.isRequired,
    onNewLibraryBackdropClick: PropTypes.func.isRequired,
    onNewLibraryCostumeClick: PropTypes.func.isRequired,
    onShowImporting: PropTypes.func.isRequired,
    sprites: PropTypes.shape({
        id: PropTypes.shape({
            costumes: PropTypes.arrayOf(PropTypes.shape({
                url: PropTypes.string,
                name: PropTypes.string.isRequired,
                skinId: PropTypes.number
            }))
        })
    }),
    stage: PropTypes.shape({
        sounds: PropTypes.arrayOf(PropTypes.shape({
            name: PropTypes.string.isRequired
        }))
    }),
    vm: PropTypes.instanceOf(VM)
};

const mapStateToProps = state => ({
    editingTarget: state.scratchGui.targets.editingTarget,
    isRtl: state.locales.isRtl,
    sprites: state.scratchGui.targets.sprites,
    stage: state.scratchGui.targets.stage,
    dragging: state.scratchGui.assetDrag.dragging,
    requestedCostume: state.scratchGui.editorTab.requestedCostume
});

const mapDispatchToProps = dispatch => ({
    onConsumeCostumeRequest: nonce => dispatch(consumeCostumeRequest(nonce)),
    onActivateSoundsTab: () => dispatch(activateTab(SOUNDS_TAB_INDEX)),
    onNewLibraryBackdropClick: e => {
        e.preventDefault();
        dispatch(openBackdropLibrary());
    },
    onNewLibraryCostumeClick: e => {
        e.preventDefault();
        dispatch(openCostumeLibrary());
    },
    dispatchUpdateRestore: restoreState => {
        dispatch(setRestore(restoreState));
    },
    onCloseImporting: () => dispatch(closeAlertWithId('importingAsset')),
    onShowImporting: () => dispatch(showStandardAlert('importingAsset')),
    onShowExportError: () => dispatch(showStandardAlert('assetExportError')),
    onShowDeleteError: () => dispatch(showStandardAlert('assetDeleteError')),
    onShowImportError: () => dispatch(showStandardAlert('assetImportError'))
});

export default errorBoundaryHOC('Costume Tab')(
    injectIntl(connect(
        mapStateToProps,
        mapDispatchToProps
    )(CostumeTab))
);

export {CostumeTab};
