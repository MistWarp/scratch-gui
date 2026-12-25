import {defineMessages, FormattedMessage, injectIntl, intlShape} from 'react-intl';
import PropTypes from 'prop-types';
import React from 'react';
import Button from '../button/button.jsx';

import Modal from '../../containers/windowed-modal.jsx';
import FancyCheckbox from '../tw-fancy-checkbox/checkbox.jsx';
import windowStyles from '../../css/window.css';

const messages = defineMessages({
    title: {
        defaultMessage: 'Custom Theme',
        description: 'Title of modal that appears when a project has a stored theme',
        id: 'mw.projectThemeModal.title'
    }
});

const ProjectThemeModal = props => (
    <Modal
        onRequestClose={props.onCancel}
        contentLabel={props.intl.formatMessage(messages.title)}
        id="mwProjectThemeModal"
        resizable={false}
        maximizable={false}
        fitContent
        width={440}
    >
        <div className={windowStyles.body}>
            <p>
                <FormattedMessage
                    defaultMessage="This project has a custom theme. Would you like to apply it?"
                    description="Prompt shown when a project contains a stored MistWarp theme"
                    id="mw.projectThemeModal.prompt"
                />
            </p>

            <label className={windowStyles.choice}>
                <FancyCheckbox
                    checked={props.dontAskAgain}
                    onChange={props.onDontAskAgainChange}
                />
                <FormattedMessage
                    defaultMessage="Do not ask again"
                    description="Checkbox in the project theme prompt modal"
                    id="mw.projectThemeModal.doNotAskAgain"
                />
            </label>

            <div className={windowStyles.footer}>
                <Button
                    variant="secondary"
                    onClick={props.onCancel}
                >
                    <FormattedMessage
                        defaultMessage="Keep current theme"
                        description="Cancel button in the project theme prompt modal"
                        id="mw.projectThemeModal.cancel"
                    />
                </Button>
                <Button
                    variant="primary"
                    onClick={props.onApply}
                >
                    <FormattedMessage
                        defaultMessage="Apply theme"
                        description="Apply button in the project theme prompt modal"
                        id="mw.projectThemeModal.apply"
                    />
                </Button>
            </div>
        </div>
    </Modal>
);

ProjectThemeModal.propTypes = {
    intl: intlShape,
    dontAskAgain: PropTypes.bool,
    onDontAskAgainChange: PropTypes.func,
    onCancel: PropTypes.func,
    onApply: PropTypes.func
};

export default injectIntl(ProjectThemeModal);
