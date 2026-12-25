/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage} from 'react-intl';
import {Radio} from 'lucide-react';

import Button from '../button/button.jsx';
import Input from '../forms/input.jsx';

import AccessSwitch from './access-switch.jsx';
import {Identity} from './person.jsx';
import {Notice, Screen} from './screen.jsx';
import messages from './messages.js';
import styles from './collaboration-modal.css';

const StartScreen = ({
    username, handle, onChangeName, linkRole, onChangeLinkRole, onStart,
    code, onChangeCode, onJoin, unopenedCode, onStartWithCode, error, isJoinError, onRetry
}) => {
    const handleChange = event => onChangeCode(event.target.value);
    const handleSubmit = event => {
        event.preventDefault();
        onJoin();
    };
    const retry = onRetry && (
        <Button
            variant="secondary"
            size="small"
            onClick={onRetry}
        >
            <FormattedMessage {...messages.tryAgain} />
        </Button>
    );
    return (
        <Screen
            title={<FormattedMessage {...messages.startTitle} />}
            description={<FormattedMessage {...messages.startDescription} />}
        >
            {error && !isJoinError && <Notice action={retry}>{error}</Notice>}
            <Identity
                username={username}
                handle={handle}
                onChangeName={onChangeName}
            />
            <AccessSwitch
                id="collaborationStartAccess"
                role={linkRole}
                onChange={onChangeLinkRole}
            />
            <Button
                className={styles.mainButton}
                variant="primary"
                iconElem={Radio}
                onClick={onStart}
            >
                <FormattedMessage {...messages.startSession} />
            </Button>

            <form
                className={styles.section}
                onSubmit={handleSubmit}
                noValidate
            >
                <h3 className={styles.sectionTitle}>
                    <FormattedMessage {...messages.joinTitle} />
                </h3>
                <label
                    className={styles.fieldLabel}
                    htmlFor="collaborationRoomId"
                >
                    <FormattedMessage {...messages.codeLabel} />
                </label>
                <div className={styles.fieldRow}>
                    <Input
                        id="collaborationRoomId"
                        className={styles.input}
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={isJoinError}
                        aria-describedby={isJoinError ? 'collaborationJoinError' : 'collaborationJoinHint'}
                        value={code}
                        onChange={handleChange}
                    />
                    <Button
                        className={styles.fieldButton}
                        variant="secondary"
                        type="submit"
                    >
                        <FormattedMessage {...messages.join} />
                    </Button>
                </div>
                {isJoinError ? (
                    <Notice
                        id="collaborationJoinError"
                        action={unopenedCode ? (
                            <div className={styles.noticeActions}>
                                {retry}
                                <Button
                                    variant="secondary"
                                    size="small"
                                    onClick={onStartWithCode}
                                >
                                    <FormattedMessage
                                        {...messages.startWithCode}
                                        values={{roomId: unopenedCode}}
                                    />
                                </Button>
                            </div>
                        ) : retry}
                    >{error}</Notice>
                ) : (
                    <p
                        className={styles.hint}
                        id="collaborationJoinHint"
                    >
                        <FormattedMessage {...messages.joinHint} />
                    </p>
                )}
            </form>
            <p className={styles.footnote}>
                <FormattedMessage {...messages.storageNote} />
            </p>
        </Screen>
    );
};

StartScreen.propTypes = {
    username: PropTypes.string,
    handle: PropTypes.string,
    onChangeName: PropTypes.func,
    linkRole: PropTypes.oneOf(['edit', 'watch']).isRequired,
    onChangeLinkRole: PropTypes.func.isRequired,
    onStart: PropTypes.func.isRequired,
    code: PropTypes.string.isRequired,
    onChangeCode: PropTypes.func.isRequired,
    onJoin: PropTypes.func.isRequired,
    unopenedCode: PropTypes.string,
    onStartWithCode: PropTypes.func.isRequired,
    error: PropTypes.string,
    isJoinError: PropTypes.bool,
    onRetry: PropTypes.func
};

export default StartScreen;
