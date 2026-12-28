import PropTypes from 'prop-types';
import React from 'react';
import {connect} from 'react-redux';
import bindAll from 'lodash.bindall';

import {closeProjectThemePrompt, setProjectThemeDontAskAgain} from '../reducers/mw-project-theme';
import {setTheme} from '../reducers/theme';
import {buildProjectTheme} from '../lib/themes/custom-themes.js';
import {ignoreProjectThemePrompt} from '../lib/project-theme-prompts.js';
import {laterComponent} from '../lib/lazy-with-retry.js';

const ProjectThemeModal = laterComponent(() => import('../components/mw-project-theme-modal/project-theme-modal.jsx'));

class MWProjectThemeModal extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleCancel',
            'handleApply'
        ]);
    }

    persistDontAskAgainIfNeeded () {
        if (!this.props.dontAskAgain || !this.props.promptKey) return;
        ignoreProjectThemePrompt(this.props.promptKey);
    }

    handleCancel () {
        this.persistDontAskAgainIfNeeded();
        this.props.onClose();
    }

    handleApply () {
        this.persistDontAskAgainIfNeeded();

        const theme = buildProjectTheme(this.props.mistwarpTheme);
        if (theme) this.props.onSetTheme(theme);
        this.props.onClose();
    }

    render () {
        if (!this.props.visible) return null;
        return (
            <ProjectThemeModal
                dontAskAgain={this.props.dontAskAgain}
                onDontAskAgainChange={this.props.onDontAskAgainChange}
                onCancel={this.handleCancel}
                onApply={this.handleApply}
            />
        );
    }
}

MWProjectThemeModal.propTypes = {
    visible: PropTypes.bool,
    mistwarpTheme: PropTypes.any,
    promptKey: PropTypes.string,
    dontAskAgain: PropTypes.bool,
    onDontAskAgainChange: PropTypes.func,
    onClose: PropTypes.func,
    onSetTheme: PropTypes.func
};

const mapStateToProps = state => ({
    visible: state.scratchGui.mwProjectTheme.visible,
    mistwarpTheme: state.scratchGui.mwProjectTheme.mistwarpTheme,
    promptKey: state.scratchGui.mwProjectTheme.promptKey,
    dontAskAgain: state.scratchGui.mwProjectTheme.dontAskAgain
});

const mapDispatchToProps = dispatch => ({
    onClose: () => dispatch(closeProjectThemePrompt()),
    onDontAskAgainChange: e => dispatch(setProjectThemeDontAskAgain(e.target.checked)),
    onSetTheme: theme => dispatch(setTheme(theme))
});

export default connect(
    mapStateToProps,
    mapDispatchToProps
)(MWProjectThemeModal);
