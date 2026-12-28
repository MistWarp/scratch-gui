import React, {useEffect, useState} from 'react';
import {ExternalLink, Film, Image} from 'lucide-react';
import {useCommunityIntl} from '../i18n.jsx';
import api from '../api';
import Button from './ui/Button.jsx';
import Modal from './ui/Modal.jsx';

const plusUrl = 'https://rotur.dev/membership?source=mistwarp&benefit=mistwarp/gifThumbnails&plan=plus';

const ThumbnailPicker = ({inputRef, className, onPick, ownProject, tier}) => {
    const {text} = useCommunityIntl();
    const [preview, setPreview] = useState(null);
    const [invalid, setInvalid] = useState(false);
    useEffect(() => () => {
        if (preview) URL.revokeObjectURL(preview.url);
    }, [preview]);
    const [poster, setPoster] = useState(null);
    const [plan, setPlan] = useState(null);
    const free = ownProject && ['Free', 'Lite'].includes(tier || plan);
    const pending = ownProject && !tier && plan === null;
    useEffect(() => {
        if (!preview || !ownProject || tier) return;
        let active = true;
        api.perks().then(data => {
            if (active) setPlan(data.current?.tier || false);
        }).catch(() => {
            if (active) setPlan(false);
        });
        return () => {
            active = false;
        };
    }, [preview, ownProject, tier]);
    useEffect(() => {
        if (!preview || invalid) return;
        let active = true;
        const image = new window.Image();
        image.onload = () => {
            if (!active || Math.max(image.naturalWidth, image.naturalHeight) > 960) return;
            const canvas = document.createElement('canvas');
            const scale = Math.min(1, 480 / Math.max(image.naturalWidth, image.naturalHeight));
            canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            const context = canvas.getContext('2d');
            if (!context) return setInvalid(true);
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            canvas.toBlob(blob => {
                if (active) {
                    if (blob) setPoster(blob);
                    else setInvalid(true);
                }
            }, 'image/png');
        };
        image.src = preview.url;
        return () => {
            active = false;
        };
    }, [preview, invalid]);
    const choose = event => {
        const [file] = event.target.files || [];
        event.target.value = '';
        if (!file) return;
        if (file.type !== 'image/gif' && !/\.gif$/i.test(file.name)) {
            onPick(file);
            return;
        }
        setPlan(null);
        setPoster(null);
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
                <Modal
                    icon={Film}
                    title={text('Preview thumbnail')}
                    onClose={close}
                    actions={(
                        <React.Fragment>
                            <Button onClick={close}>{text('Cancel')}</Button>
                            {invalid ? (
                                <Button
                                    variant="primary"
                                    onClick={() => {
                                        close();
                                        inputRef.current.click();
                                    }}
                                >
                                    {text('Choose another GIF')}
                                </Button>
                            ) : (
                                <Button
                                    variant={free ? 'primary' : 'secondary'}
                                    disabled={!poster}
                                    onClick={() => {
                                        close();
                                        onPick(poster);
                                    }}
                                >
                                    <Image size={16} />{text('Use first frame')}
                                </Button>
                            )}
                        </React.Fragment>
                    )}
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
                            {free && poster ? <p>{text('You can use the first frame for free.')}</p> : null}
                            {free ? (
                                <Button as="a" href={plusUrl} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink size={16} />{text('Animate with Plus')}
                                </Button>
                            ) : pending ? null : (
                                <Button
                                    variant="primary"
                                    disabled={!poster}
                                    onClick={() => {
                                        close();
                                        onPick(preview.file);
                                    }}
                                >
                                    <Film size={16} />{text('Use GIF')}
                                </Button>
                            )}
                        </React.Fragment>
                    )}
                </Modal>
            )}
        </React.Fragment>
    );
};

export default ThumbnailPicker;
