import React, {useCallback, useEffect, useState} from 'react';
import {defineMessages, injectIntl, intlShape} from 'react-intl';
import {onRelayTrouble} from '../../modules/player-relay';
import ToastNotification from '../toast-notification/toast-notification.jsx';
import styles from './player-relay-notice.css';

const messages = defineMessages({
    spent: {
        defaultMessage: 'Projects have used up today\'s internet requests. Some parts may not work until midnight UTC.',
        description: 'Shown in the project player when the shared daily limit on requests made by projects is reached',
        id: 'mw.playerRelay.spent'
    },
    busy: {
        defaultMessage: 'This project is contacting other websites too often, so some of its requests were stopped.',
        description: 'Shown in the project player when a project makes too many requests to other websites',
        id: 'mw.playerRelay.busy'
    },
    unavailable: {
        defaultMessage: 'This project can\'t contact other websites right now. Parts of it may not work.',
        description: 'Shown in the project player when requests made by projects cannot be sent',
        id: 'mw.playerRelay.unavailable'
    }
});

const PlayerRelayNotice = ({intl}) => {
    const [notice, setNotice] = useState({trouble: null, sequence: 0});
    useEffect(() => onRelayTrouble(trouble => {
        setNotice(({sequence}) => ({trouble, sequence: sequence + 1}));
    }), []);
    const close = useCallback(() => {
        setNotice(({sequence}) => ({trouble: null, sequence}));
    }, []);
    return (
        <div className={styles.notice}>
            <ToastNotification
                message={notice.trouble ? intl.formatMessage(messages[notice.trouble]) : ''}
                sequence={notice.sequence}
                type="error"
                visible={Boolean(notice.trouble)}
                onClose={close}
            />
        </div>
    );
};

PlayerRelayNotice.propTypes = {
    intl: intlShape.isRequired
};

export default injectIntl(PlayerRelayNotice);
