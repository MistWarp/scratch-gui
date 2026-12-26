export interface TextRange {
    readonly start: number;
    readonly end: number;
}

export interface MatchOptions {
    readonly caseSensitive?: boolean;
    readonly regex?: boolean;
    readonly fuzzy?: boolean;
}

export interface SearchableText {
    readonly text: string;
    readonly folded: string;
}

export interface TextMatcher {
    readonly isEmpty: boolean;
    readonly isInvalid: boolean;
    score: (target: SearchableText, isExact?: boolean) => number;
    ranges: (text: string) => TextRange[];
}

const EXACT = 4000;
const PREFIX = 3200;
const WORD_START = 2600;
const INSIDE = 2000;
const ALL_TERMS = 1400;
const FUZZY = 600;
const INITIALS = 500;
const LONGEST_PENALTY = 90;

const ASCII_ONLY = /^[\u0020-\u007e]*$/;
const COMBINING_MARKS = /\p{M}+/gu;
const WORD_CHARACTER = /[\p{L}\p{N}]/u;
const WORD_BREAK = /[^\p{L}\p{N}]+/u;

export const foldText = (text: string): string => (
    (ASCII_ONLY.test(text) ? text : text.normalize('NFKD').replace(COMBINING_MARKS, '')).toLowerCase()
);

export const searchable = (text: string): SearchableText => ({text, folded: foldText(text)});

const lengthPenalty = (text: string): number => Math.min(text.length, LONGEST_PENALTY);

const startsWord = (text: string, index: number): boolean => (
    index === 0 || !WORD_CHARACTER.test(text.charAt(index - 1))
);

const hasWordStart = (text: string, needle: string, first: number): boolean => {
    for (let index = first; index !== -1; index = text.indexOf(needle, index + 1)) {
        if (startsWord(text, index)) return true;
    }
    return false;
};

const isSubsequence = (needle: string, word: string): boolean => {
    let matched = 0;
    for (const character of word) {
        if (character === needle.charAt(matched)) matched++;
        if (matched === needle.length) return true;
    }
    return false;
};

const hasCharactersInOrder = (needle: string, text: string): boolean => {
    let from = 0;
    for (let index = 0; index < needle.length; index++) {
        from = text.indexOf(needle.charAt(index), from) + 1;
        if (from === 0) return false;
    }
    return true;
};

const scoreFuzzy = (text: string, needle: string, terms: readonly string[]): number => {
    if (!hasCharactersInOrder(terms[0] ?? needle, text)) return 0;
    const words = text.split(WORD_BREAK).filter(Boolean);
    const closeWord = (term: string): boolean => (
        term.length > 2 && words.some(word => word.startsWith(term.charAt(0)) && isSubsequence(term, word))
    );
    if (terms.every(closeWord)) return FUZZY - lengthPenalty(text);
    const initials = words.map(word => word.charAt(0)).join('');
    if (needle.length > 1 && initials.startsWith(needle)) return INITIALS - lengthPenalty(text);
    return 0;
};

const scoreLiteral = (text: string, needle: string, terms: readonly string[], fuzzy: boolean): number => {
    const first = text.indexOf(needle);
    if (first !== -1) {
        if (text.length === needle.length) return EXACT;
        if (first === 0) return PREFIX - lengthPenalty(text);
        return (hasWordStart(text, needle, first) ? WORD_START : INSIDE) - lengthPenalty(text);
    }
    if (terms.length > 1 && terms.every(term => text.includes(term))) return ALL_TERMS - lengthPenalty(text);
    return fuzzy ? scoreFuzzy(text, needle, terms) : 0;
};

const mergeRanges = (ranges: TextRange[]): TextRange[] => {
    const merged: TextRange[] = [];
    for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
        const last = merged[merged.length - 1];
        if (last && range.start <= last.end) {
            merged[merged.length - 1] = {start: last.start, end: Math.max(last.end, range.end)};
        } else {
            merged.push(range);
        }
    }
    return merged;
};

const foldWithPositions = (text: string): {folded: string; positions: number[]} => {
    let folded = '';
    const positions: number[] = [];
    let index = 0;
    for (const character of text) {
        const part = foldText(character);
        folded += part;
        positions.push(...new Array<number>(part.length).fill(index));
        index += character.length;
    }
    positions.push(text.length);
    return {folded, positions};
};

const occurrences = (text: string, needle: string): TextRange[] => {
    const found: TextRange[] = [];
    for (let index = text.indexOf(needle); index !== -1; index = text.indexOf(needle, index + needle.length)) {
        found.push({start: index, end: index + needle.length});
    }
    return found;
};

const literalRanges = (text: string, needle: string, terms: readonly string[]): TextRange[] => {
    const whole = occurrences(text, needle);
    return whole.length ? whole : mergeRanges(terms.flatMap(term => occurrences(text, term)));
};

const EMPTY_MATCHER: TextMatcher = {isEmpty: true, isInvalid: false, score: () => 0, ranges: () => []};
const INVALID_MATCHER: TextMatcher = {isEmpty: false, isInvalid: true, score: () => 0, ranges: () => []};

const createRegexMatcher = (pattern: string, caseSensitive: boolean): TextMatcher => {
    let expression: RegExp;
    try {
        expression = new RegExp(pattern, caseSensitive ? 'gu' : 'giu');
    } catch {
        try {
            expression = new RegExp(pattern, caseSensitive ? 'g' : 'gi');
        } catch {
            return INVALID_MATCHER;
        }
    }
    const ranges = (text: string): TextRange[] => (
        [...text.matchAll(expression)]
            .filter(match => match[0].length > 0)
            .map(match => ({start: match.index, end: match.index + match[0].length}))
    );
    return {
        isEmpty: false,
        isInvalid: false,
        score: ({text}) => (text.search(expression) === -1 ? 0 : INSIDE - lengthPenalty(text)),
        ranges
    };
};

export const createMatcher = (query: string, options: MatchOptions = {}): TextMatcher => {
    const {caseSensitive = false, regex = false, fuzzy = false} = options;
    const trimmed = query.trim();
    if (!trimmed) return EMPTY_MATCHER;
    if (regex) return createRegexMatcher(trimmed, caseSensitive);
    const needle = caseSensitive ? trimmed : foldText(trimmed);
    if (!needle) return EMPTY_MATCHER;
    const terms = needle.split(/\s+/);
    return {
        isEmpty: false,
        isInvalid: false,
        score: (target, isExact = false) => (
            scoreLiteral(caseSensitive ? target.text : target.folded, needle, terms, fuzzy && !isExact)
        ),
        ranges: text => {
            if (caseSensitive) return literalRanges(text, needle, terms);
            const {folded, positions} = foldWithPositions(text);
            return mergeRanges(literalRanges(folded, needle, terms).map(({start, end}) => ({
                start: positions[start] ?? 0,
                end: positions[end] ?? text.length
            })));
        }
    };
};

export const scoreText = (text: string, query: string): number => (
    createMatcher(query, {fuzzy: true}).score(searchable(text))
);
