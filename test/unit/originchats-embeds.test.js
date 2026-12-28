import {acceptsScriptDrop, readScriptDrop, receiveScript, readScriptSvg} from '../../src/lib/originchats/script-image.js';

describe('script images', () => {
    const svg = blocks => `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><metadata id="mistwarp-script">${
        JSON.stringify({format: 'mistwarp-script', version: 1, blocks}).replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
    }</metadata><g /></svg>`;

    test('scripts round trip through the svg metadata', () => {
        const blocks = [{id: 'a', opcode: 'event_whenflagclicked', topLevel: true, next: null}];
        expect(readScriptSvg(svg(blocks))).toEqual(blocks);
        const framed = {blocks, frames: [{title: 'x'}]};
        expect(readScriptSvg(svg(framed))).toEqual(framed);
    });

    test('ordinary or malformed svgs are not scripts', () => {
        expect(readScriptSvg('<svg xmlns="http://www.w3.org/2000/svg"><g /></svg>')).toBe(null);
        expect(readScriptSvg(svg([{opcode: 'no_id'}]))).toBe(null);
        expect(readScriptSvg(svg([]))).toBe(null);
        expect(readScriptSvg('<svg><metadata id="mistwarp-script">{not json</metadata></svg>')).toBe(null);
    });

    test.each([true, false])('chat exports can arrive before the drop or after it (%s)', async early => {
        const token = early ? '11111111-1111-1111-1111-111111111111' : '22222222-2222-2222-2222-222222222222';
        const type = 'application/x-originchats-file';
        const transfer = {types: [type], getData: name => (name === type ? token : '')};
        const blocks = [{id: 'x', opcode: 'event_whenflagclicked'}];
        const send = () => receiveScript(token, {
            name: 'script.svg', size: 200, text: () => Promise.resolve(svg(blocks))
        });
        if (early) send();
        expect(acceptsScriptDrop(transfer)).toBe(true);
        const result = readScriptDrop(transfer);
        if (!early) send();
        expect(await result).toEqual(blocks);
    });
});
