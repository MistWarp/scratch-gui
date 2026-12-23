import PropTypes from 'prop-types';
import {useState} from 'react';
import {connect} from 'react-redux';
import VM from 'scratch-vm';

import {prepareStageRenderer} from '../lib/stage-renderer.js';
import {isRendererSupported} from '../lib/utils/tw-environment-support-prober.js';
import {setHighQualityPenState} from '../reducers/tw';

const StageRenderer = ({customStageSize, onHighQualityPenChanged, vm}) => {
    useState(() => isRendererSupported() && prepareStageRenderer({customStageSize, onHighQualityPenChanged, vm}));
    return null;
};

StageRenderer.propTypes = {
    customStageSize: PropTypes.shape({
        height: PropTypes.number.isRequired,
        width: PropTypes.number.isRequired
    }).isRequired,
    onHighQualityPenChanged: PropTypes.func.isRequired,
    vm: PropTypes.instanceOf(VM).isRequired
};

const mapStateToProps = state => ({
    customStageSize: state.scratchGui.customStageSize
});

const mapDispatchToProps = dispatch => ({
    onHighQualityPenChanged: enabled => dispatch(setHighQualityPenState(enabled))
});

export default connect(mapStateToProps, mapDispatchToProps)(StageRenderer);
