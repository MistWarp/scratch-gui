import {isThemeColor, isThemeName, isThemeValue} from './values';

type Fields = Record<string, unknown>;
type BlockValue = string | number;

export interface GradientStop {
    color: string;
    position: number;
}

export interface ThemeAccent {
    colors?: GradientStop[];
    direction?: number | string;
    primaryColor?: string;
    guiColors?: Record<string, string>;
    blockColors?: Record<string, BlockValue | Record<string, BlockValue>>;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export const isFields = (value: unknown): value is Fields =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const isBlockValue = (value: unknown): value is BlockValue => isFiniteNumber(value) || isThemeValue(value);

const namedValues = <Value>(fields: Fields, allowed: (value: unknown) => value is Value): Record<string, Value> =>
    Object.fromEntries(Object.entries(fields)
        .filter((entry): entry is [string, Value] => isThemeName(entry[0]) && allowed(entry[1])));

const readStops = (stops: unknown[]): GradientStop[] => stops
    .map((stop, index) => {
        if (!isFields(stop) || !isThemeColor(stop.color)) return null;
        const position = stop.position === null || stop.position === '' ? NaN : Number(stop.position);
        return {
            color: stop.color,
            position: Number.isFinite(position) ? position : (index / Math.max(1, stops.length - 1)) * 100
        };
    })
    .filter(stop => stop !== null);

const readBlockColors = (fields: Fields): NonNullable<ThemeAccent['blockColors']> => ({
    ...namedValues(fields, isBlockValue),
    ...Object.fromEntries(Object.entries(fields)
        .filter((entry): entry is [string, Fields] => isThemeName(entry[0]) && isFields(entry[1]))
        .map(([name, values]) => [name, namedValues(values, isBlockValue)]))
});

export const readThemeAccent = (
    accent: unknown, guiColorNames: ReadonlySet<string>
): ThemeAccent | string | null => {
    if (typeof accent === 'string') return isThemeName(accent) ? accent : null;
    if (!isFields(accent)) return null;
    const read: ThemeAccent = {};
    if (Array.isArray(accent.colors)) read.colors = readStops(accent.colors);
    const {direction} = accent;
    if (isFiniteNumber(direction) ||
        (typeof direction === 'string' && direction !== '' && Number.isFinite(Number(direction)))) {
        read.direction = direction;
    }
    if (typeof accent.primaryColor === 'string' && HEX_COLOR.test(accent.primaryColor)) {
        read.primaryColor = accent.primaryColor;
    }
    if (isFields(accent.guiColors)) {
        read.guiColors = Object.fromEntries(Object.entries(namedValues(accent.guiColors, isThemeValue))
            .filter(([name]) => guiColorNames.has(name)));
    }
    if (isFields(accent.blockColors)) read.blockColors = readBlockColors(accent.blockColors);
    return read;
};
