jest.mock('../../src/lib/tw-scratch-render-fonts/font-files.js', () => ({Pixel: 'cGl4ZWw='}));

test('a packaged project has the fonts before it draws anything', () => {
    const getFonts = require('../../src/lib/tw-scratch-render-fonts/packaged.js');
    expect(getFonts().Pixel).toBe('@font-face{font-family:"Pixel";src:url("data:font/woff2;base64,cGl4ZWw=");}');
    expect(getFonts.FONTS).toBe(getFonts());
});
