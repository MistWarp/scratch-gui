import PropTypes from 'prop-types';
import React, {useCallback} from 'react';

import SelectMenu from '../dropdown/select-menu.jsx';
import styles from './packager.module.css';

const messageFor = ({choice, cloud, isOwnServer, hasOwnId}) => {
    if (!isOwnServer) return 'cloudSharing-otherServer';
    if (choice === '') return hasOwnId ? 'cloudSharing-id-help' : 'cloudSharing-title-help';
    if (choice === cloud.site) return 'cloudSharing-site-help';
    if (choice !== cloud.separate) return 'cloudSharing-id-help';
    return cloud.site ? 'cloudSharing-separate-help' : 'cloudSharing-unpublished-help';
};

const CloudSharing = ({model}) => {
    const {options, defaults, translate, cloud, editOptions} = model;
    const {projectId, cloudVariables: {cloudHost, projectId: choice}} = options;
    const hasOwnId = projectId !== defaults.projectId;
    const handleChange = useCallback(value => {
        editOptions(draft => {
            draft.cloudVariables.projectId = value;
        });
    }, [editOptions]);
    const isListed = choice === '' || choice === cloud.site || choice === cloud.separate;
    const fill = id => translate(`options.${id}`).replace('{id}', projectId);
    const choices = [
        cloud.site && {value: cloud.site, label: fill('cloudSharing-site')},
        {value: cloud.separate, label: fill('cloudSharing-separate')},
        (cloud.hasOlderCopies || hasOwnId || choice === '') && {value: '', label: fill('cloudSharing-id')},
        !isListed && {value: choice, label: translate('options.cloudSharing-id').replace('{id}', choice)}
    ].filter(Boolean);
    const isOwnServer = cloudHost === defaults.cloudVariables.cloudHost;
    const message = messageFor({choice, cloud, isOwnServer, hasOwnId});
    return (
        <React.Fragment>
            <label className="option">
                {fill('cloudSharing')}
                <SelectMenu
                    className={styles.optionSelect}
                    options={choices}
                    value={choice}
                    onChange={handleChange}
                />
            </label>
            <p>{fill(message)}</p>
            {cloud.isUnlisted && <p>{fill('cloudSharing-unlisted')}</p>}
            {isOwnServer && cloud.site && cloud.hasOlderCopies && choice !== '' &&
                <p>{fill('cloudSharing-older')}</p>}
            <p>{translate('options.cloudSharing-privacy').replace('{server}', cloudHost.replace(/^wss?:\/\//, ''))}</p>
        </React.Fragment>
    );
};

CloudSharing.propTypes = {
    model: PropTypes.shape({
        options: PropTypes.object.isRequired,
        defaults: PropTypes.object.isRequired,
        translate: PropTypes.func.isRequired,
        cloud: PropTypes.shape({
            site: PropTypes.string,
            separate: PropTypes.string.isRequired,
            isUnlisted: PropTypes.bool.isRequired,
            hasOlderCopies: PropTypes.bool.isRequired
        }).isRequired,
        editOptions: PropTypes.func.isRequired
    }).isRequired
};

export default CloudSharing;
