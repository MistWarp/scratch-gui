import {toAscii} from '../../scripts/vite-ascii-scripts.mjs';

const read = code => new Function(`return ${code}`)();
const isPlain = code => [...code].every(character => character.codePointAt(0) < 128);

test.each([
    '"plain"', '"caf\u00e9 \u2028"', '`\u{1f600}`', '"\\\u00e9"', '"\\\\\u00e9"', '({\u00e9: 1}).\u00e9'
])('%s keeps its value with only plain characters', code => {
    const written = toAscii(code);
    expect(isPlain(written)).toBe(true);
    expect(read(written)).toEqual(read(code));
});

test('a pattern still matches the same characters', () => {
    const written = toAscii('/^[\u0400-\u04ff]+$/');
    expect(isPlain(written)).toBe(true);
    expect(read(written).test('\u0416')).toBe(true);
    expect(read(written).test('Z')).toBe(false);
});
