/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage, injectIntl, intlShape} from 'react-intl';
import {Check, Copy} from 'lucide-react';

import copyText from '../../lib/utils/copy-text.js';
import Button from '../button/button.jsx';

import AccessSwitch from './access-switch.jsx';
import messages from './messages.js';
import styles from './collaboration-modal.css';

const COPIED_MS = 2000;

const selectAll = event => event.target.select();

const InvitePanel = ({intl, link, role, onChangeRole, roomId}) => {
    const [result, setResult] = React.useState(null);
    React.useEffect(() => {
        if (result !== 'copied') return;
        const timer = setTimeout(() => setResult(null), COPIED_MS);
        return () => clearTimeout(timer);
    }, [result]);
    const handleCopy = () => copyText(link).then(() => setResult('copied'), () => setResult('failed'));
    return (
        <section className={styles.section}>
            <h3 className={styles.sectionTitle}>
                <FormattedMessage {...messages.inviteTitle} />
            </h3>
            <div className={styles.fieldRow}>
                <input
                    className={styles.input}
                    type="text"
                    readOnly
                    value={link}
                    aria-label={intl.formatMessage(messages.inviteLinkLabel)}
                    onFocus={selectAll}
                />
                <Button
                    className={styles.fieldButton}
                    variant="primary"
                    iconElem={result === 'copied' ? Check : Copy}
                    onClick={handleCopy}
                    aria-live="polite"
                >
                    <FormattedMessage {...(result === 'copied' ? messages.copied : messages.copyLink)} />
                </Button>
            </div>
            {result === 'failed' && (
                <p
                    className={styles.hint}
                    role="alert"
                >
                    <FormattedMessage {...messages.copyFailed} />
                </p>
            )}
            <AccessSwitch
                id="collaborationLinkAccess"
                role={role}
                onChange={onChangeRole}
            />
            <p className={styles.hint}>
                {roomId ? (
                    <FormattedMessage
                        {...messages.codeHint}
                        values={{roomId: <strong className={styles.code}>{roomId}</strong>}}
                    />
                ) : <FormattedMessage {...messages.teamHint} />}
            </p>
        </section>
    );
};

InvitePanel.propTypes = {
    intl: intlShape.isRequired,
    link: PropTypes.string.isRequired,
    role: PropTypes.oneOf(['edit', 'watch']).isRequired,
    onChangeRole: PropTypes.func.isRequired,
    roomId: PropTypes.string
};

export default injectIntl(InvitePanel);
