import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {defineMessages, intlShape} from 'react-intl';
import {ExternalLink} from 'lucide-react';
import {ORIGINCHATS_WEB} from '../../lib/originchats/links.js';
import styles from './chat-pane.css';

const messages = defineMessages({
    title: {
        defaultMessage: 'Direct messages in originChats',
        description: 'Accessible name of the private chat frame',
        id: 'mw.chat.inbox'
    },
    unavailable: {
        defaultMessage: 'If messages don’t load, open originChats in a new tab.',
        description: 'Fallback when embedded chat is unavailable',
        id: 'mw.chat.inboxUnavailable'
    },
    open: {
        defaultMessage: 'Open originChats',
        description: 'Open the DM inbox in a separate tab',
        id: 'mw.chat.openInbox'
    }
});

const permissions = 'allow-scripts allow-same-origin allow-forms allow-popups ' +
    'allow-popups-to-escape-sandbox allow-downloads';

const DirectInbox = ({accountId, intl, peer, username}) => {
    const frame = useRef(null);
    const [ready, setReady] = useState(false);
    const [slow, setSlow] = useState(false);
    useEffect(() => {
        const element = frame.current;
        const send = () => {
            const color = getComputedStyle(element).color.match(/\d+/g);
            const dark = Boolean(color && Number(color[1]) > 145);
            element.contentWindow.postMessage({
                type: 'mistwarp:dm',
                id: accountId,
                username,
                peer: /^[\w.-]{1,64}$/.test(peer) ? peer : '',
                dark
            }, ORIGINCHATS_WEB);
        };
        let retry;
        const receive = event => {
            if (event.origin !== ORIGINCHATS_WEB || event.source !== element.contentWindow) return;
            if (event.data?.type === 'originchats:dm-ready') {
                clearInterval(retry);
                setReady(true);
            }
        };
        const onLoad = () => {
            clearInterval(retry);
            let attempts = 0;
            retry = setInterval(() => {
                if (++attempts >= 24) clearInterval(retry);
                send();
            }, 500);
            setReady(false);
            send();
        };
        const timer = setTimeout(() => setSlow(true), 12000);
        const observer = new MutationObserver(send);
        observer.observe(document.documentElement, {attributes: true, attributeFilter: ['class', 'style']});
        window.addEventListener('message', receive);
        element.addEventListener('load', onLoad);
        element.src = `${ORIGINCHATS_WEB}/mistwarp-dm`;
        return () => {
            clearInterval(retry);
            clearTimeout(timer);
            observer.disconnect();
            window.removeEventListener('message', receive);
            element.removeEventListener('load', onLoad);
        };
    }, [accountId, username, peer]);
    return (
        <>
            {ready ? null : (
                <p
                    className={styles.status}
                    role="status"
                >
                    {intl.formatMessage(slow ? messages.unavailable : messages.title)}
                </p>
            )}
            <iframe
                ref={frame}
                className={styles.inbox}
                referrerPolicy="no-referrer"
                sandbox={permissions}
                style={{visibility: ready ? 'visible' : 'hidden'}}
                title={intl.formatMessage(messages.title)}
            />
            <a
                className={styles.inboxLink}
                href={`${ORIGINCHATS_WEB}/app/home/dms.originchats.com`}
                rel="noopener noreferrer"
                target="_blank"
            >
                <ExternalLink size={13} />
                {intl.formatMessage(messages.open)}
            </a>
        </>
    );
};

DirectInbox.propTypes = {
    accountId: PropTypes.string.isRequired,
    intl: intlShape.isRequired,
    peer: PropTypes.string.isRequired,
    username: PropTypes.string.isRequired
};

export default DirectInbox;
