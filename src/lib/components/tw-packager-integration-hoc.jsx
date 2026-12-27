/* eslint-disable react/jsx-no-bind */
import React from 'react';
import {connect} from 'react-redux';
import PropTypes from 'prop-types';
import {getIsShowingProject} from '../../reducers/project-state';
import {openSimpleDialog} from '../../reducers/modals';
import PackagerWindow from '../../containers/packager.jsx';
import windowManager from '../../addons/window-system/window-manager';
import {
    backupCopy, isStayedInProjectError, lockedGuest, opensInFrame, prepareProjectSave, refreshProject
} from '../locked-editor.js';
import {isStudentSession} from '../rotur/student-flag.js';

const PackagerIntegrationHOC = WrappedComponent => {
    class PackagerIntegrationComponent extends React.Component {
        state = {open: false};

        handleClickPackager = () => {
            if (lockedGuest()) {
                lockedGuest().command('packageProject');
                return;
            }
            if (!this.props.canOpenPackager || isStudentSession()) return;
            const existing = windowManager.getWindow('mw-packager');
            if (existing) {
                existing.show();
                existing.bringToFront();
            }
            const {vm} = this.props;
            const read = opensInFrame(vm) && !backupCopy(vm) ? prepareProjectSave : refreshProject;
            return read(vm).then(() => this.setState({open: true}), error => {
                if (isStayedInProjectError(error)) return;
                if (!opensInFrame(vm) || backupCopy(vm)) this.setState({open: true});
                else this.props.onReadError(error);
            });
        };

        render () {
            const {canOpenPackager, confirm, onReadError, reduxProjectTitle, locale, vm, ...props} = this.props;
            return (<React.Fragment>
                <WrappedComponent
                    {...props}
                    vm={vm}
                    onClickPackager={isStudentSession() ? null : this.handleClickPackager}
                />
                {this.state.open && !isStudentSession() && <PackagerWindow
                    key={this.props.projectId || 'local'}
                    vm={vm}
                    projectTitle={reduxProjectTitle}
                    locale={locale}
                    confirm={confirm}
                    onClose={() => this.setState({open: false})}
                />}
            </React.Fragment>);
        }
    }
    PackagerIntegrationComponent.propTypes = {
        canOpenPackager: PropTypes.bool,
        confirm: PropTypes.func.isRequired,
        onReadError: PropTypes.func.isRequired,
        reduxProjectTitle: PropTypes.string,
        locale: PropTypes.string,
        projectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        vm: PropTypes.object
    };
    return connect(state => ({
        canOpenPackager: getIsShowingProject(state.scratchGui.projectState.loadingState),
        reduxProjectTitle: state.scratchGui.projectTitle,
        projectId: state.scratchGui.projectState.projectId,
        locale: state.locales.locale,
        vm: state.scratchGui.vm
    }), dispatch => ({
        onReadError: error => dispatch(openSimpleDialog({
            type: 'alert',
            title: 'Packager',
            message: error.message || String(error)
        })),
        confirm: (title, message) => new Promise(resolve => dispatch(openSimpleDialog({
            type: 'confirm',
            title,
            message,
            onOk: () => resolve(true),
            onCancel: () => resolve(false)
        })))
    }))(PackagerIntegrationComponent);
};

export default PackagerIntegrationHOC;
