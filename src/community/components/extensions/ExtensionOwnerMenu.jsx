/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useState} from 'react';
import {Eye, EyeOff, MoreHorizontal, Pencil, Trash2} from 'lucide-react';
import Dropdown from '../../../components/dropdown/dropdown.jsx';
import api from '../../api';
import {useCommunityIntl} from '../../i18n.jsx';
import ConfirmModal from '../ui/ConfirmModal.jsx';
import IconButton from '../ui/IconButton.jsx';
import {MenuLink, MenuSeparator} from '../ui/Menu.jsx';
import ExtensionDetailsModal from './ExtensionDetailsModal.jsx';

const ExtensionOwnerMenu = ({extension, onChange, onDeleted, onError, size}) => {
    const {text: communityText} = useCommunityIntl();
    const [dialog, setDialog] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const isListed = extension.status === 'published';

    const setListed = async () => {
        setBusy(true);
        onError('');
        try {
            const {status} = await api.setExtensionListed(extension.id, !isListed);
            onChange({status});
        } catch (listedError) {
            onError(listedError.message);
        }
        setBusy(false);
    };
    const remove = async () => {
        setBusy(true);
        setError('');
        try {
            await api.deleteExtension(extension.id);
        } catch (removeError) {
            setError(removeError.message);
            setBusy(false);
            return;
        }
        onDeleted();
    };

    return (
        <>
            <Dropdown
                align="right"
                renderTrigger={({open, toggle}) => (
                    <IconButton
                        aria-expanded={open}
                        aria-haspopup="menu"
                        busy={busy && !dialog}
                        label={communityText('Manage {name}', {name: extension.name})}
                        size={size}
                        onClick={toggle}
                    >
                        <MoreHorizontal aria-hidden="true" size={size ? 16 : 18} />
                    </IconButton>
                )}
            >
                {({close}) => (
                    <>
                        <MenuLink
                            onClick={() => {
                                close(false);
                                setDialog('details');
                            }}
                        >
                            <Pencil aria-hidden="true" size={15} />
                            {communityText('Edit details')}
                        </MenuLink>
                        {extension.version ? (
                            <MenuLink
                                onClick={() => {
                                    close();
                                    setListed();
                                }}
                            >
                                {isListed ? <EyeOff aria-hidden="true" size={15} /> : <Eye aria-hidden="true" size={15} />}
                                {isListed ? communityText('Hide from the store') : communityText('Show in the store')}
                            </MenuLink>
                        ) : null}
                        <MenuSeparator />
                        <MenuLink
                            danger
                            onClick={() => {
                                close(false);
                                setError('');
                                setDialog('delete');
                            }}
                        >
                            <Trash2 aria-hidden="true" size={15} />
                            {communityText('Delete')}
                        </MenuLink>
                    </>
                )}
            </Dropdown>
            {dialog === 'details' ? (
                <ExtensionDetailsModal
                    extension={extension}
                    onClose={() => setDialog('')}
                    onSaved={saved => {
                        onChange(saved);
                        setDialog('');
                    }}
                />
            ) : null}
            {dialog === 'delete' ? (
                <ConfirmModal
                    destructive
                    busy={busy}
                    busyLabel={communityText('Deleting…')}
                    confirmLabel={communityText('Delete')}
                    error={error}
                    title={communityText('Delete {name}?', {name: extension.name})}
                    onCancel={() => setDialog('')}
                    onConfirm={remove}
                >
                    <p>
                        {communityText('It leaves the store with its banner and votes, and nobody can add it anymore. You can\'t undo this.')}
                    </p>
                    {extension.version ? (
                        <p>
                            {communityText('{count, plural, =0 {Its published code stays online, so nothing that loads it breaks.} one {# project uses it. Its published code stays online, so that project keeps working.} other {# projects use it. Its published code stays online, so they keep working.}}', {count: extension.projects})}
                        </p>
                    ) : null}
                </ConfirmModal>
            ) : null}
        </>
    );
};

ExtensionOwnerMenu.propTypes = {
    extension: PropTypes.shape({
        id: PropTypes.string,
        name: PropTypes.string,
        projects: PropTypes.number,
        status: PropTypes.string,
        version: PropTypes.string
    }).isRequired,
    onChange: PropTypes.func.isRequired,
    onDeleted: PropTypes.func.isRequired,
    onError: PropTypes.func.isRequired,
    size: PropTypes.string
};

export default ExtensionOwnerMenu;
