import {attachPaper, getOnion, setOnion, subscribeOnion} from '../modules/paint-host';
import {squarePaintPicker} from '../modules/retired-addons';
import PropTypes from 'prop-types';
import React from 'react';
import bindAll from 'lodash.bindall';
import VM from 'scratch-vm';
import PaintEditor from '../lib/tw-scratch-paint';
import {inlineSvgFonts, sanitizeSvg} from '@turbowarp/scratch-svg-renderer';
import ErrorBoundaryHOC from '../lib/components/error-boundary-hoc.jsx';
import {openFontsModal} from '../reducers/modals';

import {connect} from 'react-redux';
import {Theme} from '../lib/themes/index.js';

let cachedSvgId = null;
let cachedSvgSource = null;
let cachedSanitizedSvg = null;
const sanitizeSvgOnce = (imageId, source) => {
    if (imageId !== cachedSvgId || source !== cachedSvgSource) {
        cachedSvgId = imageId;
        cachedSvgSource = source;
        cachedSanitizedSvg = sanitizeSvg.sanitizeSvgText(source);
    }
    return cachedSanitizedSvg;
};

class PaintEditorWrapper extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleUpdateImage',
            'handleUpdateName',
            'handleUpdateFonts',
            'fontInlineFn'
        ]);
        this.signature = '';
        this.frameSignature = () => {
            const {vm, selectedCostumeIndex: index} = this.props;
            const target = vm.editingTarget;
            if (!target) return;
            const {previous, next} = getOnion();
            const costumes = target.getCostumes();
            return JSON.stringify([target.id, index, costumes.length,
                costumes.slice(Math.max(0, index - previous), index + next + 1)
                    .map((c, offset) => (offset + Math.max(0, index - previous) === index ? null :
                        [c.assetId, c.skinId, !!c.asset, c.rotationCenterX, c.rotationCenterY]))]);
        };
        this.handleFrames = () => {
            if (!this.mounted || !getOnion().enabled) return;
            const signature = this.frameSignature();
            if (signature === this.signature) return;
            this.signature = signature;
            this.forceUpdate();
        };
        this.state = {
            fonts: this.props.vm.runtime.fontManager.getFonts()
        };
    }
    componentDidMount () {
        this.mounted = true;
        this.props.vm.on('targetsUpdate', this.handleFrames);
        this.props.vm.runtime.fontManager.on('change', this.handleUpdateFonts);
    }
    shouldComponentUpdate (nextProps, nextState) {
        return this.props.selectedCostumeIndex !== nextProps.selectedCostumeIndex ||
            this.props.imageId !== nextProps.imageId ||
            this.props.rtl !== nextProps.rtl ||
            this.props.name !== nextProps.name ||
            this.props.theme !== nextProps.theme ||
            this.props.customStageSize !== nextProps.customStageSize ||
            this.state.fonts !== nextState.fonts;
    }
    componentWillUnmount () {
        this.mounted = false;
        this.props.vm.removeListener('targetsUpdate', this.handleFrames);
        this.props.vm.runtime.fontManager.off('change', this.handleUpdateFonts);
    }
    handleUpdateFonts () {
        if (!this.mounted) return;
        this.setState({
            fonts: this.props.vm.runtime.fontManager.getFonts()
        });
    }
    handleUpdateName (name) {
        if (!name.trim()) return;
        this.props.vm.renameCostume(this.props.selectedCostumeIndex, name);
    }
    handleUpdateImage (isVector, image, rotationCenterX, rotationCenterY) {
        if (isVector) {
            this.props.vm.updateSvg(
                this.props.selectedCostumeIndex,
                image,
                rotationCenterX,
                rotationCenterY);
        } else {
            this.props.vm.updateBitmap(
                this.props.selectedCostumeIndex,
                image,
                rotationCenterX,
                rotationCenterY,
                2 /* bitmapResolution */);
        }
    }
    fontInlineFn (svgString) {
        return inlineSvgFonts(svgString, this.props.vm.renderer.customFonts);
    }
    render () {
        if (!this.props.imageId) return null;
        const {
            selectedCostumeIndex,
            vm,
            ...componentProps
        } = this.props;
        const target = vm.editingTarget;
        if (!target || !target.getCostumes()[selectedCostumeIndex]) return null;
        this.signature = this.frameSignature();
        const onion = {
            index: selectedCostumeIndex,
            get count () {
                return target.getCostumes().length;
            },
            get: getOnion,
            set: setOnion,
            subscribe: subscribeOnion,
            read: index => {
                if (target !== vm.editingTarget) return null;
                const frame = target.getCostumes()[index];
                if (!frame || !frame.asset) return null;
                const image = vm.getCostume(index);
                if (!image) return null;
                const vector = frame.dataFormat === 'svg';
                const pivot = {x: frame.rotationCenterX, y: frame.rotationCenterY};
                if (!vector) return {...pivot, src: image};
                const svg = this.fontInlineFn(sanitizeSvg.sanitizeSvgText(image));
                const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
                const [left, top, width, height] = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/)
                    .map(Number);
                const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
                return {
                    ...pivot,
                    vector,
                    src,
                    left,
                    top,
                    width: width > 0 ? width : null,
                    height: height > 0 ? height : null
                };
            }
        };
        const costume = vm.getCostume(selectedCostumeIndex);
        if (costume === null) return null;
        return (
            <PaintEditor
                {...componentProps}
                paintHost={{attachPaper, onion}}
                colorPickerPreference={squarePaintPicker}
                image={this.props.imageFormat === 'svg' ? sanitizeSvgOnce(this.props.imageId, costume) : costume}
                onUpdateImage={this.handleUpdateImage}
                onUpdateName={this.handleUpdateName}
                fontInlineFn={this.fontInlineFn}
                theme={this.props.theme.isDark() ? 'dark' : 'light'}
                customFonts={this.state.fonts}
                width={this.props.customStageSize.width}
                height={this.props.customStageSize.height}
            />
        );
    }
}

