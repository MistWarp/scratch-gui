/* eslint-disable import/no-commonjs */

const SansSerif = require('./NotoSans-Medium.woff2?base64');
const Serif = require('./SourceSerifPro-Regular.woff2?base64');
const Handwriting = require('./handlee-regular.woff2?base64');
const Marker = require('./Knewave.woff2?base64');
const Curly = require('./Griffy-Regular.woff2?base64');
const Pixel = require('./Grand9K-Pixel.woff2?base64');
const Scratch = require('./ScratchSavers_b2.woff2?base64');
const Playful = require('./BadComic-Regular.woff2?base64');
const Bubbly = require('./QTKooper.woff2?base64');
const BitsAndBytes = require('./freecam-v2.woff2?base64');
const Technological = require('./MonospaceBold.woff2?base64');
const Arcade = require('./PressStart2P.woff2?base64');
const Archivo = require('./Archivo-Regular.woff2?base64');
const ArchivoBlack = require('./Archivo-Black.woff2?base64');

const fontSource = {
    'Sans Serif': SansSerif,
    'Serif': Serif,
    'Handwriting': Handwriting,
    'Marker': Marker,
    'Curly': Curly,
    'Pixel': Pixel,
    'Scratch': Scratch,
    'Playful': Playful,
    'Bubbly': Bubbly,
    'Bits and Bytes': BitsAndBytes,
    'Technological': Technological,
    'Arcade': Arcade,
    'Archivo': Archivo,
    'Archivo Black': ArchivoBlack
};

const fontData = {};
for (const fontName of Object.keys(fontSource)) {
    fontData[fontName] =
        `@font-face{font-family:"${fontName}";src:url("data:font/woff2;base64,${fontSource[fontName]}");}`;
}

const addFontsToDocument = () => {
    if (document.getElementById('scratch-font-styles')) {
        return;
    }
    let css = '';
    for (const fontName of Object.keys(fontSource)) {
        const fontCSS = fontData[fontName];
        if (fontCSS) {
            css += fontCSS;
        }
    }
    const documentStyleTag = document.createElement('style');
    documentStyleTag.id = 'scratch-font-styles';
    documentStyleTag.textContent = css;
    document.body.insertBefore(documentStyleTag, document.body.firstChild);
};

const waitForFontsToLoad = () => {
    const promises = [];
    if (document.fonts && document.fonts.load) {
        for (const fontName in fontData) {
            promises.push(document.fonts.load(`12px ${fontName}`));
        }
    }
    return Promise.all(promises);
};

const loadFonts = () => {
    addFontsToDocument();
    return waitForFontsToLoad();
};

const getFonts = () => fontData;

// Scratch's SVG renderer expects require('scratch-render-fonts') to be callable.
module.exports = getFonts;
module.exports.loadFonts = loadFonts;
module.exports.FONTS = fontData;
