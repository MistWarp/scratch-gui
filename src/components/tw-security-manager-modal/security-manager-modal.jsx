import classNames from 'classnames';
import {defineMessages, FormattedMessage, intlShape, injectIntl} from 'react-intl';
import PropTypes from 'prop-types';
import React from 'react';
import Button from '../button/button.jsx';
import Box from '../box/box.jsx';
import Modal from '../../containers/windowed-modal.jsx';
import SecurityModals from '../../lib/constants/security-manager.js';
import RecordAudio from './record-audio.jsx';
import RecordVideo from './record-video.jsx';
import Geolocate from './geolocate.jsx';
import UnsandboxedFromFile from './unsandboxed-from-file.jsx';
import DelayedMountPropertyHOC from './delayed-mount-property-hoc.jsx';
import windowStyles from '../../css/window.css';
import styles from './security-manager-modal.css';

const messages = defineMessages({
    title: {
        defaultMessage: 'Extension Security',
        // eslint-disable-next-line max-len
        description: 'Title of modal thats asks the user for permission to let the project use the microphone, camera, location, etc.',
        id: 'tw.securityManager.title'
    }
});

const noop = () => {};

const SecurityManagerModalComponent = props => (
    <Modal
        modal
        fitContent
        width={480}
        onRequestClose={props.enableButtons ? props.onDenied : noop}
        contentLabel={props.intl.formatMessage(messages.title)}
        id="securitymanagermodal"
    >
        <Box className={classNames(windowStyles.body, styles.body)}>
            {props.type === SecurityModals.RecordAudio ? (
                <RecordAudio {...props.data} />
            ) : props.type === SecurityModals.RecordVideo ? (
                <RecordVideo {...props.data} />
            ) : props.type === SecurityModals.Geolocate ? (
                <Geolocate {...props.data} />
            ) : props.type === SecurityModals.UnsandboxedFromFile ? (
                <UnsandboxedFromFile {...props.data} />
            ) : null}

            <Box className={styles.projectActions}>
                <div className={styles.projectActionsTitle}>
                    <FormattedMessage
                        defaultMessage="For future requests"
                        description="Heading above options which apply to all permission requests from a project"
                        id="mw.securityManager.futureRequests"
                    />
                </div>
                <div className={styles.projectActionsDescription}>
                    <FormattedMessage
                        defaultMessage="Stop this project from asking for any more permissions."
                        description="Explanation of the project-wide deny option"
                        id="mw.securityManager.futureRequestsDeny"
                    />
                </div>
                <Box className={styles.projectButtons}>
                    <Button
                        variant="dangerOutline"
                        onClick={props.onBlocked}
                        disabled={!props.enableButtons}
                    >
                        <FormattedMessage
                            defaultMessage="Always deny requests"
                            description="Button permanently denying future permission prompts from the current project"
                            id="mw.securityManager.blockProject"
                        />
                    </Button>
                </Box>
            </Box>

            <Box className={styles.buttons}>
                <Button
                    variant="secondary"
                    onClick={props.onDenied}
                    disabled={!props.enableButtons}
                >
                    {props.type === SecurityModals.UnsandboxedFromFile ? (
                        <FormattedMessage
                            defaultMessage="Don't run"
                            description="Button refusing to run potentially dangerous project code"
                            id="mw.securityManager.dontRun"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Deny"
                            description="Button denying a project capability"
                            id="tw.securityManager.deny"
                        />
                    )}
                </Button>
                <Button
                    variant="primary"
                    onClick={props.onAllowed}
                    disabled={!props.enableButtons}
                >
                    {props.type === SecurityModals.UnsandboxedFromFile ? (
                        <FormattedMessage
                            defaultMessage="Run with full access"
                            description="Button allowing project code to run outside the sandbox"
                            id="mw.securityManager.runFullAccess"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Allow"
                            description="Button allowing a project capability"
                            id="tw.securityManager.allow"
                        />
                    )}
                </Button>
            </Box>
        </Box>
    </Modal>
);

SecurityManagerModalComponent.propTypes = {
    intl: intlShape,
    type: PropTypes.oneOf(Object.values(SecurityModals)),
    enableButtons: PropTypes.bool,
    // Each modal may have different type of data
    // eslint-disable-next-line react/forbid-prop-types
    data: PropTypes.object.isRequired,
    onAllowed: PropTypes.func.isRequired,
    onBlocked: PropTypes.func.isRequired,
    onDenied: PropTypes.func.isRequired
};

// Prevent accidentally pressing buttons immediately when a prompt appears.

// grr no
const BUTTON_DELAY = 10;
const DEVICE_BUTTON_DELAY = 500;
const DEVICE_TYPES = [SecurityModals.Geolocate, SecurityModals.RecordAudio, SecurityModals.RecordVideo];
const buttonDelay = ({type}) => (DEVICE_TYPES.includes(type) ? DEVICE_BUTTON_DELAY : BUTTON_DELAY);

export default DelayedMountPropertyHOC(injectIntl(SecurityManagerModalComponent), buttonDelay, {
    enableButtons: true
});
