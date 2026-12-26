const GAP = 6;
const MARGIN = 8;

const placeSurface = ({anchor, height, view, width, align}) => {
    const below = view.height - anchor.bottom - GAP - MARGIN;
    const above = anchor.top - GAP - MARGIN;
    const opensDown = height <= below || below >= above;
    const available = Math.max(0, opensDown ? below : above);
    const shownHeight = Math.min(height, available);
    const wantedLeft = align === 'left' ? anchor.left : anchor.right - width;
    return {
        left: Math.max(MARGIN, Math.min(wantedLeft, view.width - width - MARGIN)),
        maxHeight: height > available ? available : null,
        top: opensDown ? anchor.bottom + GAP : anchor.top - GAP - shownHeight
    };
};

export default placeSurface;
