const MARK = /\/\*|["'()@;\\]/g;
const SPACE = /\s*/y;
const FUNCTION_NAME = /(?:^|[^\w\\\u0080-\uffff-])((?:-webkit-)?image-set|url|src)$/i;
const IMPORT = /@import(?![\w\\\u0080-\uffff-])/iy;
const NAMESPACE = /@namespace(?![\w\\\u0080-\uffff-])/iy;
const STRING_PART = /[^"'\\\n\r\f]*/y;
const BARE_PART = /[^"'()\\\s]*/y;
const ESCAPE = /\\(?:([0-9a-f]{1,6})(?:\r\n|\s)?|(\r\n|[\n\r\f])|([^]))/iy;
const LONGEST_NAME = 20;
const LONGEST_URL = 8192;
const LAST_CODE_POINT = 0x10ffff;
const REPLACEMENT = '\ufffd';

interface Token {
    value: string;
    end: number;
}

type RewriteUrl = (url: string) => string | null;

const readAt = (pattern: RegExp, text: string, start: number): RegExpExecArray | null => {
    pattern.lastIndex = start;
    return pattern.exec(text);
};

const readEscape = (text: string, start: number): Token | null => {
    const match = readAt(ESCAPE, text, start);
    if (!match) return null;
    const [whole, code, newline, plain] = match;
    const end = start + whole.length;
    if (code === undefined) return {value: newline === undefined ? plain ?? '' : '', end};
    const point = parseInt(code, 16);
    const isValid = point > 0 && point <= LAST_CODE_POINT && (point < 0xd800 || point > 0xdfff);
    return {value: isValid ? String.fromCodePoint(point) : REPLACEMENT, end};
};

const readText = (text: string, start: number, part: RegExp, isEnd: (char: string) => boolean): Token => {
    let value = '';
    let end = start;
    const keep = (more: string) => {
        if (value.length <= LONGEST_URL) value += more;
    };
    while (end < text.length) {
        const plain = readAt(part, text, end)?.[0] ?? '';
        keep(plain);
        end += plain.length;
        const char = text.charAt(end);
        if (char === '\\') {
            const escape = readEscape(text, end);
            if (!escape) return {value, end: text.length};
            keep(escape.value);
            end = escape.end;
        } else if (isEnd(char)) {
            break;
        } else {
            keep(char);
            end++;
        }
    }
    return {value, end};
};

const readString = (text: string, start: number): Token & {closed: boolean} => {
    const quote = text.charAt(start);
    const {value, end} = readText(text, start + 1, STRING_PART, char => char === quote || /[\n\r\f]/.test(char));
    const closed = text.charAt(end) === quote;
    return {value, end: closed ? end + 1 : end, closed};
};

const skipSpace = (text: string, start: number): number => start + (readAt(SPACE, text, start)?.[0].length ?? 0);

const skipComment = (text: string, start: number): number => {
    const end = text.indexOf('*/', start + 2);
    return end < 0 ? text.length : end + 2;
};

const skipSpaceAndComments = (text: string, start: number): number => {
    let end = skipSpace(text, start);
    while (text.startsWith('/*', end)) end = skipSpace(text, skipComment(text, end));
    return end;
};

const isQuote = (char: string): boolean => char === '"' || char === '\'';

const rewriteStyleUrls = (text: string, rewrite: RewriteUrl): string => {
    let output = '';
    let copied = 0;
    const functions: boolean[] = [];

    const replace = (start: number, end: number, url: string, escaped: RegExp) => {
        const next = url.length <= LONGEST_URL && url.trim() ? rewrite(url) : null;
        if (next === null || next === url) return;
        output += text.slice(copied, start) + next.replace(escaped, '\\$&');
        copied = end;
    };

    const passString = (start: number, holdsUrl: boolean): number => {
        const {value, end, closed} = readString(text, start);
        if (holdsUrl && closed) replace(start + 1, end - 1, value, /["'\\]/g);
        return end;
    };

    const passBareUrl = (start: number): number => {
        const {value, end} = readText(text, start, BARE_PART, char => /["'()\s]/.test(char));
        const close = skipSpace(text, end);
        if (close < text.length && text.charAt(close) !== ')') {
            const next = text.indexOf(')', close);
            return next < 0 ? text.length : next + 1;
        }
        replace(start, end, value, /["'()\\]/g);
        return close + 1;
    };

    const passOpening = (start: number): number => {
        const name = FUNCTION_NAME.exec(text.slice(Math.max(0, start - LONGEST_NAME), start))?.[1]?.toLowerCase();
        const inside = skipSpace(text, start + 1);
        if (name === 'url' && !isQuote(text.charAt(inside))) return passBareUrl(inside);
        functions.push(name !== undefined);
        return start + 1;
    };

    const passAtRule = (start: number): number => {
        if (readAt(NAMESPACE, text, start)) {
            const end = text.indexOf(';', start);
            return end < 0 ? text.length : end + 1;
        }
        const rule = readAt(IMPORT, text, start);
        if (!rule) return start + 1;
        const end = skipSpaceAndComments(text, start + rule[0].length);
        return isQuote(text.charAt(end)) ? passString(end, true) : end;
    };

    let position = 0;
    while (position < text.length) {
        const mark = readAt(MARK, text, position);
        if (!mark) break;
        const {index} = mark;
        const [found] = mark;
        if (found === '/*') position = skipComment(text, index);
        else if (isQuote(found)) position = passString(index, functions[functions.length - 1] ?? false);
        else if (found === '(') position = passOpening(index);
        else if (found === '@') position = passAtRule(index);
        else if (found === '\\') position = index + 2;
        else {
            if (found === ')') functions.pop();
            else functions.length = 0;
            position = index + 1;
        }
    }
    return output + text.slice(copied);
};

export {rewriteStyleUrls};
