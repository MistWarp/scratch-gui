import {embeddedImage} from '../theme-values';

export const itemPicture = (visual: unknown): string => {
    const {type, url} = (visual ?? {}) as {type?: unknown; url?: unknown};
    if (type === 'costume') return typeof url === 'string' ? url : '';
    return embeddedImage(url);
};
