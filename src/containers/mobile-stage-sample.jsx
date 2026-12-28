import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {FormattedMessage} from 'react-intl';
import {connect} from 'react-redux';

import {getEventXY} from '../lib/utils/touch';
import styles from '../components/gui/gui.css';

const MobileStageSample = ({renderer, sample}) => {
    const canvas = useRef(null);
    const [ready, setReady] = useState(false);
    useEffect(() => {
        setReady(false);
        if (!sample || !renderer) return;
        const preview = canvas.current;
        const context = preview.getContext('2d');
        const pixel = document.createElement('canvas');
        pixel.width = 1;
        pixel.height = 1;
        const source = pixel.getContext('2d');
        if (!context || !source) return;
        let active = true;
        const image = new Image();
        image.onload = () => {
            if (!active) return;
            const scale = Math.min(1, 720 / Math.max(image.width, image.height));
            preview.width = Math.max(1, Math.round(image.width * scale));
            preview.height = Math.max(1, Math.round(image.height * scale));
            context.drawImage(image, 0, 0, preview.width, preview.height);
            setReady(true);
        };
        renderer.requestSnapshot(url => {
            if (active && url) image.src = url;
        });
        const pick = event => {
            if (event.touches?.length || (typeof event.button === 'number' && event.button !== 0)) return;
            const rect = preview.getBoundingClientRect();
            const point = getEventXY(event);
            const x = (point.x - rect.left) / rect.width;
            const y = (point.y - rect.top) / rect.height;
            if (!(x >= 0 && x < 1 && y >= 0 && y < 1)) return;
            source.drawImage(image, Math.floor(x * image.width), Math.floor(y * image.height), 1, 1, 0, 0, 1, 1);
            const color = source.getImageData(0, 0, 1, 1);
            if (event.changedTouches && event.cancelable) event.preventDefault();
            sample(`#${Array.from(color.data.slice(0, 3), c => c.toString(16).padStart(2, '0')).join('')}`);
        };
        preview.addEventListener('mouseup', pick);
        preview.addEventListener('touchend', pick);
        return () => {
            active = false;
            preview.removeEventListener('mouseup', pick);
            preview.removeEventListener('touchend', pick);
        };
    }, [renderer, sample]);
    if (!sample) return null;
    return (
        <div
            className={styles.stageSample}
            hidden={!ready}
        >
            <FormattedMessage
                id="mw.paint.sampleStage"
                description="Touch a color in the stage thumbnail while the costume eyedropper is active"
                defaultMessage="Pick from stage"
            />
            <canvas ref={canvas} />
        </div>
    );
};

MobileStageSample.propTypes = {
    renderer: PropTypes.shape({requestSnapshot: PropTypes.func.isRequired}),
    sample: PropTypes.func
};

export default connect(state => {
    const picker = state.scratchPaint?.color?.eyeDropper;
    return {sample: picker?.active && !state.scratchGui.colorPicker.active ? picker.callback : null};
})(MobileStageSample);
