/**
 * Font management utility for applying theme fonts to the document
 */

import {loadGoogleFont} from './google-fonts';
import {isStudentSession} from '../rotur/student-flag.js';

let currentFontStyleElement = null;

const DEFAULT_FALLBACK_STACK = [
    'Helvetica Neue',
    'Helvetica',
    'Arial',
    'sans-serif'
];

const PAPER_TEXT_MEASUREMENT = ['body > span', 'body > span *'];

const setCurrentFontStyleEl = element => {
    currentFontStyleElement = element;
};

/**
 * Apply theme fonts to the document
 * @param {object} fonts - The fonts object from theme
 * @param {Array} fonts.google - Array of Google Font names
 * @param {Array} fonts.system - Array of system font names
 */
const applyThemeFonts = async fonts => {
    const existingStyleEl = document.getElementById('theme-fonts');
    if (existingStyleEl) {
        existingStyleEl.remove();
    }

    // Remove existing font styles
    if (currentFontStyleElement) {
        currentFontStyleElement.remove();
        setCurrentFontStyleEl(null);
    }

    const googleFonts = isStudentSession() ? [] : (fonts?.google || []);

    // Load Google Fonts first
    if (googleFonts.length) {
        await Promise.all(googleFonts.map(fontName => loadGoogleFont(fontName, ['400', '700'])));
    }

    // Create CSS for theme fonts
    const fontStack = [];
    
    // Add Google Fonts first (they have priority)
    if (googleFonts.length) {
        fontStack.push(...googleFonts.map(font => `"${font}"`));
    }
    
    // Add system fonts
    if (fonts?.system?.length) {
        fontStack.push(...fonts.system.map(font => `"${font}"`));
    }
    
    // Add fallback fonts
    fontStack.push(...DEFAULT_FALLBACK_STACK);
    
    const fontFamily = fontStack.join(', ');
    
    // Elements excluded from the theme font (stage contents and renderer HTML overlays keep their own fonts)
    const fontExclusions = [
        '[class^="paint-editor_text-area_"]',
        '[class*="stage_"]',
        '[class*="stage_"] *',
        '.scratch-render-overlays',
        '.scratch-render-overlays *',
        '.xterm',
        '.xterm *',
        'code', 'code *', 'pre', 'pre *', 'kbd', 'kbd *', 'samp', 'samp *',
        '.monospace', '.monospace *', '[class*="icon-font"]',
        // CodeMirror sets its own fonts for the code editor, including the
        // autocomplete tooltip. The theme font must not override them.
        '.cm-editor', '.cm-editor *', '.cm-tooltip', '.cm-tooltip *',
        ...PAPER_TEXT_MEASUREMENT
    ].map(selector => `:not(${selector})`).join('');

    // Create style element
    const newFontStyleElement = document.createElement('style');
    newFontStyleElement.id = 'theme-fonts';
    newFontStyleElement.textContent = `
        @namespace html url(http://www.w3.org/1999/xhtml);
        @namespace svg url(http://www.w3.org/2000/svg);
        html|*${fontExclusions},
        svg|text:not(.blocklyText)${fontExclusions},
        svg|tspan${fontExclusions},
        .blocklyText {
            font-family: var(--theme-font, ${fontFamily}) !important;
        }

    `;

    setCurrentFontStyleEl(newFontStyleElement);
    
    document.head.appendChild(currentFontStyleElement);
};

/**
 * Remove theme fonts from the document
 */
const removeThemeFonts = () => {
    const existingStyleEl = document.getElementById('theme-fonts');
    if (existingStyleEl) {
        existingStyleEl.remove();
    }
    if (currentFontStyleElement) {
        currentFontStyleElement.remove();
        setCurrentFontStyleEl(null);
    }
};

/**
 * Get the current font stack as a CSS font-family string
 * @param {object} fonts - The fonts object from theme
 * @returns {string} CSS font-family string
 */
const getFontFamilyString = fonts => {
    if (!fonts || (!fonts.google?.length && !fonts.system?.length)) {
        return DEFAULT_FALLBACK_STACK.join(', ');
    }

    const fontStack = [];
    
    if (fonts.google?.length && !isStudentSession()) {
        fontStack.push(...fonts.google.map(font => `"${font}"`));
    }
    
    if (fonts.system?.length) {
        fontStack.push(...fonts.system.map(font => `"${font}"`));
    }
    
    fontStack.push(...DEFAULT_FALLBACK_STACK);
    
    return fontStack.join(', ');
};

export {
    applyThemeFonts,
    removeThemeFonts,
    getFontFamilyString
};
