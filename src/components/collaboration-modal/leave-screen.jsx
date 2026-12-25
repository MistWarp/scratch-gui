import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage} from 'react-intl';
import {LogOut, Power} from 'lucide-react';

import Button from '../button/button.jsx';

import {Screen} from './screen.jsx';
import messages from './messages.js';
import styles from './collaboration-modal.css';

const Choice = ({icon: Icon, label, hint, onClick}) => (
    <button
        type="button"
        className={styles.choice}
        onClick={onClick}
    >
        <Icon
            size={20}
            aria-hidden="true"
        />
        <span>
            <strong><FormattedMessage {...label} /></strong>
            <span className={styles.choiceHint}><FormattedMessage {...hint} /></span>
        </span>
    </button>
);

const messageShape = PropTypes.shape({id: PropTypes.string.isRequired});

Choice.propTypes = {
    icon: PropTypes.elementType.isRequired,
    label: messageShape.isRequired,
    hint: messageShape.isRequired,
    onClick: PropTypes.func.isRequired
};

const LeaveScreen = ({others, canContinue, onLeave, onEnd, onStay}) => (
    <Screen
        title={<FormattedMessage {...messages.leaveTitle} />}
        description={(
            <FormattedMessage
                {...messages.leaveDescription}
                values={{count: others}}
            />
        )}
        takesFocus
    >
        <div className={styles.choices}>
            {canContinue && (
                <Choice
                    icon={LogOut}
                    label={messages.leaveAlone}
                    hint={messages.leaveAloneHint}
                    onClick={onLeave}
                />
            )}
            <Choice
                icon={Power}
                label={messages.endForEveryone}
                hint={messages.endHint}
                onClick={onEnd}
            />
        </div>
        <div className={styles.actions}>
            <Button
                variant="secondary"
                onClick={onStay}
            >
                <FormattedMessage {...messages.stay} />
            </Button>
        </div>
    </Screen>
);

LeaveScreen.propTypes = {
    others: PropTypes.number.isRequired,
    canContinue: PropTypes.bool,
    onLeave: PropTypes.func.isRequired,
    onEnd: PropTypes.func.isRequired,
    onStay: PropTypes.func.isRequired
};

export default LeaveScreen;
