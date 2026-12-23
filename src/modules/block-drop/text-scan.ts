const skipQuoted = (text: string, from: number): number => {
    const triple = text.startsWith('"""', from);
    const quote = triple ? '"""' : text.charAt(from);
    let at = from + quote.length;
    while (at < text.length) {
        if (!triple && text.charAt(at) === '\\') at += 2;
        else if (text.startsWith(quote, at)) return at + quote.length;
        else at++;
    }
    return text.length;
};

const skipIgnored = (text: string, at: number): number => {
    if (text.charAt(at) === '"') return skipQuoted(text, at);
    if (text.startsWith('//', at)) {
        const end = text.indexOf('\n', at);
        return end === -1 ? text.length : end;
    }
    if (text.startsWith('/*', at)) {
        const end = text.indexOf('*/', at + 2);
        return end === -1 ? text.length : end + 2;
    }
    return at;
};

interface CodeLine {
    inText: boolean;
    line: string;
}

const codeLines = (code: string): CodeLine[] => {
    const inside = new Set<number>();
    let at = 0;
    while (at < code.length) {
        const next = skipIgnored(code, at);
        if (code.charAt(at) === '"') {
            for (let index = at; index < next; index++) if (code.charAt(index) === '\n') inside.add(index + 1);
        }
        at = Math.max(next, at + 1);
    }
    let start = 0;
    return code.split('\n').map(line => {
        const inText = inside.has(start);
        start += line.length + 1;
        return {inText, line};
    });
};

export {codeLines, skipIgnored};
