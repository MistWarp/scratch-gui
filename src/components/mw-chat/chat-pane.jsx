/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {defineMessages, intlShape} from 'react-intl';
import {ExternalLink, LogOut, X, PanelRight, PictureInPicture2, Blocks} from 'lucide-react';
import {closeChat, getChatUi, setChatSpace, setChatUnread, subscribeChatUi} from '../../lib/originchats/chat-ui.js';
import {readScriptFile, receiveScript, SCRIPT_MIME} from '../../lib/originchats/script-image.js';
import {ACCOUNT_ORIGIN} from '../../lib/account/origins.js';
import {ORIGINCHATS_WEB, DISCORD_INVITE} from '../../lib/originchats/links.js';
import styles from './chat-pane.css';

const messages = defineMessages({
    leave: {
        defaultMessage: 'Leave chat',
        description: 'Disconnect the chat window until opened again',
        id: 'mw.chat.window.leave'
    },
    dock: {
        defaultMessage: 'Dock to the side',
        description: 'Attach chat to the editor',
        id: 'mw.chat.window.dock'
    },
    float: {
        defaultMessage: 'Float chat',
        description: 'Detach the chat panel',
        id: 'mw.chat.window.float'
    },
    close: {
        defaultMessage: 'Close',
        description: 'Dismiss the panel or script',
        id: 'mw.chat.window.close'
    },
    add: {
        defaultMessage: 'Add to sprite',
        description: 'Import shared blocks',
        id: 'mw.chat.window.add'
    },
    invalid: {
        defaultMessage: 'This file does not contain a readable script.',
        description: 'Invalid script attachment',
        id: 'mw.chat.window.invalid'
    },
    drop: {
        defaultMessage: 'Drop to attach script',
        description: 'Drop target while dragging blocks',
        id: 'mw.chat.window.drop'
    },
    login: {
        defaultMessage: 'Sign in to chat',
        description: 'Sign in to the editor',
        id: 'mw.chat.window.login'
    },
    failed: {
        defaultMessage: 'Could not add script',
        description: 'Adding the script failed',
        id: 'mw.chat.window.failed'
    },
    title: {
        defaultMessage: 'originChats',
        description: 'Accessible name of the chat frame',
        id: 'mw.chat.inbox'
    },
    unavailable: {
        defaultMessage: 'If messages don’t load, open originChats in a new tab.',
        description: 'Fallback when embedded chat is unavailable',
        id: 'mw.chat.inboxUnavailable'
    },
    retry: {
        defaultMessage: 'Chat unavailable. Try again',
        description: 'Retry opening the chat dock after a connection problem',
        id: 'mw.chat.retryWindow'
    },
    open: {
        defaultMessage: 'Open originChats',
        description: 'Open the chat in a separate tab',
        id: 'mw.chat.openInbox'
    }
});

const permissions = 'allow-scripts allow-same-origin allow-forms allow-popups ' +
    'allow-popups-to-escape-sandbox allow-downloads';

