const BACKPACK_DROP_ZONE = '[data-backpack-drop-zone]';
const OVERLAY_PANES = `[data-chat-pane], ${BACKPACK_DROP_ZONE}`;
const PANE_LOOKUP_INTERVAL_MS = 250;

const installWorkspacePaneGuards = (workspace, doc) => {
    let panes = [];
    let panesFoundAt = -Infinity;

    const mayBeOverPane = (x, y) => {
        const now = performance.now();
        if (now - panesFoundAt > PANE_LOOKUP_INTERVAL_MS) {
            panes = Array.from(doc.querySelectorAll(OVERLAY_PANES));
            panesFoundAt = now;
        }
        return panes.some(pane => {
            const rect = pane.getBoundingClientRect();
            return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
        });
    };

    const isOverPane = (event, selector) => {
        if (typeof event.clientX !== 'number') return false;
        if (!mayBeOverPane(event.clientX, event.clientY)) return false;
        const top = doc.elementFromPoint(event.clientX, event.clientY);
        return Boolean(top && top.closest && top.closest(selector));
    };

    const isDeleteArea = workspace.isDeleteArea.bind(workspace);
    workspace.isDeleteArea = event => {
        const area = isDeleteArea(event);
        if (area !== null && isOverPane(event, BACKPACK_DROP_ZONE)) return null;
        return area;
    };

    const isInsideBlocksArea = workspace.isInsideBlocksArea.bind(workspace);
    workspace.isInsideBlocksArea = event => {
        if (!isInsideBlocksArea(event)) return false;
        return !isOverPane(event, OVERLAY_PANES);
    };
};

export default installWorkspacePaneGuards;