PaintEditorWrapper.propTypes = {
    customStageSize: PropTypes.shape({
        width: PropTypes.number,
        height: PropTypes.number
    }),
    onManageFonts: PropTypes.func.isRequired,
    imageFormat: PropTypes.string,
    imageId: PropTypes.string,
    theme: PropTypes.instanceOf(Theme),
    name: PropTypes.string,
    rotationCenterX: PropTypes.number,
    rotationCenterY: PropTypes.number,
    rtl: PropTypes.bool,
    selectedCostumeIndex: PropTypes.number.isRequired,
    vm: PropTypes.instanceOf(VM)
};

const mapStateToProps = (state, {selectedCostumeIndex}) => {
    const target = state.scratchGui.vm.editingTarget;
    const targetId = target && target.id;
    const costumes = target ? target.sprite.costumes : [];
    // Make sure the costume index doesn't go out of range.
    const index = selectedCostumeIndex < costumes.length ?
        selectedCostumeIndex : costumes.length - 1;
    const costume = costumes[index];
    return {
        customStageSize: state.scratchGui.customStageSize,
        name: costume && costume.name,
        rotationCenterX: costume && costume.rotationCenterX,
        rotationCenterY: costume && costume.rotationCenterY,
        imageFormat: costume && costume.dataFormat,
        imageId: targetId && costume ? `${targetId}${costume.skinId}` : null,
        rtl: state.locales.isRtl,
        selectedCostumeIndex: index,
        theme: state.scratchGui.theme.theme,
        vm: state.scratchGui.vm,
        zoomLevelId: targetId
    };
};

const mapDispatchToProps = dispatch => ({
    onManageFonts: () => dispatch(openFontsModal())
});

export default ErrorBoundaryHOC('paint')(connect(
    mapStateToProps,
    mapDispatchToProps
)(PaintEditorWrapper));
