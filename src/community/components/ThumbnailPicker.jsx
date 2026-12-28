import React, {useEffect, useState} from 'react';
import {Film} from 'lucide-react';
import {useCommunityIntl} from '../i18n.jsx';
import ConfirmModal from './ui/ConfirmModal.jsx';

const ThumbnailPicker = ({inputRef, className, onPick}) => {
    const {text} = useCommunityIntl();
    const [preview, setPreview] = useState(null);
    const [invalid, setInvalid] = useState(false);
    useEffect(() => () => {
        if (preview) URL.revokeObjectURL(preview.url);
    }, [preview]);
    const choose = event => {
        const [file] = event.target.files || [];
        event.target.value = '';
        if (!file) return;
        if (file.type !== 'image/gif' && !/\.gif$/i.test(file.name)) {
            onPick(file);
            return;
        }
        setInvalid(file.size > 1048576);
        setPreview({file, url: URL.createObjectURL(file)});
    };
    const close = () => setPreview(null);
    return (
        <React.Fragment>
            <input
                ref={inputRef}
                className={className}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                hidden
                onChange={choose}
            />
            {preview && (
                <ConfirmModal
                    icon={Film}
                    title={text('Preview thumbnail')}
                    confirmLabel={invalid ? text('Choose another GIF') : text('Use thumbnail')}
                    onCancel={close}
                    onConfirm={() => {
                        close();
                        if (invalid) inputRef.current.click();
                        else onPick(preview.file);
                    }}
                >
                    {invalid ? <p>{text('Choose a valid GIF up to 1 MB and 960 pixels per side.')}</p> : (
                        <React.Fragment>
                            <img
                                src={preview.url}
                                alt={text('Thumbnail preview')}
                                style={{width: '100%', aspectRatio: '4 / 3', objectFit: 'cover'}}
                                onLoad={event => {
                                    const {naturalWidth, naturalHeight} = event.target;
                                    if (Math.max(naturalWidth, naturalHeight) > 960) setInvalid(true);
                                }}
                                onError={() => setInvalid(true)}
                            />
                            <p>{text('GIFs can run up to 5 seconds with Plus or 15 seconds with Pro.')}</p>
                        </React.Fragment>
                    )}
                </ConfirmModal>
            )}
        </React.Fragment>
    );
};

export default ThumbnailPicker;
