import {cardThumbnail, smallThumbnail, thumbnailSources} from '../../src/community/sized-thumbnail.js';

const THUMBNAIL = 'https://mwapi.mistium.com/thumbnails/p1.png?v=5&k=secret';

describe('sized thumbnails', () => {
    test('asks MistWarp for a small copy and keeps the version and key', () => {
        expect(smallThumbnail(THUMBNAIL)).toBe('https://mwapi.mistium.com/thumbnails/p1.png?v=5&k=secret&w=240');
        expect(cardThumbnail(THUMBNAIL)).toBe('https://mwapi.mistium.com/thumbnails/p1.png?v=5&k=secret&w=480');
    });

    test('offers both sizes to the browser', () => {
        expect(thumbnailSources(THUMBNAIL)).toBe(
            `${smallThumbnail(THUMBNAIL)} 240w, ${cardThumbnail(THUMBNAIL)} 480w`
        );
    });

    test.each([
        'https://example.com/cover.png',
        'https://mwapi.mistium.com/blobs/a.png',
        '/local.png',
        'data:image/png;base64,AAAA'
    ])('leaves %s alone', source => {
        expect(smallThumbnail(source)).toBe(source);
        expect(thumbnailSources(source)).toBeNull();
    });

    test('has nothing to load without a thumbnail', () => {
        expect(cardThumbnail('')).toBe('');
        expect(cardThumbnail(null)).toBe('');
    });
});
