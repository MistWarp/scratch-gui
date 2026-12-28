/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useRef, useState} from 'react';
import {ArrowRightLeft, Eye, EyeOff, Pencil, Shield, User} from 'lucide-react';
import Dropdown from '../../../components/dropdown/dropdown.jsx';
import api from '../../api';
import {useCommunityIntl} from '../../i18n.jsx';
import Button from '../../components/ui/Button.jsx';
import {MenuLink, MenuSeparator} from '../../components/ui/Menu.jsx';
import ExtensionDetailsModal from '../../components/extensions/ExtensionDetailsModal.jsx';
import AdminActionDialog from './AdminActionDialog.jsx';
import {adminUserPath} from './admin-links.js';

const ExtensionModeration = ({canEdit, extension, onDone}) => {
    const {text} = useCommunityIntl();
    const {id, author, name, status} = extension;
    const removed = status === 'removed';
    const [action, setAction] = useState('');
    const [value, setValue] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);
    const owner = value.trim().replace(/^@/, '').trim();
    const open = (close, kind) => {
        close(false);
        setError('');
        setValue('');
        setAction(kind);
    };

    const dialogs = {
        owner: {
            icon: ArrowRightLeft,
            title: text('Change owner of {name}', {name}),
            description: text('The current owner is @{author}. The new owner will be able to edit the listing and submit new versions.', {author}),
            fields: [{key: 'owner', label: text('New owner’s Rotur username'), value}],
            action: text('Continue')
        },
        transfer: {
            icon: ArrowRightLeft,
            title: text('Transfer {name} to @{owner}?', {name, owner}),
            description: text('@{author} will lose access to manage this extension. Published versions and project links will keep working.', {author}),
            action: text('Transfer ownership')
        },
        remove: {
            icon: EyeOff,
            title: text('Remove {name}?', {name}),
            description: text('This takes the code offline, deletes the banner and makes projects using it private. The owner gets your reason.'),
            fields: [{key: 'reason', label: text('Reason for removal'), value, multiline: true}],
            danger: true,
            action: text('Remove extension')
        },
        restore: {
            icon: Eye,
            title: text('Restore {name}?', {name}),
            description: text('This restores the previous listing status. Projects stay private and the banner is not restored.'),
            action: text('Restore extension')
        }
    };

    const confirm = async () => {
        if (inFlight.current) return;
        if (action === 'owner') {
            if (!owner) return setError(text('Enter a Rotur username.'));
            if (owner.toLowerCase() === author.toLowerCase()) return setError(text('Choose a different owner.'));
            setAction('transfer');
            return;
        }
        if (action === 'remove' && !value.trim()) return setError(text('Give the owner a reason for removal.'));
        const release = () => {
            inFlight.current = false;
        };
        inFlight.current = true;
        setBusy(true);
        setError('');
        try {
            if (action === 'transfer') {
                const result = await api.admin.transferStoreExtension(id, author, owner);
                onDone(text('@{owner} now owns {name}.', {owner: result.extension.author, name}));
            } else if (action === 'remove') {
                const result = await api.admin.removeStoreExtension(id, value.trim());
                onDone(text('Extension removed. {count, plural, one {# project was made private.} other {# projects were made private.}}', {count: result.affected}));
            } else if (action === 'restore') {
                await api.admin.restoreStoreExtension(id);
                onDone(text('Extension restored.'));
            }
            setAction('');
        } catch (e) {
            setError(e.message || text('Could not update this extension.'));
            if (action === 'transfer') setAction('owner');
        } finally {
            release();
            setBusy(false);
        }
    };

    return (
        <>
            <Dropdown
                align="right"
                renderTrigger={({open: expanded, toggle}) => (
                    <Button aria-expanded={expanded} aria-haspopup="menu" onClick={toggle}>
                        <Shield aria-hidden="true" size={16} />
                        {text('Moderate')}
                    </Button>
                )}
            >
                {({close}) => (
                    <>
                        {canEdit ? (
                            <MenuLink onClick={() => open(close, 'details')}>
                                <Pencil aria-hidden="true" size={15} />
                                {text('Edit details')}
                            </MenuLink>
                        ) : null}
                        <MenuLink onClick={() => open(close, 'owner')}>
                            <ArrowRightLeft aria-hidden="true" size={15} />
                            {text('Change owner')}
                        </MenuLink>
                        <MenuLink to={adminUserPath(author)}>
                            <User aria-hidden="true" size={15} />
                            {text('Moderate @{author}', {author})}
                        </MenuLink>
                        <MenuSeparator />
                        <MenuLink danger={!removed} onClick={() => open(close, removed ? 'restore' : 'remove')}>
                            {removed ? <Eye aria-hidden="true" size={15} /> : <EyeOff aria-hidden="true" size={15} />}
                            {removed ? text('Restore extension') : text('Remove extension')}
                        </MenuLink>
                    </>
                )}
            </Dropdown>
            {canEdit && action === 'details' ? (
                <ExtensionDetailsModal
                    moderating
                    extension={extension}
                    onClose={() => setAction('')}
                    onSaved={() => {
                        setAction('');
                        onDone(text('Extension details updated.'));
                    }}
                />
            ) : null}
            <AdminActionDialog
                dialog={dialogs[action]}
                busy={busy}
                error={error}
                onChange={(key, next) => {
                    setError('');
                    setValue(next);
                }}
                onCancel={() => {
                    if (!inFlight.current) setAction('');
                }}
                onConfirm={confirm}
            />
        </>
    );
};

ExtensionModeration.propTypes = {
    canEdit: PropTypes.bool.isRequired,
    extension: PropTypes.shape({
        id: PropTypes.string.isRequired,
        author: PropTypes.string.isRequired,
        name: PropTypes.string.isRequired,
        status: PropTypes.string.isRequired
    }).isRequired,
    onDone: PropTypes.func.isRequired
};

export default ExtensionModeration;
