import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage} from 'react-intl';
import {CloudOff, CloudUpload, Eye, FileText, FolderInput, HardDriveDownload} from 'lucide-react';

import messages from './messages.js';
import styles from './collaboration-modal.css';

const Consequences = ({inProject, isViewer, hasDrafts}) => {
    const items = [
        {icon: FolderInput, message: messages.consequenceReplace},
        {icon: HardDriveDownload, message: messages.consequenceBackup}
    ];
    if (isViewer) items.push({icon: Eye, message: messages.consequenceViewer});
    else if (inProject) items.push({icon: CloudUpload, message: messages.consequenceProjectSaving});
    else items.push({icon: CloudOff, message: messages.consequenceSaving});
    if (hasDrafts) items.push({icon: FileText, message: messages.consequenceDrafts});
    return (
        <ul className={styles.consequences}>
            {items.map(({icon: Icon, message}) => (
                <li key={message.id}>
                    <Icon
                        size={18}
                        aria-hidden="true"
                    />
                    <FormattedMessage {...message} />
                </li>
            ))}
        </ul>
    );
};

Consequences.propTypes = {
    inProject: PropTypes.bool,
    isViewer: PropTypes.bool,
    hasDrafts: PropTypes.bool
};

export default Consequences;
