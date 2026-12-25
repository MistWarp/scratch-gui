import PropTypes from 'prop-types';
import React, {useLayoutEffect, useRef} from 'react';
import {getBlockHeight, renderBlock} from '../../lib/spotlight/BlockRenderer.js';
import styles from './block-preview.module.css';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const SCALE = 0.7;
const MARGIN = 2;
const HALF_BLOCK_HEIGHT = 24;

const BlockPreview = ({block}) => {
    const svgRef = useRef(null);
    useLayoutEffect(() => {
        const svg = svgRef.current;
        const group = svg.appendChild(document.createElementNS(SVG_NAMESPACE, 'g'));
        const {width} = renderBlock(block, group);
        const height = getBlockHeight(block);
        group.setAttribute(
            'transform',
            `scale(${SCALE}) translate(${MARGIN}, ${HALF_BLOCK_HEIGHT + MARGIN})`
        );
        svg.setAttribute('width', (width + (MARGIN * 2)) * SCALE);
        svg.setAttribute('height', height * SCALE);
        return () => group.remove();
    }, [block]);
    return (
        <svg
            aria-hidden="true"
            className={styles.preview}
            ref={svgRef}
        />
    );
};

BlockPreview.propTypes = {
    block: PropTypes.shape({typeInfo: PropTypes.object}).isRequired
};

export default BlockPreview;
