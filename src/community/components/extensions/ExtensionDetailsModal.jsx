/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useState} from 'react';
import api from '../../api';
import {splitTags} from '../../extension-source.js';
import {useCommunityIntl} from '../../i18n.jsx';
import Button from '../ui/Button.jsx';
import Modal from '../ui/Modal.jsx';
import Notice from '../ui/Notice.jsx';
import styles from './ExtensionForm.module.css';

const FORM_ID = 'extension-details';

const ExtensionDetailsModal = ({extension, moderating, onClose, onSaved}) => {
    const {text: communityText} = useCommunityIntl();
    const [fields, setFields] = useState({
        description: extension.description,
        homepage: extension.homepage,
        tags: extension.tags.join(', ')
    });
    const [expected] = useState(() => ({
        description: extension.description,
        homepage: extension.homepage,
        tags: extension.tags,
        version: extension.version
    }));
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const field = key => ({
        value: fields[key],
        onChange: event => {
            const {value} = event.target;
            setFields(current => ({...current, [key]: value}));
        }
    });
    const save = async event => {
        event.preventDefault();
        setSaving(true);
        setError('');
        try {
            const details = {...fields, tags: splitTags(fields.tags)};
            const answer = moderating ?
                await api.admin.editStoreExtension(extension.id, {...details, expected, currentOwner: extension.author, reason: reason.trim()}) :
                await api.updateExtension(extension.id, details);
            onSaved(answer.extension);
        } catch (saveError) {
            setError(saveError.message);
            setSaving(false);
        }
    };

    return (
        <Modal
            dismissDisabled={saving}
            title={communityText('Edit {name}', {name: extension.name})}
            onClose={onClose}
            actions={(
                <>
                    <Button disabled={saving} onClick={onClose}>{communityText('Cancel')}</Button>
                    <Button
                        busy={saving}
                        disabled={moderating && !reason.trim()}
                        busyLabel={communityText('Saving…')}
                        form={FORM_ID}
                        type="submit"
                        variant="primary"
                    >{communityText('Save')}</Button>
                </>
            )}
        >
            <form className={styles.form} id={FORM_ID} onSubmit={save}>
                <label>
                    {communityText('Description')}
                    <textarea maxLength="500" minLength="10" required {...field('description')} />
                </label>
                <label>
                    {communityText('Tags (optional)')}
                    <input placeholder={communityText('sound, tools')} {...field('tags')} />
                </label>
                <label>
                    {communityText('Link to the source (optional)')}
                    <input maxLength="300" placeholder="https://" type="url" {...field('homepage')} />
                </label>
                {moderating ? (
                    <label>
                        {communityText('Reason for the edit')}
                        <textarea maxLength="500" required value={reason} onChange={event => setReason(event.target.value)} />
                        <small>{communityText('Your account, reason and changes will be recorded.')}</small>
                    </label>
                ) : <small>{communityText('The name and the code change when you publish a new version.')}</small>}
                {error ? <Notice variant="error">{error}</Notice> : null}
            </form>
        </Modal>
    );
};

ExtensionDetailsModal.propTypes = {
    extension: PropTypes.shape({
        author: PropTypes.string,
        description: PropTypes.string,
        homepage: PropTypes.string,
        id: PropTypes.string,
        name: PropTypes.string,
        tags: PropTypes.arrayOf(PropTypes.string),
        version: PropTypes.string
    }).isRequired,
    moderating: PropTypes.bool,
    onClose: PropTypes.func.isRequired,
    onSaved: PropTypes.func.isRequired
};

export default ExtensionDetailsModal;
