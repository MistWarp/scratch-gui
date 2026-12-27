/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {ImagePlus} from 'lucide-react';
import {cardThumbnail} from '../../sized-thumbnail.js';
import {useCommunityIntl} from '../../i18n.jsx';
import Notice from '../ui/Notice.jsx';
import {BANNER_TYPES, readBanner} from './banner-file.js';
import styles from './ExtensionForm.module.css';

const BannerPicker = ({image, onPick}) => {
    const {text: communityText} = useCommunityIntl();
    const [preview, setPreview] = useState('');
    const [error, setError] = useState('');
    const reads = useRef(0);
    useEffect(() => () => URL.revokeObjectURL(preview), [preview]);
    useEffect(() => () => {
        reads.current = Infinity;
    }, []);

    const pick = async event => {
        const [file] = event.target.files;
        if (!file) return;
        const read = ++reads.current;
        setError('');
        try {
            const banner = await readBanner(file);
            if (reads.current !== read) return;
            setPreview(URL.createObjectURL(banner));
            onPick(banner);
        } catch {
            if (reads.current === read) setError(communityText('That image could not be opened.'));
        }
    };

    const shown = preview || cardThumbnail(image);
    return (
        <>
            <label className={styles.file}>
                {shown ? <img alt="" className={styles.banner} src={shown} /> : <ImagePlus aria-hidden="true" size={22} />}
                <span className={styles.fileText}>
                    <strong>{shown ? communityText('Change the banner') : communityText('Choose a banner (optional)')}</strong>
                    <small>{communityText('Shown in the store and the editor. 1200 × 600 fits exactly, anything else is cropped.')}</small>
                </span>
                <input
                    accept={BANNER_TYPES}
                    aria-label={communityText('Banner image')}
                    type="file"
                    onChange={pick}
                />
            </label>
            {error ? <Notice variant="error">{error}</Notice> : null}
        </>
    );
};

BannerPicker.propTypes = {
    image: PropTypes.string,
    onPick: PropTypes.func.isRequired
};

export default BannerPicker;
