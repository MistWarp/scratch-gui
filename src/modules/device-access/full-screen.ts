type FullScreenDocument = Partial<Document> & {
    webkitExitFullscreen?: () => unknown;
    webkitFullscreenElement?: Element | null;
};

export const leaveFullScreen = async (page: FullScreenDocument = document): Promise<void> => {
    const shown = page.fullscreenElement ?? page.webkitFullscreenElement;
    if (!shown || shown === page.documentElement) return;
    try {
        await (page.exitFullscreen ?? page.webkitExitFullscreen)?.call(page as Document);
    } catch {
        return;
    }
};
