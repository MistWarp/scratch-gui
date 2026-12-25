import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import Button from '../button/button.jsx';
import Box from '../box/box.jsx';
import Modal from '../../containers/windowed-modal.jsx';
import {describePermission, categoryLabel} from '../../lib/rotur/permission-descriptions.js';
import windowStyles from '../../css/window.css';
import styles from '../tw-security-manager-modal/security-manager-modal.css';

const groupScopes = scopes => {
    const groups = {};
    for (const scope of scopes) {
        const label = categoryLabel(scope);
        (groups[label] = groups[label] || []).push(scope);
    }
    return groups;
};

const RoturConsentBody = props => {
    const {type, data} = props;
    const groups = groupScopes(data.scopes || []);
    if (type === 'share') {
        return (
            <Box className={classNames(windowStyles.body, styles.body)}>
                <h2>{'Show activity on your profile?'}</h2>
                <p>
                    {`"${data.name || 'This project'}" wants to show that you're using it on your Rotur profile`}
                    {data.username ? ` (@${data.username}).` : '.'}
                </p>
                <Box className={styles.buttons}>
                    <Button
                        variant="dangerOutline"
                        onClick={props.onBlocked}
                    >
                        {'Block this project'}
                    </Button>
                    <Button
                        variant="secondary"
                        onClick={props.onShareNo}
                    >
                        {'Not now'}
                    </Button>
                    <Button
                        variant="primary"
                        onClick={props.onShareAll}
                    >
                        {'Allow all projects'}
                    </Button>
                    <Button
                        variant="primary"
                        onClick={props.onShareThis}
                    >
                        {'Just this project'}
                    </Button>
                </Box>
            </Box>
        );
    }
    return (
        <Box className={classNames(windowStyles.body, styles.body)}>
            {type === 'confirm' ? (
                <React.Fragment>
                    <h2>{'Confirm account action'}</h2>
                    <p>
                        {'Allow this project to '}
                        <b>{data.label}</b>
                        {data.username ? ` as @${data.username}?` : '?'}
                    </p>
                    <p>{'This action will happen once. It does not give the project ongoing approval.'}</p>
                </React.Fragment>
            ) : (
                <React.Fragment>
                    <h2>{'Connect to Rotur'}</h2>
                    <p>
                        {`"${data.name || 'This project'}" wants to use your Rotur account`}
                        {data.username ? ` (@${data.username})` : ''}
                        {' to:'}
                    </p>
                    {Object.keys(groups).map(label => (
                        <div key={label}>
                            <b>{label}</b>
                            <ul>
                                {groups[label].map(scope => (
                                    <li key={scope}>{describePermission(scope)}</li>
                                ))}
                            </ul>
                        </div>
                    ))}
                    {(data.scopes || []).length === 0 ? (
                        <p>{'This just lets the project read your public Rotur info.'}</p>
                    ) : null}
                </React.Fragment>
            )}

            <Box className={styles.buttons}>
                <Button
                    variant="dangerOutline"
                    onClick={props.onBlocked}
                >
                    {'Block this project'}
                </Button>
                <Button
                    variant="secondary"
                    onClick={props.onDenied}
                >
                    {type === 'confirm' ? 'Cancel' : 'Not now'}
                </Button>
                <Button
                    variant="primary"
                    onClick={props.onAllowed}
                >
                    {type === 'confirm' ? 'Allow once' : 'Connect'}
                </Button>
            </Box>
        </Box>
    );
};

const RoturConsentModal = props => (
    <Modal
        modal
        fitContent
        width={480}
        onRequestClose={props.type === 'share' ? props.onShareNo : props.onDenied}
        contentLabel="Rotur"
        id="roturconsentmodal"
    >
        <RoturConsentBody {...props} />
    </Modal>
);

const consentPropTypes = {
    type: PropTypes.oneOf(['consent', 'confirm', 'share']).isRequired,
    // eslint-disable-next-line react/forbid-prop-types
    data: PropTypes.object.isRequired,
    onAllowed: PropTypes.func,
    onBlocked: PropTypes.func.isRequired,
    onDenied: PropTypes.func,
    onShareThis: PropTypes.func,
    onShareAll: PropTypes.func,
    onShareNo: PropTypes.func
};

RoturConsentBody.propTypes = consentPropTypes;
RoturConsentModal.propTypes = consentPropTypes;

export {RoturConsentBody};
export default RoturConsentModal;
