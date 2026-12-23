import type {BlockShape} from './insertion';
import {codeLines} from './text-scan';

const POSITION = / at -?\d+,-?\d+(?= \{$)/;

const LOOSE_NAME = /^data\.(?:variable\(VARIABLE: var|listcontents\(LIST: list)\(("(?:[^"\\]|\\.)*")\)\)$/;
const RESERVED = /^(?:true|false|null|if|else|for|in|until|forever|repeat|when|def|var|let|const|return)$/;

const shortName = (code: string): string => {
    const quoted = LOOSE_NAME.exec(code)?.[1];
    if (!quoted) return code;
    if (code.startsWith('data.listcontents')) return `lists[${quoted}]`;
    const name = quoted.slice(1, -1);
    return /^[A-Za-z_]\w*$/.test(name) && !RESERVED.test(name) ? name : `vars[${quoted}]`;
};

const dedent = (code: string): string => {
    const lines = codeLines(code);
    const filled = lines.filter(({inText, line}) => !inText && line.trim());
    const indent = Math.min(...filled.map(({line}) => (/^ */.exec(line) ?? [''])[0].length));
    return lines.map(({inText, line}) => (inText ? line : line.slice(indent))).join('\n');
};

const droppedCode = (script: string, shape: BlockShape): string => {
    const [head = '', ...rest] = script.split('\n');
    if (shape === 'hat') return [head.replace(POSITION, ''), ...rest].join('\n');
    const body = dedent(rest.slice(0, -1).join('\n'));
    return shape === 'reporter' ? shortName(body.replace(/;$/, '')) : body;
};

export {droppedCode};
