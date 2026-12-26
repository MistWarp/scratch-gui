import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useContext, useLayoutEffect, useRef} from 'react';
import {createPortal} from 'react-dom';

import {LayerScopeContext} from '../../community/components/ui/Layer.jsx';
import placeSurface from './surface-position.js';
import styles from './dropdown.css';

const SHEET_QUERY = '(max-width: 620px)';
const SCOPED_TOKENS = [
    '--accent', '--accent-strong', '--accent-border', '--accent-soft', '--accent-softer', '--accent-contrast',
    '--bg-card', '--bg-raised', '--bg-field', '--border', '--mw-text', '--text-dim', '--text-faint'
];

const opensAsSheet = view => typeof view.matchMedia === 'function' && view.matchMedia(SHEET_QUERY).matches;

const surfaceHost = anchor => {
    const page = anchor.ownerDocument;
    const fullscreen = page.fullscreenElement;
    return fullscreen && fullscreen.contains(anchor) ? fullscreen : page.body;
};

const copyScopedTokens = (anchor, surface) => {
    const computed = anchor.ownerDocument.defaultView.getComputedStyle(anchor);
    for (const token of SCOPED_TOKENS) {
        const value = computed.getPropertyValue(token);
        if (value) surface.style.setProperty(token, value);
    }
};

const DropdownSurface = ({align, anchorRef, children, className, matchAnchor, surfaceRef, width, ...props}) => {
    const scope = useContext(LayerScopeContext);
    const placeRef = useRef(null);

    useLayoutEffect(() => {
        const anchor = anchorRef.current;
        const surface = surfaceRef.current;
        if (!anchor || !surface) return;
        const page = anchor.ownerDocument;
        const view = page.defaultView;
        copyScopedTokens(anchor, surface);

        const place = () => {
            const {style} = surface;
            const {scrollTop} = surface;
            for (const property of ['left', 'max-height', 'min-width', 'top', 'width']) style.removeProperty(property);
            if (opensAsSheet(view)) return;
            const rect = anchor.getBoundingClientRect();
            if (matchAnchor) style.minWidth = `${rect.width}px`;
            if (width) style.width = typeof width === 'number' ? `${width}px` : width;
            const {left, maxHeight, top} = placeSurface({
                align,
                anchor: rect,
                height: surface.offsetHeight,
                view: {height: view.innerHeight, width: page.documentElement.clientWidth},
                width: surface.offsetWidth
            });
            style.left = `${left}px`;
            style.top = `${top}px`;
            if (maxHeight !== null) style.maxHeight = `${maxHeight}px`;
            surface.scrollTop = scrollTop;
        };
        const onScroll = event => {
            if (!surface.contains(event.target)) place();
        };

        placeRef.current = place;
        page.addEventListener('scroll', onScroll, true);
        view.addEventListener('resize', place);
        return () => {
            page.removeEventListener('scroll', onScroll, true);
            view.removeEventListener('resize', place);
        };
    }, [align, anchorRef, matchAnchor, surfaceRef, width]);

    useLayoutEffect(() => {
        if (placeRef.current) placeRef.current();
    });

    if (!anchorRef.current) return null;
    const surface = (
        <div
            {...props}
            className={classNames(styles.surface, className)}
            data-dropdown-surface=""
            ref={surfaceRef}
        >
            {children}
        </div>
    );
    return createPortal(
        scope ? <div className={scope}>{surface}</div> : surface,
        surfaceHost(anchorRef.current)
    );
};

DropdownSurface.propTypes = {
    align: PropTypes.oneOf(['left', 'right']),
    anchorRef: PropTypes.shape({current: PropTypes.object}).isRequired,
    children: PropTypes.node,
    className: PropTypes.string,
    matchAnchor: PropTypes.bool,
    surfaceRef: PropTypes.shape({current: PropTypes.object}).isRequired,
    width: PropTypes.oneOfType([PropTypes.number, PropTypes.string])
};

DropdownSurface.defaultProps = {
    align: 'left',
    matchAnchor: false
};

export default DropdownSurface;
