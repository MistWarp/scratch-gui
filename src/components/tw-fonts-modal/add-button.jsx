import React from 'react';
import PropTypes from 'prop-types';
import {FormattedMessage} from 'react-intl';
import Button from '../button/button.jsx';
import windowStyles from '../../css/window.css';

const AddButton = props => (
    <div className={windowStyles.footer}>
        <Button
            onClick={props.onClick}
            disabled={props.disabled}
            variant="primary"
        >
            <FormattedMessage
                defaultMessage="Add"
                description="Part of font management modal. This is the button that will actually add the font."
                id="tw.fonts.add"
            />
        </Button>
    </div>
);

AddButton.propTypes = {
    onClick: PropTypes.func.isRequired,
    disabled: PropTypes.bool
};

export default AddButton;
