import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {Check} from 'lucide-react';

import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import Button from '../../components/ui/Button.jsx';
import styles from './Manage.module.css';

const SaveBar = ({changedIn, dirty, error, onDiscard, onSave, saved, saving}) => {
    const {text: communityText} = useCommunityText();
    const visible = dirty || saving || saved;
    let message = null;
    if (error) message = error;
    else if (dirty || saving) {
        message = changedIn.length ?
            communityText('Unsaved changes in {sections}', {sections: changedIn.join(', ')}) :
            communityText('You have unsaved changes');
    } else if (saved) message = communityText('All changes saved');
    return (
        <div className={classNames(styles.saveBar, {[styles.saveBarVisible]: visible})}>
            <span
                className={error ? styles.saveError : styles.saveMessage}
                role={error ? 'alert' : 'status'}
            >
                {saved && !dirty ? <Check size={16} aria-hidden="true" /> : null}
                {message}
            </span>
            {dirty || saving ? (
                <span className={styles.saveActions}>
                    <Button disabled={saving} onClick={onDiscard}>{communityText('Discard')}</Button>
                    <Button
                        variant="primary"
                        busy={saving}
                        busyLabel={communityText('Saving…')}
                        onClick={onSave}
                    >
                        <Check size={16} aria-hidden="true" />{communityText('Save changes')}
                    </Button>
                </span>
            ) : null}
        </div>
    );
};

SaveBar.propTypes = {
    changedIn: PropTypes.arrayOf(PropTypes.string).isRequired,
    dirty: PropTypes.bool.isRequired,
    error: PropTypes.string,
    onDiscard: PropTypes.func.isRequired,
    onSave: PropTypes.func.isRequired,
    saved: PropTypes.bool.isRequired,
    saving: PropTypes.bool.isRequired
};

export default SaveBar;
