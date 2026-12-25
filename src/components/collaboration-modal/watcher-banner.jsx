import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage} from 'react-intl';
import {Eye} from 'lucide-react';

import styles from './viewer-banner.css';

const WatcherBanner = ({onOpen}) => (
    <div
        className={styles.banner}
        role="status"
    >
        <Eye
            size={16}
            aria-hidden="true"
        />
        <span>
            <FormattedMessage
                defaultMessage="You are watching"
                description="Banner shown in the editor to someone who can only watch a live session"
                id="mw.collaboration.watcherBanner"
            />
        </span>
        <button
            type="button"
            className={styles.follow}
            onClick={onOpen}
        >
            <FormattedMessage
                defaultMessage="Session details"
                description="Button in the watching banner that opens the live session window"
                id="mw.collaboration.sessionDetails"
            />
        </button>
    </div>
);

WatcherBanner.propTypes = {onOpen: PropTypes.func.isRequired};

export default WatcherBanner;
