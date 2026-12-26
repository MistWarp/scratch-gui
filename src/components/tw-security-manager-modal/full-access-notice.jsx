import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useState} from 'react';
import {FormattedMessage} from 'react-intl';
import Button from '../button/button.jsx';
import CloseButton from '../close-button/close-button.jsx';
import {PROJECT_CODE, extensionAccess} from '../../modules/extension-access';
import styles from './full-access-notice.css';

const MISCLICK_DELAY = 700;
const LONGEST_NAME = 40;

const hostOf = url => {
    try {
        return new URL(url).host;
    } catch (e) {
        return '';
    }
};

const shorten = name => (name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME)}…` : name);

const WithheldItem = ({canTurnOn, extension, onTurnOn, ready}) => {
    const handleTurnOn = useCallback(() => onTurnOn(extension), [extension, onTurnOn]);
    const host = hostOf(extension.url);
    const source = host ? (
        <FormattedMessage
            defaultMessage="Extension from {host}"
            description="Says which site an extension's code comes from"
            id="mw.fullAccess.source"
            values={{host}}
        />
    ) : (
        <FormattedMessage
            defaultMessage="Extension stored in the project"
            description="Says an extension's code is inside the project file"
            id="mw.fullAccess.stored"
        />
    );
    const name = extension.name ? shorten(extension.name) : source;
    return (
        <li className={styles.item}>
            <span className={styles.name}>
                {extension.url === PROJECT_CODE ? (
                    <FormattedMessage
                        defaultMessage="JavaScript blocks"
                        description="Name of the blocks that run a project's own JavaScript"
                        id="mw.fullAccess.projectCode"
                    />
                ) : name}
                {extension.url !== PROJECT_CODE && extension.name ? (
                    <span className={styles.source}>{source}</span>
                ) : null}
            </span>
            {canTurnOn ? (
                <Button
                    disabled={!ready}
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
            ) : null}
        </li>
    );
};

const extensionType = PropTypes.shape({
    fromLink: PropTypes.bool,
    name: PropTypes.string,
    url: PropTypes.string.isRequired
});

WithheldItem.propTypes = {
    canTurnOn: PropTypes.bool,
    extension: extensionType.isRequired,
    onTurnOn: PropTypes.func.isRequired,
    ready: PropTypes.bool
};

const WithheldGroup = ({children, extensions, ...props}) => (extensions.length === 0 ? null : (
    <section className={styles.group}>
        <p className={styles.text}>{children}</p>
        <ul className={styles.list}>
            {extensions.map(extension => (
                <WithheldItem
                    {...props}
                    extension={extension}
                    key={extension.url}
                />
            ))}
        </ul>
    </section>
));

WithheldGroup.propTypes = {
    children: PropTypes.node,
    extensions: PropTypes.arrayOf(extensionType).isRequired
};

const FullAccessNotice = ({canTurnOn, live, runsInEditor, vm, onTurnOn}) => {
    const access = extensionAccess(vm);
    const [withheld, setWithheld] = useState(access.withheld());
    const [dismissed, setDismissed] = useState(null);
    const [readyFor, setReadyFor] = useState(null);

    useEffect(() => {
        const update = () => setWithheld(access.withheld());
        update();
        return access.subscribe(update);
    }, [access]);

    useEffect(() => {
        const timer = setTimeout(() => setReadyFor(withheld), MISCLICK_DELAY);
        return () => clearTimeout(timer);
    }, [withheld]);

    const handleDismiss = useCallback(() => setDismissed(withheld), [withheld]);

    if (withheld.length === 0 || dismissed === withheld) return null;

    const group = {canTurnOn, onTurnOn, ready: readyFor === withheld};
    if (runsInEditor) {
        return (
            <div
                aria-live="polite"
                className={styles.notice}
                role="status"
            >
                <div className={styles.groups}>
                    <WithheldGroup
                        {...group}
                        extensions={withheld}
                    >
                        {live ? (
                            <FormattedMessage
                                // eslint-disable-next-line max-len
                                defaultMessage="These parts are off during a live session. They run again when you leave it."
                                description="Notice listing extensions that cannot run while others edit the project"
                                id="mw.fullAccess.liveOff"
                            />
                        ) : (
                            <FormattedMessage
                                defaultMessage="These parts only run in the editor."
                                description="Notice listing extensions that cannot run on the player page"
                                id="mw.fullAccess.editorOnly"
                            />
                        )}
                    </WithheldGroup>
                </div>
                <CloseButton
                    size={CloseButton.SIZE_LARGE}
                    onClick={handleDismiss}
                />
            </div>
        );
    }
    return (
        <div
            aria-live="polite"
            className={styles.notice}
            role="status"
        >
            <div className={styles.groups}>
                <WithheldGroup
                    {...group}
                    extensions={withheld.filter(extension => !extension.fromLink)}
                >
                    <FormattedMessage
                        // eslint-disable-next-line max-len
                        defaultMessage="Parts of this project are off because they need full access to MistWarp. With full access, they could change or delete your projects. Only turn them on if you trust whoever made this project."
                        description="Notice listing extensions that stay off until the user turns them on"
                        id="mw.fullAccess.notice"
                    />
                </WithheldGroup>
                <WithheldGroup
                    {...group}
                    extensions={withheld.filter(extension => extension.fromLink)}
                >
                    <FormattedMessage
                        // eslint-disable-next-line max-len
                        defaultMessage="The link you opened adds an extension that needs full access to MistWarp. It is not part of the project. With full access, it could change or delete your projects. Only turn it on if you trust whoever gave you the link."
                        description="Notice listing extensions that a link asked for and that stay off until turned on"
                        id="mw.fullAccess.link"
                    />
                </WithheldGroup>
                {live && canTurnOn ? (
                    <p className={styles.text}>
                        <FormattedMessage
                            // eslint-disable-next-line max-len
                            defaultMessage="You are in a live session. If you turn something on, everyone who can edit gets the same access."
                            description="Added to the full access notice during live collaboration"
                            id="mw.fullAccess.live"
                        />
                    </p>
                ) : null}
            </div>
            <CloseButton
                size={CloseButton.SIZE_LARGE}
                onClick={handleDismiss}
            />
        </div>
    );
};

FullAccessNotice.propTypes = {
    canTurnOn: PropTypes.bool,
    live: PropTypes.bool,
    onTurnOn: PropTypes.func.isRequired,
    runsInEditor: PropTypes.bool,
    vm: PropTypes.shape({}).isRequired
};

export default FullAccessNotice;
