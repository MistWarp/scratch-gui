import classNames from 'classnames';
import {defineMessages, FormattedMessage, intlShape, injectIntl} from 'react-intl';
import PropTypes from 'prop-types';
import React from 'react';
import Button from '../button/button.jsx';
import Box from '../box/box.jsx';
import Modal from '../../containers/windowed-modal.jsx';
import FileInput from './file-input.jsx';
import windowStyles from '../../css/window.css';

const messages = defineMessages({
    title: {
        defaultMessage: 'Load Custom Extension',
        description: 'Title of custom extension menu',
        id: 'tw.customExtensionModal.title'
    }
});

const CustomExtensionModal = props => (
    <Modal
        fitContent
        width={520}
        onRequestClose={props.onClose}
        contentLabel={props.intl.formatMessage(messages.title)}
        id="customExtensionModal"
    >
        <Box
            className={windowStyles.body}
            onDragOver={props.onDragOver}
            onDragLeave={props.onDragLeave}
            onDrop={props.onDrop}
        >
            <div className={windowStyles.tabs}>
                <button
                    type="button"
                    className={windowStyles.tab}
                    aria-pressed={props.type === 'url'}
                    disabled={props.loading}
                    onClick={props.onSwitchToURL}
                >
                    <FormattedMessage
                        defaultMessage="URL"
                        // eslint-disable-next-line max-len
                        description="Button to choose to load an extension from a remote URL. Not much space, so keep this short."
                        id="tw.customExtensionModal.url"
                    />
                </button>
                <button
                    type="button"
                    className={windowStyles.tab}
                    aria-pressed={props.type === 'file'}
                    disabled={props.loading}
                    onClick={props.onSwitchToFile}
                >
                    <FormattedMessage
                        defaultMessage="Files"
                        // eslint-disable-next-line max-len
                        description="Button to choose to load an extension from one or more local files. Not much space, so keep this short."
                        id="tw.customExtensionModal.file"
                    />
                </button>
                <button
                    type="button"
                    className={windowStyles.tab}
                    aria-pressed={props.type === 'text'}
                    disabled={props.loading}
                    onClick={props.onSwitchToText}
                >
                    <FormattedMessage
                        defaultMessage="Text"
                        // eslint-disable-next-line max-len
                        description="Button to choose to load an extension from a text input. Not much space, so keep this short."
                        id="tw.customExtensionModal.text"
                    />
                </button>
            </div>

            {props.type === 'url' ? (
                <React.Fragment key={props.type}>
                    <p>
                        <FormattedMessage
                            defaultMessage="Enter the extension's URL:"
                            description="Label that appears when loading a custom extension from a URL"
                            id="tw.customExtensionModal.promptURL"
                        />
                    </p>
                    <input
                        type="text"
                        className={windowStyles.input}
                        value={props.url}
                        disabled={props.loading}
                        onChange={props.onChangeURL}
                        onKeyDown={props.onKeyDown}
                        placeholder="https://extensions.turbowarp.org/..."
                        autoFocus
                    />
                </React.Fragment>
            ) : props.type === 'file' ? (
                <React.Fragment key={props.type}>
                    <p>
                        <FormattedMessage
                            defaultMessage="Select or drop extension JavaScript files:"
                            description="Label that appears when loading a custom extension from one or more files"
                            id="tw.customExtensionModal.promptFile"
                        />
                    </p>
                    <FileInput
                        accept=".js"
                        disabled={props.loading}
                        onChange={props.onChangeFiles}
                        files={props.files}
                    />
                </React.Fragment>
            ) : (
                <React.Fragment key={props.type}>
                    <p>
                        <FormattedMessage
                            defaultMessage="Paste the extension's JavaScript source code:"
                            description="Label that appears when loading a custom extension from a text input"
                            id="tw.customExtensionModal.promptText"
                        />
                    </p>
                    <textarea
                        className={classNames(windowStyles.textarea, windowStyles.code)}
                        placeholder={'class Extension {\n  // ...\n}\nScratch.extensions.register(new Extension());'}
                        value={props.text}
                        disabled={props.loading}
                        onChange={props.onChangeText}
                        autoFocus
                        spellCheck={false}
                    />
                </React.Fragment>
            )}

            {props.runsLocked ? (
                <p>
                    <FormattedMessage
                        // eslint-disable-next-line max-len
                        defaultMessage="It runs unsandboxed in a locked copy of the editor. It can change this project, but can't reach your account or your other projects."
                        description="Says how a custom extension runs, below the place to choose it"
                        id="mw.customExtensionModal.runsLocked"
                    />
                </p>
            ) : (
                <p className={windowStyles.warning}>
                    <FormattedMessage
                        // eslint-disable-next-line max-len
                        defaultMessage="Ensure you trust this source with your computer and all your user's computers, this will be loaded unsandboxed"
                        description="Message that appears in custom extension prompt"
                        id="tw.customExtensionModal.trusted"
                    />
                </p>
            )}

            {props.error && (
                <p className={windowStyles.error}>
                    {props.error}
                </p>
            )}

            <div className={windowStyles.footer}>
                {props.type === 'text' && props.onOpenInEditor ? (
                    <Button
                        variant="secondary"
                        onClick={props.onOpenInEditor}
                        disabled={!props.text.trim() || props.loading}
                    >
                        <FormattedMessage
                            defaultMessage="Open in editor"
                            description="Button that opens the pasted code in the extension editor"
                            id="mw.extensionDev.openInEditor"
                        />
                    </Button>
                ) : null}
                <Button
                    variant="primary"
                    onClick={props.onLoadExtension}
                    disabled={!props.canLoadExtension || props.loading}
                >
                    {props.loading ? (
                        <FormattedMessage
                            defaultMessage="Loading…"
                            description="Button label while a custom extension is loading"
                            id="tw.customExtensionModal.loading"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Load"
                            description="Button that loads the given custom extension"
                            id="tw.customExtensionModal.load"
                        />
                    )}
                </Button>
            </div>
        </Box>
    </Modal>
);

CustomExtensionModal.propTypes = {
    intl: intlShape,
    canLoadExtension: PropTypes.bool.isRequired,
    error: PropTypes.string,
    loading: PropTypes.bool.isRequired,
    runsLocked: PropTypes.bool,
    type: PropTypes.oneOf(['url', 'file', 'text']).isRequired,
    onSwitchToFile: PropTypes.func.isRequired,
    onSwitchToURL: PropTypes.func.isRequired,
    onSwitchToText: PropTypes.func.isRequired,
    files: PropTypes.instanceOf(FileList),
    onChangeFiles: PropTypes.func.isRequired,
    onDragOver: PropTypes.func.isRequired,
    onDragLeave: PropTypes.func.isRequired,
    onDrop: PropTypes.func.isRequired,
    url: PropTypes.string.isRequired,
    onChangeURL: PropTypes.func.isRequired,
    onKeyDown: PropTypes.func.isRequired,
    text: PropTypes.string.isRequired,
    onChangeText: PropTypes.func.isRequired,
    onLoadExtension: PropTypes.func.isRequired,
    onOpenInEditor: PropTypes.func,
    onClose: PropTypes.func.isRequired
};

export default injectIntl(CustomExtensionModal);
