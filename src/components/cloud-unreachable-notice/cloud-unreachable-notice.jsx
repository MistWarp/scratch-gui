import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useState} from 'react';
import {defineMessages, injectIntl, intlShape} from 'react-intl';
import {connect} from 'react-redux';
import ToastNotification from '../toast-notification/toast-notification.jsx';
import styles from './cloud-unreachable-notice.css';

const messages = defineMessages({
    unreachable: {
        defaultMessage: 'Can\'t reach the cloud variable server. Shared scores won\'t update until it\'s back.',
        description: 'Shown in the project player when the server that keeps cloud variables in sync does not answer',
        id: 'mw.cloudUnreachable'
    }
});

const CloudUnreachableNotice = ({intl, unreachable}) => {
    const [closed, setClosed] = useState(false);
    useEffect(() => {
        if (!unreachable) setClosed(false);
    }, [unreachable]);
    const close = useCallback(() => setClosed(true), []);
    return (
        <div className={styles.notice}>
            <ToastNotification
                message={intl.formatMessage(messages.unreachable)}
                type="warning"
                visible={unreachable && !closed}
                onClose={close}
            />
        </div>
    );
};

CloudUnreachableNotice.propTypes = {
    intl: intlShape.isRequired,
    unreachable: PropTypes.bool.isRequired
};

export default injectIntl(connect(state => ({
    unreachable: state.scratchGui.tw.cloudUnreachable
}))(CloudUnreachableNotice));
