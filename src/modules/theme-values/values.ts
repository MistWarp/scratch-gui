const MAX_VALUE_LENGTH = 4000;
const MAX_FONT_LENGTH = 100;

const NUMBER = '[+-]?(?:\\d{1,20}(?:\\.\\d{0,20})?|\\.\\d{1,20})(?:e[+-]?\\d{1,3})?';
const HEX = '#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![0-9a-z])';
const CHANNEL = `(?:none|${NUMBER}(?:%|deg|rad|grad|turn)?)`;
const SEPARATOR = '(?: *[,/] *| +)';
const COLOR_FUNCTION = `(?:rgba?|hsla?|hwb|oklab|oklch|lab|lch)\\( *${CHANNEL}(?:${SEPARATOR}${CHANNEL}){2,3} *\\)`;
const WORD = '[a-z]{1,30}(?![a-z0-9(\\\\-])';
const COLOR = `(?:${HEX}|${COLOR_FUNCTION}|${WORD})`;
const FILTER = '(?:brightness|contrast|grayscale|hue-rotate|invert|opacity|saturate|sepia)' +
    `\\( *${NUMBER}(?:%|deg)? *\\)`;
const DIRECTION = `(?:${NUMBER}(?:deg|rad|grad|turn)|to (?:left|right|top|bottom)(?: (?:left|right|top|bottom))?)`;
const STOP = `${COLOR}(?: +${NUMBER}%?){0,2}`;
const GRADIENT = `linear-gradient\\( *(?:${DIRECTION} *, *)?${STOP}(?: *, *${STOP}){1,60} *\\)`;

const THEME_VALUE = new RegExp(`^(?:${COLOR}|${FILTER}(?: +${FILTER}){0,5}|${GRADIENT})$`, 'i');
const COLOR_VALUE = new RegExp(`^${COLOR}$`, 'i');
const NAME = /^[a-z][a-z0-9_-]{0,60}$/i;
const FONT_NAME = /^[\p{L}\p{M}\p{N} _.,'&+()-]+$/u;
const IMAGE_ADDRESS = /^(?:https?:\/\/|data:image\/)/i;
const EMBEDDED_IMAGE = /^data:image\//i;

const isShortText = (value: unknown): value is string => typeof value === 'string' && value.length <= MAX_VALUE_LENGTH;

export const isThemeColor = (value: unknown): value is string => isShortText(value) && COLOR_VALUE.test(value);

export const isThemeValue = (value: unknown): value is string => isShortText(value) && THEME_VALUE.test(value);

export const isThemeName = (name: string): boolean => NAME.test(name) && !(name in Object.prototype);

export const fontNames = (names: unknown): string[] => (Array.isArray(names) ? names : [])
    .filter((name): name is string => typeof name === 'string')
    .map(name => name.trim())
    .filter(name => name.length <= MAX_FONT_LENGTH && FONT_NAME.test(name));

export const fontFamilyList = (names: unknown): string[] => fontNames(names).map(name => `"${name}"`);

export const imageAddress = (address: unknown): string => {
    const trimmed = typeof address === 'string' ? address.trim() : '';
    return IMAGE_ADDRESS.test(trimmed) ? trimmed.replace(/["\\\p{Cc}]/gu, encodeURIComponent) : '';
};

export const embeddedImage = (address: unknown): string => {
    const image = imageAddress(address);
    return EMBEDDED_IMAGE.test(image) ? image : '';
};
