const SMALL = 240;
const LARGE = 480;

const isMistWarpThumbnail = url => /^https?:$/.test(url.protocol) && /^\/thumbnails\/[^/]+\.png$/.test(url.pathname);

export const sizedThumbnail = (source, width) => {
    if (!source) return '';
    try {
        const url = new URL(source);
        if (!isMistWarpThumbnail(url)) return source;
        url.searchParams.set('w', String(width));
        return url.href;
    } catch {
        return source;
    }
};

export const smallThumbnail = source => sizedThumbnail(source, SMALL);

export const cardThumbnail = source => sizedThumbnail(source, LARGE);

export const thumbnailSources = source => {
    const small = smallThumbnail(source);
    const large = cardThumbnail(source);
    return small === large ? null : `${small} ${SMALL}w, ${large} ${LARGE}w`;
};
