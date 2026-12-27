import PropTypes from 'prop-types';
import React, {useState} from 'react';
import {ImagePlus, Trash2} from 'lucide-react';
import api from '../../api';
import {useCommunityIntl} from '../../i18n.jsx';
import Button from '../ui/Button.jsx';
import {BANNER_TYPES, readBanner} from './banner-file.js';
import {ExtensionImage} from './ExtensionCard.jsx';
import styles from './ExtensionBanner.module.css';

const ExtensionBanner = ({extension, isAuthor, onChange, onError}) => {
    const {text: communityText} = useCommunityIntl();
    const [busy, setBusy] = useState(false);

    const change = async work => {
        setBusy(true);
        onError('');
        try {
            const {banner, image} = await work();
            onChange({banner, image});
        } catch (error) {
            onError(error.message);
        }
        setBusy(false);
    };
    const upload = event => {
        const [file] = event.target.files;
        event.target.value = '';
        if (file) change(async () => api.setExtensionBanner(extension.id, await readBanner(file)));
    };

    return (
        <div className={styles.banner}>
            <div className={styles.image}><ExtensionImage extension={extension} /></div>
            {isAuthor ? (
                <div className={styles.actions}>
                    <Button
                        as="label"
                        busy={busy}
                        className={styles.upload}
                        size="small"
                    >
                        <ImagePlus aria-hidden="true" size={14} />
                        {extension.image ? communityText('Change banner') : communityText('Add a banner')}
                        <input
                            accept={BANNER_TYPES}
                            disabled={busy}
                            type="file"
                            onChange={upload}
                        />
                    </Button>
                    {extension.banner ? (
                        <Button
                            aria-label={communityText('Remove banner')}
                            disabled={busy}
                            size="small"
                            title={communityText('Remove banner')}
                            onClick={() => change(() => api.removeExtensionBanner(extension.id))}
                        >
                            <Trash2 aria-hidden="true" size={14} />
                        </Button>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
};

ExtensionBanner.propTypes = {
    extension: PropTypes.shape({
        banner: PropTypes.bool,
        id: PropTypes.string,
        image: PropTypes.string,
        name: PropTypes.string
    }).isRequired,
    isAuthor: PropTypes.bool.isRequired,
    onChange: PropTypes.func.isRequired,
    onError: PropTypes.func.isRequired
};

export default ExtensionBanner;
