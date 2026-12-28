// Lowercase and drop accents so "theme", "Thème" and "THEME" all match each other.
const normalizeSearchText = text => String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase();

const getSearchTerms = query => normalizeSearchText(query)
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

const continuousText = [
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,
    /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u
];

/**
 * Find the settings pages that match a search query.
 * Every word of the query must appear in the page's label, keywords or setting text.
 * Pages whose label matches come first, otherwise the sidebar order is kept.
 * @param {Array<{id: string, label: string, keywords: (string|undefined)}>} pages Pages in sidebar order.
 * @param {string} query What the user typed.
 * @param {object} [pageText] Extra searchable text for each page id, such as setting labels.
 * @returns {Array<object>} The matching pages.
 */
const searchSettingsPages = (pages, query, pageText = {}) => {
    const terms = getSearchTerms(query);
    if (terms.length === 0) return [];
    const labelMatches = [];
    const keywordMatches = [];
    const otherMatches = [];
    const addonMatches = [];
    for (const page of pages) {
        const label = normalizeSearchText(page.label);
        const haystack = normalizeSearchText([
            page.label,
            page.keywords,
            ...(pageText[page.id] || [])
        ].join(' '));
        const words = getSearchTerms(haystack);
        if (!terms.every(term => (continuousText.some(script => script.test(term)) ?
            haystack.includes(term) : words.some(word => word.startsWith(term))))) continue;
        if (page.id?.startsWith('addon:')) {
            addonMatches.push(page);
            continue;
        }
        if (terms.every(term => label.includes(term))) {
            labelMatches.push(page);
        } else if (terms.every(term => getSearchTerms(page.keywords).some(word => word.startsWith(term)))) {
            keywordMatches.push(page);
        } else {
            otherMatches.push(page);
        }
    }
    return labelMatches.concat(keywordMatches, otherMatches, addonMatches);
};

export {
    normalizeSearchText,
    searchSettingsPages
};
