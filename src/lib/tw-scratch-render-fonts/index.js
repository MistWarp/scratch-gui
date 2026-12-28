/* eslint-disable import/no-commonjs */

const {importWithRetry} = require('../lazy-with-retry.js');
const {addFontsToDocument, fontData, keepFonts, waitForFontsToLoad} = require('./font-data.js');

let isReady = false;
let canDraw = false;
let pending = null;
const listeners = [];

const readFonts = () => {
    pending = pending || importWithRetry(() => import('./font-files.js')).then(files => {
        keepFonts(files.default || files);
        isReady = true;
        addFontsToDocument();
        for (const listener of listeners.splice(0)) listener();
    })
        .catch(error => {
            pending = null;
            throw error;
        });
    return pending;
};

const loadFonts = () => readFonts().then(waitForFontsToLoad)
    .then(() => {
        canDraw = true;
    });

const getFonts = () => fontData;

// Scratch's SVG renderer expects require('scratch-render-fonts') to be callable.
module.exports = getFonts;
module.exports.fontsReady = () => isReady;
module.exports.fontsCanDraw = () => canDraw;
module.exports.loadFonts = loadFonts;
module.exports.readFonts = readFonts;
module.exports.whenReady = listener => {
    if (isReady) listener();
    else listeners.push(listener);
};
module.exports.FONTS = fontData;