const ChatWindow = ({accountId, intl, invite, username, composer, dragging, onAdd}) => {
    const [script, setScript] = useState(null);
    const [error, setError] = useState(null);
    const frame = useRef(null);
    const [ready, setReady] = useState(false);
    const [slow, setSlow] = useState(false);
    useEffect(() => {
        const element = frame.current;
        const paint = document.createElement('canvas').getContext('2d');
        const send = () => {
            const palette = getComputedStyle(element);
            const color = (name, fallback) => {
                if (!paint) return fallback;
                paint.fillStyle = fallback;
                paint.fillStyle = palette.getPropertyValue(name).trim();
                return /^#[0-9a-f]{6}$/i.test(paint.fillStyle) ? paint.fillStyle : fallback;
            };
            const background = color('--chat-bg', '#e5f0ff');
            const dark = parseInt(background.slice(3, 5), 16) < 135;
            element.contentWindow.postMessage({
                type: 'originchats:chat:init',
                version: 1,
                metadata: 'mistwarp-script',
                accent: color('--chat-accent', '#855cd6'),
                background,
                surface: color('--chat-surface', dark ? '#222222' : '#ffffff'),
                text: color('--chat-text', dark ? '#eeeeee' : '#575e75'),
                id: accountId,
                retry: intl.formatMessage(messages.retry),
                username,
                space: getChatUi().space,
                visible: getChatUi().open,
                invite,
                dark
            }, ACCOUNT_ORIGIN);
        };
        let retry;
        let active = true;
        let revision = 0;
        const receive = event => {
            if (event.origin !== ACCOUNT_ORIGIN || event.source !== element.contentWindow) return;
            const data = event.data;
            if (data?.version !== 1) return;
            if (data.type === 'originchats:chat:status') {
                if (data.space === 'server' || data.space === 'dms') setChatSpace(data.space);
                if (Number.isSafeInteger(data.unread) && data.unread >= 0) setChatUnread(data.unread);
            }
            if (data.type === 'originchats:chat:composer') {
                composer.current = data.token && typeof data.token === 'string' ? file => {
                    element.contentWindow.postMessage({
                        type: 'originchats:chat:files', version: 1, files: [file], token: data.token
                    }, ACCOUNT_ORIGIN);
                } : null;
            }
            if (data.type === 'originchats:chat:export' && data.file instanceof File) {
                if (data.token) return receiveScript(data.token, data.file);
                const request = ++revision;
                setScript(null);
                readScriptFile(data.file).catch(() => null)
                    .then(payload => {
                        if (!active || request !== revision) return;
                        setScript(payload);
                        setError(payload ? null : messages.invalid);
                    });
            }
            if (data.type === 'originchats:chat:ready') {
                clearInterval(retry);
                setReady(true);
            }
        };
        const onLoad = () => {
            setChatUnread(0);
            clearInterval(retry);
            composer.current = null;
            revision++;
            setScript(null);
            let attempts = 0;
            retry = setInterval(() => {
                if (++attempts >= 24) clearInterval(retry);
                send();
            }, 500);
            setReady(false);
            send();
        };
        let visible = getChatUi().open;
        const unsubscribe = subscribeChatUi(next => {
            if (visible === next.open) return;
            visible = next.open;
            send();
        });
        const timer = setTimeout(() => setSlow(true), 12000);
        const observer = new MutationObserver(send);
        observer.observe(document.documentElement, {attributes: true, attributeFilter: ['class', 'style']});
        window.addEventListener('message', receive);
        element.addEventListener('load', onLoad);
        element.src = `${ACCOUNT_ORIGIN}/chat-window`;
        return () => {
            clearInterval(retry);
            active = false;
            unsubscribe();
            setChatUnread(0);
            composer.current = null;
            clearTimeout(timer);
            observer.disconnect();
            window.removeEventListener('message', receive);
            element.removeEventListener('load', onLoad);
        };
    }, [accountId, username, invite, composer, intl]);
    return (
        <>
            {ready ? null : (
                <p
                    className={styles.status}
                    role="status"
                >
                    {intl.formatMessage(slow ? messages.unavailable : messages.title)}
                    {slow ? <>
                        <a
                            className={styles.inboxLink}
                            href={ORIGINCHATS_WEB}
                            rel="noopener noreferrer"
                            target="_blank"
                            title={intl.formatMessage(messages.open)}
                        >{'originChats'} <ExternalLink size={13} /></a>
                        <a
                            className={styles.inboxLink}
                            href={DISCORD_INVITE}
                            rel="noopener noreferrer"
                            target="_blank"
                        >{'Discord'}</a>
                    </> : null}
                </p>
            )}
            <iframe
                ref={frame}
                allow="clipboard-write"
                className={styles.inbox}
                referrerPolicy="no-referrer"
                sandbox={permissions}
                style={{visibility: ready ? 'visible' : 'hidden', pointerEvents: dragging ? 'none' : 'auto'}}
                title={intl.formatMessage(messages.title)}
            />
            {script || error ? (
                <div className={styles.header}>
                    {script ? (
                        <button
                            className={styles.shareScript}
                            draggable
                            onDragStart={event => event.dataTransfer.setData(SCRIPT_MIME, JSON.stringify(script))}
                            onClick={() => onAdd(script).then(ok => {
                                setScript(null);
                                setError(ok ? null : messages.failed);
                            })}
                        >
                            <Blocks size={16} />
                            {intl.formatMessage(messages.add)}
                        </button>
                    ) : <span role="alert">{intl.formatMessage(error)}</span>}
                    <button
                        aria-label={intl.formatMessage(messages.close)}
                        className={styles.headerButton}
                        onClick={() => {
                            setScript(null);
                            setError(null);
                        }}
                    ><X size={15} /></button>
                </div>
            ) : null}
        </>
    );
};

const ChatPane = ({blockDrag, canDock, floating, paneRef, onLeave, onSignIn, onToggleMode, ...props}) => {
    const {intl, username} = props;
    return (
        <section
            ref={paneRef}
            data-chat-pane
            className={styles.pane}
        >
            <header className={styles.controls}>
                <div className={styles.headerActions}>
                    {username ? (
                        <button
                            aria-label={intl.formatMessage(messages.leave)}
                            className={styles.headerButton}
                            title={intl.formatMessage(messages.leave)}
                            onClick={onLeave}
                        ><LogOut size={16} /></button>
                    ) : null}
                    {canDock ? (
                        <button
                            aria-label={intl.formatMessage(floating ? messages.dock : messages.float)}
                            className={styles.headerButton}
                            onClick={onToggleMode}
                        >{floating ? <PanelRight size={16} /> : <PictureInPicture2 size={16} />}</button>
                    ) : null}
                    {floating ? null : (
                        <button
                            aria-label={intl.formatMessage(messages.close)}
                            className={styles.headerButton}
                            onClick={closeChat}
                        ><X size={16} /></button>
                    )}
                </div>
            </header>
            {username ? <ChatWindow {...props} /> : (
                <button onClick={onSignIn}>{intl.formatMessage(messages.login)}</button>
            )}
            {blockDrag ? <div className={styles.dropOverlay}>{intl.formatMessage(messages.drop)}</div> : null}
        </section>
    );
};

ChatWindow.propTypes = {
    accountId: PropTypes.string.isRequired,
    composer: PropTypes.object.isRequired,
    dragging: PropTypes.bool.isRequired,
    intl: intlShape.isRequired,
    invite: PropTypes.string.isRequired,
    onAdd: PropTypes.func.isRequired,
    username: PropTypes.string.isRequired
};

ChatPane.propTypes = {
    ...ChatWindow.propTypes,
    blockDrag: PropTypes.bool,
    canDock: PropTypes.bool,
    floating: PropTypes.bool,
    onLeave: PropTypes.func.isRequired,
    onSignIn: PropTypes.func.isRequired,
    onToggleMode: PropTypes.func.isRequired,
    paneRef: PropTypes.object.isRequired
};

export default ChatPane;
