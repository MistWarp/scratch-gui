/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React from 'react';
import {Trash2} from 'lucide-react';

import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import ConfirmModal from './ui/ConfirmModal.jsx';

const TrashProjectModal = ({busy, error, onCancel, onConfirm, project}) => {
    const {text: communityText} = useCommunityText();
    return (
        <ConfirmModal
            destructive
            icon={Trash2}
            title={communityText('Move project to Trash?')}
            confirmLabel={communityText('Move to Trash')}
            busy={busy}
            busyLabel={communityText('Moving…')}
            error={error}
            onConfirm={onConfirm}
            onCancel={onCancel}
        >
            {project.shared ?
                communityText('"{value1}" will be unshared and moved to Trash. You can restore it from My stuff until Trash is cleared.', {value1: project.title}) :
                communityText('"{value1}" will be moved to Trash. You can restore it from My stuff until Trash is cleared.', {value1: project.title})}
        </ConfirmModal>
    );
};

TrashProjectModal.propTypes = {
    busy: PropTypes.bool,
    error: PropTypes.string,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
    project: PropTypes.object.isRequired
};

export default TrashProjectModal;
