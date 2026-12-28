import {encodeARGB, encodeBlock} from '../../src/packager/packager/icns';

const unpack = data => {
    const values = [];
    for (let position = 4; position < data.length;) {
        const length = data[position] + 1;
        values.push(...data.subarray(position + 1, position + 1 + length));
        position += 1 + length;
    }
    return values;
};

test('the smallest icon stores alpha, red, green and blue one after another', () => {
    const pixels = Uint8ClampedArray.from({length: 16 * 16 * 4}, (_, index) => (index * 7) % 256);
    const data = encodeARGB(pixels);
    expect(String.fromCharCode(...data.subarray(0, 4))).toBe('ARGB');
    const channel = offset => Array.from({length: 256}, (_, index) => pixels[(index * 4) + offset]);
    expect(unpack(data)).toEqual([3, 0, 1, 2].flatMap(channel));
});

test('a block starts with its type and its whole length', () => {
    const block = encodeBlock('icns', [Uint8Array.of(1, 2), Uint8Array.of(3)]);
    expect([...block]).toEqual([105, 99, 110, 115, 0, 0, 0, 11, 1, 2, 3]);
});
