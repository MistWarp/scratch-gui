import {isFields} from './accent';
import {embeddedImage, fontNames} from './values';

export interface ProjectTheme {
    kind: 'custom' | 'standard';
    data: Record<string, unknown>;
}

const numberOr = (value: unknown, fallback: number): number =>
    (typeof value === 'number' && Number.isFinite(value) ? value : fallback);

export const readProjectTheme = (payload: unknown): ProjectTheme | null => {
    if (!isFields(payload) || !isFields(payload.data)) return null;
    const {kind, data} = payload;
    if (kind !== 'custom' && kind !== 'standard') return null;
    const wallpaper = isFields(data.wallpaper) ? data.wallpaper : {};
    const fonts = isFields(data.fonts) ? data.fonts : {};
    return {
        kind,
        data: {
            ...data,
            wallpaper: {
                url: embeddedImage(wallpaper.url),
                opacity: numberOr(wallpaper.opacity, 0.3),
                darkness: numberOr(wallpaper.darkness, 0),
                gridVisible: wallpaper.gridVisible !== false,
                history: []
            },
            fonts: {
                system: [...fontNames(fonts.google), ...fontNames(fonts.system)],
                google: [],
                history: []
            }
        }
    };
};
