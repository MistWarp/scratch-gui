/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useState} from 'react';
import {Undo2} from 'lucide-react';
import api from '../../api';
import {useCommunityIntl} from '../../i18n.jsx';
import Button from '../ui/Button.jsx';
import ConfirmModal from '../ui/ConfirmModal.jsx';

const RemoveVersionButton = ({extensionId, onRemoved, version}) => {
    const {text: communityText} = useCommunityIntl();
    const [isAsking, setIsAsking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const isPublished = version.status === 'published';
    const remove = async () => {
        setBusy(true);
        setError('');
        try {
            await api.removeExtensionVersion(extensionId, version.version, version.submission, !isPublished);
        } catch (removeError) {
            setError(removeError.message);
            setBusy(false);
            return;
        }
        setIsAsking(false);
        setBusy(false);
        onRemoved();
    };
    return (
        <>
            <Button size="small" onClick={() => setIsAsking(true)}>
                <Undo2 aria-hidden="true" size={14} />
                {isPublished ? communityText('Take back') : communityText('Withdraw')}
            </Button>
            {isAsking ? (
                <ConfirmModal
                    destructive
                    busy={busy}
                    confirmLabel={isPublished ? communityText('Take back') : communityText('Withdraw')}
                    error={error}
                    title={isPublished ?
                        communityText('Take back version {version}?', {version: version.version}) :
                        communityText('Withdraw version {version}?', {version: version.version})}
                    onCancel={() => setIsAsking(false)}
                    onConfirm={remove}
                >
                    {isPublished ?
                        communityText('People get the version before it instead. Projects that already use it keep working. The next version needs a higher number.') :
                        communityText('It won\'t be checked or published. It still counts towards today\'s submissions.')}
                </ConfirmModal>
            ) : null}
        </>
    );
};

RemoveVersionButton.propTypes = {
    extensionId: PropTypes.string.isRequired,
    onRemoved: PropTypes.func.isRequired,
    version: PropTypes.shape({submission: PropTypes.string, status: PropTypes.string, version: PropTypes.string}).isRequired
};

export default RemoveVersionButton;
