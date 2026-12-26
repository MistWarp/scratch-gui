/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage, injectIntl, intlShape} from 'react-intl';
import {UserMinus} from 'lucide-react';

import describeActivity from '../../lib/collaboration/describe-activity.js';
import Button from '../button/button.jsx';

import {Avatar} from './person.jsx';
import messages from './messages.js';
import styles from './collaboration-modal.css';
import SelectMenu from '../dropdown/select-menu.jsx';

const userShape = PropTypes.shape({
    id: PropTypes.string.isRequired,
    username: PropTypes.string.isRequired,
    handle: PropTypes.string,
    isHost: PropTypes.bool,
    role: PropTypes.oneOf(['watch', 'edit'])
});

const accessMessage = user => {
    if (user.isHost) return messages.host;
    return user.role === 'watch' ? messages.canWatch : messages.canEdit;
};

const Access = ({user}) => (
    <span className={styles.personAccess}>
        <FormattedMessage {...accessMessage(user)} />
    </span>
);

Access.propTypes = {user: userShape.isRequired};

const PersonControls = injectIntl(({intl, user, onChangeRole, onAskRemove}) => {
    const handleRemove = () => onAskRemove(user.id);
    const removeLabel = intl.formatMessage(messages.removePerson, {name: user.username});
    return (
        <span className={styles.personControls}>
            <SelectMenu
                align="right"
                ariaLabel={intl.formatMessage(messages.accessOf, {name: user.username})}
                options={[
                    {value: 'edit', label: intl.formatMessage(messages.canEdit)},
                    {value: 'watch', label: intl.formatMessage(messages.canWatch)}
                ]}
                value={user.role === 'watch' ? 'watch' : 'edit'}
                onChange={role => onChangeRole(user.id, role)}
            />
            <button
                type="button"
                className={styles.iconButton}
                title={removeLabel}
                aria-label={removeLabel}
                onClick={handleRemove}
            >
                <UserMinus
                    size={16}
                    aria-hidden="true"
                />
            </button>
        </span>
    );
});

const RemoveQuestion = ({user, onRemove, onKeep}) => {
    const handleRemove = () => onRemove(user.id);
    return (
        <li className={styles.removal}>
            <span role="alert">
                <FormattedMessage
                    {...messages.removeQuestion}
                    values={{name: user.username}}
                />
            </span>
            <span className={styles.noticeActions}>
                <Button
                    variant="secondary"
                    size="small"
                    onClick={onKeep}
                >
                    <FormattedMessage {...messages.keep} />
                </Button>
                <Button
                    variant="danger"
                    size="small"
                    onClick={handleRemove}
                >
                    <FormattedMessage {...messages.remove} />
                </Button>
            </span>
        </li>
    );
};

RemoveQuestion.propTypes = {
    user: userShape.isRequired,
    onRemove: PropTypes.func.isRequired,
    onKeep: PropTypes.func.isRequired
};

const describe = (vm, user, activity, intl) => {
    if (user.role !== 'watch') return describeActivity(vm, activity);
    const target = activity && vm && vm.runtime && vm.runtime.getTargetById(activity.targetId);
    return target ? intl.formatMessage(messages.lookingAt, {sprite: target.getName()}) : null;
};

const PeopleList = injectIntl(({intl, users, maxMembers, myId, isHost, vm, activity = {}, onChangeRole, onRemove}) => {
    const [removing, setRemoving] = React.useState(null);
    const handleKeep = () => setRemoving(null);
    const handleRemove = id => {
        setRemoving(null);
        onRemove(id);
    };
    return (
        <section className={styles.section}>
            <h3 className={styles.sectionTitle}>
                {typeof maxMembers === 'number' ? (
                    <FormattedMessage
                        {...messages.peopleTitleCount}
                        values={{count: users.length, max: maxMembers}}
                    />
                ) : (
                    <FormattedMessage {...messages.peopleTitle} />
                )}
            </h3>
            <ul className={styles.people}>
                {users.map(user => {
                    const isMe = user.id === myId;
                    if (removing === user.id && isHost && !isMe) {
                        return (
                            <RemoveQuestion
                                key={user.id}
                                user={user}
                                onRemove={handleRemove}
                                onKeep={handleKeep}
                            />
                        );
                    }
                    const doing = isMe ? '' : describe(vm, user, activity[user.id], intl);
                    return (
                        <li
                            key={user.id}
                            className={styles.person}
                        >
                            <Avatar user={user} />
                            <span className={styles.personText}>
                                <span className={styles.personName}>
                                    {isMe ? (
                                        <FormattedMessage
                                            {...messages.you}
                                            values={{name: user.username}}
                                        />
                                    ) : user.username}
                                </span>
                                {doing && <span className={styles.personActivity}>{doing}</span>}
                            </span>
                            {isHost && !isMe ? (
                                <PersonControls
                                    user={user}
                                    onChangeRole={onChangeRole}
                                    onAskRemove={setRemoving}
                                />
                            ) : <Access user={user} />}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
});

PeopleList.propTypes = {
    intl: intlShape,
    users: PropTypes.arrayOf(userShape).isRequired,
    maxMembers: PropTypes.number,
    myId: PropTypes.string,
    isHost: PropTypes.bool,
    // eslint-disable-next-line react/forbid-prop-types
    vm: PropTypes.object,
    // eslint-disable-next-line react/forbid-prop-types
    activity: PropTypes.object,
    onChangeRole: PropTypes.func.isRequired,
    onRemove: PropTypes.func.isRequired
};

const JoinRequests = injectIntl(({intl, requests, isFull = false, onApprove, onDeny}) => (
    <section className={styles.requests}>
        <h3 className={styles.sectionTitle}>
            <FormattedMessage
                {...messages.requestsTitle}
                values={{count: requests.length}}
            />
        </h3>
        <ul className={styles.people}>
            {requests.map(request => {
                const name = request.username;
                const answer = role => () => onApprove(request.id, name, role);
                const deny = () => onDeny(request.id);
                return (
                    <li
                        key={request.id}
                        className={styles.person}
                    >
                        <Avatar user={request} />
                        <span className={styles.personText}>
                            <span className={styles.personName}>{name}</span>
                        </span>
                        <span className={styles.requestActions}>
                            <Button
                                variant="secondary"
                                size="small"
                                aria-label={intl.formatMessage(messages.denyPerson, {name})}
                                onClick={deny}
                            >
                                <FormattedMessage
                                    defaultMessage="Deny"
                                    description="Deny join request button"
                                    id="gui.collaboration.deny"
                                />
                            </Button>
                            <Button
                                variant="secondary"
                                size="small"
                                disabled={isFull}
                                aria-label={intl.formatMessage(messages.letPersonWatch, {name})}
                                onClick={answer('watch')}
                            >
                                <FormattedMessage {...messages.letWatch} />
                            </Button>
                            <Button
                                variant="primary"
                                size="small"
                                disabled={isFull}
                                aria-label={intl.formatMessage(messages.letPersonEdit, {name})}
                                onClick={answer('edit')}
                            >
                                <FormattedMessage {...messages.letEdit} />
                            </Button>
                        </span>
                    </li>
                );
            })}
        </ul>
    </section>
));

JoinRequests.propTypes = {
    intl: intlShape,
    isFull: PropTypes.bool,
    requests: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string.isRequired,
        username: PropTypes.string
    })).isRequired,
    onApprove: PropTypes.func.isRequired,
    onDeny: PropTypes.func.isRequired
};

export {JoinRequests, PeopleList};
