import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useState} from 'react';
import {FormattedMessage} from 'react-intl';
import Button from '../button/button.jsx';
import CloseButton from '../close-button/close-button.jsx';
import {PROJECT_CODE, extensionAccess} from '../../modules/extension-access';
import styles from './full-access-notice.css';

const hostOf = url => {
    try {
        return new URL(url).host;
    } catch (e) {
        return '';
    }
};

const isFramed = () => window.top !== window;

const WithheldItem = ({extension, onTurnOn}) => {
    const handleTurnOn = useCallback(() => onTurnOn(extension), [extension, onTurnOn]);
    return (
        <li className={styles.item}>
            <span className={styles.name}>
                {extension.url === PROJECT_CODE ? (
                    <FormattedMessage
                        defaultMessage="JavaScript blocks"
                        description="Name of the blocks that run a project's own JavaScript"
                        id="mw.fullAccess.projectCode"
                    />
                ) : (extension.name || hostOf(extension.url))}
            </span>
            {isFramed() ? null : (
                <Button
                    size="small"
                    variant="secondary"
                    onClick={handleTurnOn}
                >
                    <FormattedMessage
                        defaultMessage="Turn on"
                        description="Button giving an extension of the project full access"
                        id="mw.fullAccess.turnOn"
                    />
                </Button>
            )}
        </li>
    );
};

WithheldItem.propTypes = {
    extension: PropTypes.shape({
        name: PropTypes.string,
        url: PropTypes.string.isRequired
    }).isRequired,
    onTurnOn: PropTypes.func.isRequired
};

const FullAccessNotice = ({vm, onTurnOn}) => {
    const access = extensionAccess(vm);
    const [withheld, setWithheld] = useState(access.withheld());
    const [dismissed, setDismissed] = useState(null);

    useEffect(() => {
        const update = () => setWithheld(access.withheld());
        update();
        return access.subscribe(update);
    }, [access]);

    const handleDismiss = useCallback(() => setDismissed(withheld), [withheld]);

    if (withheld.length === 0 || dismissed === withheld) return null;

    return (
        <div
            aria-live="polite"
            className={styles.notice}
            role="status"
        >
            <div className={styles.header}>
                <p className={styles.text}>
                    <FormattedMessage
                        // eslint-disable-next-line max-len
                        defaultMessage="Parts of this project are off because they need full access to MistWarp. With full access, they could change or delete your projects. Only turn them on if you trust whoever made this project."
                        description="Notice listing extensions that stay off until the user turns them on"
                        id="mw.fullAccess.notice"
                    />
                </p>
                <CloseButton
                    size={CloseButton.SIZE_LARGE}
                    onClick={handleDismiss}
                />
            </div>
            <ul className={styles.list}>
                {withheld.map(extension => (
                    <WithheldItem
                        extension={extension}
                        key={extension.url}
                        onTurnOn={onTurnOn}
                    />
                ))}
            </ul>
        </div>
    );
};

FullAccessNotice.propTypes = {
    onTurnOn: PropTypes.func.isRequired,
    vm: PropTypes.shape({}).isRequired
};

export default FullAccessNotice;
