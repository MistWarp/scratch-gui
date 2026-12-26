import {describe, expect, test} from '@jest/globals';
import {itemPicture} from '../../../src/modules/game-items';

const EMBEDDED = 'data:image/png;base64,iVBORw0KGgo=';
const STORED = 'https://api.mistwarp.org/blobs/assets/0123456789abcdef0123456789abcdef.png';

describe('the picture of a portable item', () => {
    test('is shown when it is embedded in the item', () => {
        expect(itemPicture({type: 'image', url: EMBEDDED})).toBe(EMBEDDED);
    });

    test('is shown when it is a costume from our storage', () => {
        expect(itemPicture({type: 'costume', assetId: '0123456789abcdef', url: STORED})).toBe(STORED);
    });

    test.each([
        [{type: 'image', url: 'https://example.com/picture.png'}],
        [{type: 'image', url: '//example.com/picture.png'}],
        [{url: 'https://example.com/picture.png'}],
        [{type: 'costume'}],
        [{}],
        [null],
        [undefined]
    ])('is left out for %p', visual => {
        expect(itemPicture(visual)).toBe('');
    });
});
