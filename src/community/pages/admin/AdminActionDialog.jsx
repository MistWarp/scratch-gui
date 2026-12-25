import classNames from 'classnames';
import React from 'react';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import {AlertTriangle} from 'lucide-react';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import ReasonPicker from './ReasonPicker.jsx';
import styles from '../Admin.module.css';

const AdminActionDialog = ({dialog, busy, error, onChange, onCancel, onConfirm}) => {
    const {text: communityText} = useCommunityText();
    if (!dialog) return null;
    return (
        <ConfirmModal
            icon={dialog.icon || AlertTriangle}
            title={dialog.title}
            destructive={Boolean(dialog.danger)}
            busy={busy}
            busyLabel={communityText('Working…')}
            confirmLabel={dialog.action}
            error={error}
            onCancel={onCancel}
            onConfirm={onConfirm}
        >
            {dialog.description ? <p>{dialog.description}</p> : null}
            {(dialog.fields || []).map(field => (
                <React.Fragment key={field.key}>
                    <label className={classNames(styles.field, {[styles.reasonField]: field.reasons})}>
                        <span>{field.label}</span>
                        {field.multiline ? (
                            <textarea
                                className={styles.textarea}
                                maxLength={field.maxLength || 1000}
                                value={field.value}
                                onChange={event => onChange(field.key, event.target.value)}
                            />
                        ) : (
                            <input
                                className={styles.input}
                                maxLength={field.maxLength || 100}
                                value={field.value}
                                onChange={event => onChange(field.key, event.target.value)}
                            />
                        )}
                    </label>
                    {field.reasons ? (
                        <ReasonPicker
                            reasons={field.reasons}
                            value={field.value}
                            maxLength={field.maxLength || 1000}
                            disabled={busy}
                            onChange={value => onChange(field.key, value)}
                        />
                    ) : null}
                </React.Fragment>
            ))}
        </ConfirmModal>
    );
};

export default AdminActionDialog;
