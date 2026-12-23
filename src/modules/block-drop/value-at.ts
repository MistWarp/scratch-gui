import type {TextRange} from './text-range';

const VALUES = /"""|"(?:[^"\\]|\\.)*"|\/\/|\b(?:null|true|false)\b|(?<![\w.@])-?\d+(?:\.\d+)?(?![\w.])/g;
const DECLARATION = /^\s*(?:cloud|def|region|var)\b/;
const POSITION = / at -?\d+,-?\d+ \{\s*$/;

const valueNear = (line: string, column: number): TextRange | null => {
    if (DECLARATION.test(line)) return null;
    let best: TextRange | null = null;
    let nearest = Infinity;
    for (const match of line.replace(POSITION, '').matchAll(VALUES)) {
        if (match[0] === '"""' || match[0] === '//') break;
        const from = match.index;
        const to = from + match[0].length;
        const distance = Math.max(from - column, column - to, 0);
        if (distance < nearest) {
            nearest = distance;
            best = {from, to};
        }
    }
    return best;
};

export {valueNear};
