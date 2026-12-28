import PropTypes from 'prop-types';
import React from 'react';
import SelectMenu from '../dropdown/select-menu.jsx';
import Modal from '../../containers/windowed-modal.jsx';
import Box from '../box/box.jsx';
import ColorPicker from './color-picker.jsx';
import FancyCheckbox from '../tw-fancy-checkbox/checkbox.jsx';
import {defineMessages, injectIntl, intlShape, FormattedMessage} from 'react-intl';
import Button from '../button/button.jsx';

import booleanInputIcon from './icon--boolean-input.svg';
import textInputIcon from './icon--text-input.svg';
import labelIcon from './icon--label.svg';

import styles from './custom-procedures.css';

const messages = defineMessages({
    myblockModalTitle: {
        defaultMessage: 'Make a Block',
        description: 'Title for the modal where you create a custom block.',
        id: 'gui.customProcedures.myblockModalTitle'
    }
});

const CustomProcedures = props => (
    <Modal
        modal
        className={styles.modalContent}
        contentLabel={props.intl.formatMessage(messages.myblockModalTitle)}
        onRequestClose={props.onCancel}
        id="customProceduresModal"
        centered
        width={Math.min(720, window.innerWidth - 40)}
        height={Math.min(600, window.innerHeight - 40)}
        minWidth={Math.min(540, window.innerWidth - 40)}
        minHeight={440}
        maximizable={false}
    >
        <Box className={styles.container}>
            <Box
                className={styles.workspace}
                componentRef={props.componentRef}
            />
            {props.inputs.length > 1 && (
                <Box className={styles.order}>
                    <label htmlFor="custom-input-order">
                        <FormattedMessage
                            id="mw.inputOrder.move"
                            defaultMessage="Move"
                            description="Choose a custom block input or label to move"
                        />
                    </label>
                    <SelectMenu
                        id="custom-input-order"
                        className={styles.inputPicker}
                        options={props.inputs.map((text, index) => ({
                            label: `${index + 1}. ${text}`,
                            value: index
                        }))}
                        value={props.selected}
                        onChange={props.onSelectInput}
                    />
                    <button
                        type="button"
                        aria-disabled={props.selected === 0}
                        value="-1"
                        onClick={props.onMove}
                    >
                        <FormattedMessage
                            id="mw.inputOrder.earlier"
                            defaultMessage="Earlier"
                            description="Move one place toward the start of the custom block"
                        />
                    </button>
                    <button
                        type="button"
                        aria-disabled={props.selected === props.inputs.length - 1}
                        value="1"
                        onClick={props.onMove}
                    >
                        <FormattedMessage
                            id="mw.inputOrder.later"
                            defaultMessage="Later"
                            description="Move one place toward the end of the custom block"
                        />
                    </button>
                    <span
                        role="status"
                        className={styles.position}
                    >
                        <FormattedMessage
                            id="mw.inputOrder.position"
                            defaultMessage="{name}, position {position} of {count}"
                            description="Announce the new custom block input position"
                            values={{
                                name: props.inputs[props.selected],
                                position: props.selected + 1,
                                count: props.inputs.length
                            }}
                        />
                    </span>
                </Box>
            )}
            <Box className={styles.addButtons}>
                <button
                    type="button"
                    className={styles.addButton}
                    onClick={props.onAddTextNumber}
                >
                    <img
                        src={textInputIcon}
                        draggable={false}
                    />
                    <span className={styles.addButtonText}>
                        <span className={styles.addButtonLabel}>
                            <FormattedMessage
                                defaultMessage="Add an input"
                                description="Label for button to add a number/text input"
                                id="gui.customProcedures.addAnInputNumberText"
                            />
                        </span>
                        <span className={styles.addButtonType}>
                            <FormattedMessage
                                defaultMessage="number or text"
                                description="Description of the number or text input type"
                                id="gui.customProcedures.numberTextType"
                            />
                        </span>
                    </span>
                </button>
                <button
                    type="button"
                    className={styles.addButton}
                    onClick={props.onAddBoolean}
                >
                    <img
                        src={booleanInputIcon}
                        draggable={false}
                    />
                    <span className={styles.addButtonText}>
                        <span className={styles.addButtonLabel}>
                            <FormattedMessage
                                defaultMessage="Add an input"
                                description="Label for button to add a boolean input"
                                id="gui.customProcedures.addAnInputBoolean"
                            />
                        </span>
                        <span className={styles.addButtonType}>
                            <FormattedMessage
                                defaultMessage="boolean"
                                description="Description of the boolean input type"
                                id="gui.customProcedures.booleanType"
                            />
                        </span>
                    </span>
                </button>
                <button
                    type="button"
                    className={styles.addButton}
                    onClick={props.onAddLabel}
                >
                    <img
                        src={labelIcon}
                        draggable={false}
                    />
                    <span className={styles.addButtonText}>
                        <span className={styles.addButtonLabel}>
                            <FormattedMessage
                                defaultMessage="Add a label"
                                description="Label for button to add a label"
                                id="gui.customProcedures.addALabel"
                            />
                        </span>
                        <span className={styles.addButtonType}>
                            <FormattedMessage
                                defaultMessage="plain text"
                                description="Description of the label type"
                                id="gui.customProcedures.labelType"
                            />
                        </span>
                    </span>
                </button>
            </Box>
            <label className={styles.warpLabel}>
                <FancyCheckbox
                    checked={props.insertAfter}
                    onChange={props.onInsertAfter}
                />
                <FormattedMessage
                    id="mw.inputOrder.insertAfter"
                    defaultMessage="Insert new inputs after the selected input"
                    description="Where to add a new custom block input or label"
                />
            </label>
            <ColorPicker
                color={props.color}
                onColorChange={props.onColorChange}
            />
            <Box className={styles.footer}>
                <label className={styles.warpLabel}>
                    <FancyCheckbox
                        checked={props.warp}
                        onChange={props.onToggleWarp}
                    />
                    <FormattedMessage
                        defaultMessage="Run without screen refresh"
                        description="Label for checkbox to run without screen refresh"
                        id="gui.customProcedures.runWithoutScreenRefresh"
                    />
                </label>
                <Box className={styles.footerButtons}>
                    <Button
                        variant="secondary"
                        onClick={props.onCancel}
                    >
                        <FormattedMessage
                            defaultMessage="Cancel"
                            description="Label for button to cancel custom procedure edits"
                            id="gui.customProcedures.cancel"
                        />
                    </Button>
                    <Button
                        variant="primary"
                        disabled={props.emptyName}
                        onClick={props.onOk}
                    >
                        <FormattedMessage
                            defaultMessage="OK"
                            description="Label for button to save new custom procedure"
                            id="gui.customProcedures.ok"
                        />
                    </Button>
                </Box>
            </Box>
        </Box>
    </Modal>
);

CustomProcedures.propTypes = {
    color: PropTypes.string.isRequired,
    componentRef: PropTypes.func.isRequired,
    emptyName: PropTypes.bool,
    intl: intlShape,
    inputs: PropTypes.arrayOf(PropTypes.string).isRequired,
    selected: PropTypes.number.isRequired,
    insertAfter: PropTypes.bool.isRequired,
    onSelectInput: PropTypes.func.isRequired,
    onMove: PropTypes.func.isRequired,
    onInsertAfter: PropTypes.func.isRequired,
    onAddBoolean: PropTypes.func.isRequired,
    onAddLabel: PropTypes.func.isRequired,
    onAddTextNumber: PropTypes.func.isRequired,
    onCancel: PropTypes.func.isRequired,
    onColorChange: PropTypes.func.isRequired,
    onOk: PropTypes.func.isRequired,
    onToggleWarp: PropTypes.func.isRequired,
    warp: PropTypes.bool.isRequired
};

export default injectIntl(CustomProcedures);
