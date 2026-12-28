/* eslint-disable import/no-commonjs */

const fontData = {};

const keepFonts = sources => {
    for (const fontName of Object.keys(sources)) {
        fontData[fontName] =
            `@font-face{font-family:"${fontName}";src:url("data:font/woff2;base64,${sources[fontName]}");}`;
    }
};

const addFontsToDocument = () => {
    if (document.getElementById('scratch-font-styles')) {
        return;
    }
    const documentStyleTag = document.createElement('style');
    documentStyleTag.id = 'scratch-font-styles';
    documentStyleTag.textContent = Object.values(fontData).join('');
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

module.exports = {addFontsToDocument, fontData, keepFonts, waitForFontsToLoad};
