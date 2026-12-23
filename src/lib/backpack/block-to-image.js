import computedStyleToInlineStyle from 'computed-style-to-inline-style';
import LazyScratchBlocks from '../tw-lazy-scratch-blocks';
import {drawOffscreenBlocks} from '../../modules/block-drawing';

const cloneBlockSvg = block => {
    drawOffscreenBlocks(block);
    return block.getSvgRoot().cloneNode(true /* deep */);
};

const captureBlockSvg = blockId => {
    // Not sure any better way to access the scratch-blocks workspace than this...
    const ScratchBlocks = LazyScratchBlocks.get();
    const workspace = ScratchBlocks.getMainWorkspace();
    const block = workspace.getBlockById(blockId);
    const frame = block ? null : workspace.getFrameById(blockId);
    if (!block && !frame) return null;
    const blockSvg = block ? cloneBlockSvg(block) : frame.getSvgRoot().cloneNode(true /* deep */);

    // The scripts inside a frame are siblings of it on the workspace
    // canvas, not children, so they have to be cloned in separately and
    // offset to keep the layout they had inside the frame.
    if (frame) {
        const origin = frame.getXY();
        for (const member of frame.getMembers()) {
            const memberSvg = cloneBlockSvg(member);
            const xy = member.getRelativeToSurfaceXY();
            memberSvg.style.display = '';
            memberSvg.setAttribute(
                'transform', `translate(${xy.x - origin.x} ${xy.y - origin.y})`);
            blockSvg.appendChild(memberSvg);
        }
    }
    return blockSvg;
};

const renderBlockSvg = blockSvg => {
    // TW: Fixes issues caused by scratch-blocks block hiding
    blockSvg.style.display = '';

    // Strip &nbsp; entities that cannot be inlined
    blockSvg.innerHTML = blockSvg.innerHTML.replace(/&nbsp;/g, ' ');

    // Create an <svg> element to put the cloned blockSvg inside
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('xmlns', NS);
    svg.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    svg.appendChild(blockSvg);

    // Needs to be on the DOM to get CSS properties and correct sizing
    document.body.appendChild(svg);

    const padding = 10;
    const extraHatPadding = 16;
    const topPadding = padding + (blockSvg.getAttribute('data-shapes') === 'hat' ? extraHatPadding : 0);
    const leftPadding = padding;
    blockSvg.setAttribute('transform', `translate(${leftPadding} ${topPadding})`);

    const bounds = blockSvg.getBoundingClientRect();
    const width = Math.ceil(bounds.width + (2 * padding));
    const height = Math.ceil(bounds.height + (2 * padding));
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    // We need to inline the styles set by CSS rules because
    // not all the styles are set directly on the SVG. This makes the
    // image styled the same way the block actually appears.
    computedStyleToInlineStyle(svg, {
        recursive: true,
        // Enumerate the specific properties we need to inline.
        // Specifically properties that are set from CSS in scratch-blocks
        properties: ['fill', 'font-family', 'font-size', 'font-weight']
    });

    // Once we have the svg inlined, remove it from the DOM
    svg.parentNode.removeChild(svg);
    return svg;
};

/**
 * Given a blockId, return a data-uri image that can be used to create a thumbnail.
 * @param {string} blockId the ID of the block, or frame, to imagify
 * @return {Promise} resolves to a data-url of a picture of the blocks
 */
export default function (blockId) {
    const blockSvg = captureBlockSvg(blockId);
    if (!blockSvg) return Promise.reject(new Error(`No block or frame with id ${blockId}`));

    // Once we have the cloned SVG, do the rest in a setTimeout to prevent
    // blocking the drag end from finishing promptly.
    return new Promise(resolve => {
        setTimeout(() => {
            const svgString = (new XMLSerializer()).serializeToString(renderBlockSvg(blockSvg));
            resolve(`data:image/svg+xml;utf-8,${encodeURIComponent(svgString)}`);
        }, 10);
    });
}

export {captureBlockSvg, renderBlockSvg};
