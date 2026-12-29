import type {TextRange} from './text-range';
import {codeLines, skipIgnored} from './text-scan';
import {valueNear} from './value-at';

type BlockShape = 'hat' | 'reporter' | 'statement';

const INDENT = '  ';

interface InsertionRequest {
    at: number;
    code: string;
    shape: BlockShape;
    text: string;
}

interface Insertion {
    cursor: number;
    from: number;
    inline: boolean;
    insert: string;
    to: number;
}

const scanBodies = (text: string) => {
    const bodies: TextRange[] = [];
    const open: {from: number; region: boolean}[] = [];
    let grouping = 0;
    let statement = 0;
    let at = 0;
    while (at < text.length) {
        const next = skipIgnored(text, at);
        if (next !== at) {
            at = next;
            continue;
        }
        const char = text.charAt(at);
        if (char === '(' || char === '[') {
            grouping++;
        } else if (char === ')' || char === ']') {
            grouping = Math.max(0, grouping - 1);
        } else if (char === '{') {
            open.push({from: at + 1, region: /(^|\s)region\s/.test(text.slice(statement, at))});
            statement = at + 1;
        } else if (char === '}') {
            const body = open.pop();
            if (body && !body.region && open.every(item => item.region)) bodies.push({from: body.from, to: at});
            statement = at + 1;
        } else if (char === ';' || char === '\n') {
            statement = at + 1;
        }
        at++;
    }
    return {bodies, open, statement, grouping};
};

const scriptPrefix = (before: string): 'when' | '' | null => {
    const {open, statement, grouping} = scanBodies(before);
    if (grouping || open.some(body => !body.region)) return null;
    const prefix = before.slice(statement).trim();
    return prefix === '' || prefix === 'when' ? prefix : null;
};

const lineAt = (text: string, at: number) => {
    const from = text.lastIndexOf('\n', at - 1) + 1;
    const end = text.indexOf('\n', at);
    const to = end === -1 ? text.length : end;
    const line = text.slice(from, to);
    return {from, to, line, indent: (/^[ \t]*/.exec(line) ?? [''])[0]};
};

const scriptAt = (text: string, at: number): TextRange | null => {
    for (const body of scanBodies(text).bodies) {
        const {from} = lineAt(text, body.from);
        const {to} = lineAt(text, body.to);
        if (at >= from && at <= to) return {from, to};
    }
    return null;
};

const indented = (code: string, indent: string) => codeLines(code)
    .map(({inText, line}) => (line && !inText ? indent + line : line))
    .join('\n');

interface Snippet {
    body: string;
    cursor: number;
}

const openBody = (code: string): Snippet => {
    const lines = codeLines(code);
    const empty = Array.from(code.matchAll(/\{\n(?: *\n)?( *)\}/g))
        .find(({index}) => !lines[code.slice(0, index).split('\n').length]?.inText);
    if (!empty) return {body: code, cursor: code.length};
    const [found, indent = ''] = empty;
    const head = `${code.slice(0, empty.index)}{\n${indent}${INDENT}`;
    return {body: `${head}\n${indent}}${code.slice(empty.index + found.length)}`, cursor: head.length};
};

const indentSnippet = ({body, cursor}: Snippet, indent: string): Snippet => ({
    body: indented(body, indent),
    cursor: indented(`${body.slice(0, cursor)}|`, indent).length - 1
});

const greenFlagScript = (snippet: Snippet): Snippet => {
    const head = 'when flag {\n';
    const {body, cursor} = indentSnippet(snippet, INDENT);
    return {body: `${head}${body}\n}`, cursor: head.length + cursor};
};

const withFreeName = (text: string, code: string) => {
    const name = /^def @(\w+)/.exec(code)?.[1];
    if (!name) return code;
    let free = name;
    for (let count = 2; new RegExp(`\\bdef\\s+@${free}\\b`).test(text); count++) free = `${name}${String(count)}`;
    return code.replace(`@${name}`, `@${free}`);
};

const isSingleValue = (code: string): boolean => {
    let depth = 0;
    let at = 0;
    while (at < code.length) {
        const next = skipIgnored(code, at);
        if (next !== at) {
            at = next;
            continue;
        }
        const char = code.charAt(at);
        if (char === '(' || char === '[') depth++;
        else if (char === ')' || char === ']') depth--;
        else if (char === ' ' && !depth) return false;
        at++;
    }
    return true;
};

const placeValue = (text: string, at: number, code: string): Insertion => {
    const line = lineAt(text, at);
    const value = valueNear(line.line, at - line.from);
    const from = value ? line.from + value.from : at;
    const insert = isSingleValue(code) ? code : `(${code})`;
    return {from, to: value ? line.from + value.to : at, inline: true, insert, cursor: from + insert.length};
};

const placeScript = (text: string, at: number, {body: script, cursor}: Snippet): Insertion => {
    const line = lineAt(text, scriptAt(text, at)?.to ?? at);
    const from = line.line.trim() ? line.to : line.from;
    const before = text.slice(0, from).trimEnd();
    const after = text.slice(from).trimStart();
    const lead = before ? '\n\n' : '';
    return {
        from: before.length,
        to: text.length - after.length,
        inline: false,
        insert: `${lead}${script}${after ? '\n\n' : '\n'}`,
        cursor: before.length + lead.length + cursor
    };
};

const placeStatement = (text: string, at: number, code: string): Insertion => {
    const current = lineAt(text, at);
    const script = scriptAt(text, at);
    if (!script || (script.from === current.from && script.to === current.to)) {
        return placeScript(text, at, greenFlagScript(openBody(code)));
    }
    const empty = !current.line.trim();
    const opensAfter = /\{\s*$/.test(current.line);
    const closes = /^\s*\}/.test(current.line);
    const indent = opensAfter || (closes && !empty) ? `${current.indent}${INDENT}` : current.indent;
    const {body, cursor} = indentSnippet(openBody(code), indent);
    const next = lineAt(text, Math.min(current.to + 1, text.length));
    const filled = empty ? current : next;
    if (empty || (opensAfter && next.from > current.to && !next.line.trim())) {
        return {from: filled.from, to: filled.to, inline: false, insert: body, cursor: filled.from + cursor};
    }
    if (closes) {
        return {
            from: current.from,
            to: current.from,
            inline: false,
            insert: `${body}\n`,
            cursor: current.from + cursor
        };
    }
    return {
        from: current.to,
        to: current.to,
        inline: false,
        insert: `\n${body}`,
        cursor: current.to + 1 + cursor
    };
};

const insertionFor = ({at, code, shape, text}: InsertionRequest): Insertion => {
    if (shape === 'hat') return placeScript(text, at, openBody(withFreeName(text, code)));
    if (shape === 'statement') return placeStatement(text, at, code);
    return placeValue(text, at, code);
};

export {insertionFor, scriptPrefix, type BlockShape, type Insertion, type InsertionRequest};
