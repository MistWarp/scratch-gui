/* eslint-disable import/no-commonjs */

const {addFontsToDocument, fontData, keepFonts, waitForFontsToLoad} = require('./font-data.js');

keepFonts(require('./font-files.js'));

const getFonts = () => fontData;

module.exports = getFonts;
module.exports.loadFonts = () => {
    addFontsToDocument();
    return waitForFontsToLoad();
};
module.exports.FONTS = fontData;
