import {DOMPurify, sanitizeSvg} from '@turbowarp/scratch-svg-renderer';

const OUTSIDE = 'https://example.com/picture.png';
const EMBEDDED = 'data:image/png;base64,iVBORw0KGgo=';
const svg = content => '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
    `width="9" height="9">${content}</svg>`;

describe('costumes opened in the paint editor', () => {
    test.each([
        ['xlink:href', `<image xlink:href="${OUTSIDE}" width="9" height="9"/>`],
        ['href', `<image href="${OUTSIDE}" width="9" height="9"/>`],
        ['a prefixed tag', `<svg:image xlink:href="${OUTSIDE}" width="9" height="9"/>`],
        ['another prefix', `<image xmlns:other="http://www.w3.org/1999/xlink" other:href="${OUTSIDE}"/>`],
        ['an address without a protocol', '<image xlink:href="//example.com/picture.png"/>'],
        ['an address with spaces', `<image xlink:href="  ${OUTSIDE}"/>`],
        ['an encoded address', '<image xlink:href="&#104;ttps://example.com/picture.png"/>']
    ])('lose a picture linked through %s', (name, content) => {
        const result = sanitizeSvg.sanitizeSvgText(svg(`${content}<rect width="4" height="4"/>`));
        expect(result).not.toContain('example.com');
        expect(result).toContain('<rect');
    });

    test('get an empty picture in place of a linked one, so everything waiting for it to load goes on', () => {
        const result = sanitizeSvg.sanitizeSvgText(svg(`<image xlink:href="${OUTSIDE}" width="9" height="8"></image>`));
        expect(result).toMatch(/<image xlink:href="data:image\/gif;base64,[\w+/=]+" width="9" height="8">/);
    });

    test('lose a linked picture hidden in an attribute by browsers that leave its brackets unescaped', () => {
        const hidden = `</metadata><g><image xlink:href='${OUTSIDE}' width='9' height='9'/>`;
        const unescaped = svg(`<metadata></metadata><g id="${hidden}"></g>`);
        const sanitize = jest.spyOn(DOMPurify, 'sanitize').mockReturnValueOnce(unescaped);
        const result = sanitizeSvg.sanitizeSvgText(svg('<g></g>'));
        sanitize.mockRestore();
        expect(result).toContain('<image');
        expect(result).not.toContain('example.com');
    });

    test('keep embedded pictures, gradients and the rotation center', () => {
        const center = '<!--rotationCenter:10:12-->';
        const content = '<defs><linearGradient id="a"><stop offset="0" stop-color="red"></stop></linearGradient>' +
            '<linearGradient id="b" xlink:href="#a"></linearGradient></defs>' +
            `<image xlink:href="${EMBEDDED}" width="9" height="9"></image><path fill="url(#b)" d="M0 0L9 9"></path>`;
        const result = sanitizeSvg.sanitizeSvgText(svg(content) + center);
        expect(result).toContain(content);
        expect(result.endsWith(center)).toBe(true);
    });

    test('are saved as they were uploaded', () => {
        const bytes = new TextEncoder().encode(svg(`<image xlink:href="${OUTSIDE}"></image>`));
        sanitizeSvg.sanitizeSvgText(svg(''));
        expect(new TextDecoder().decode(sanitizeSvg.sanitizeByteStream(bytes))).toContain(OUTSIDE);
    });
});
