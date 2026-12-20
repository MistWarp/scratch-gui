import {expect, test} from '@jest/globals';
import {avatarUrl, bannerUrl, overlayUrl, scopedMedia, ROTUR_APP_ID} from '../../../src/modules/rotur-profile';

test('all profile pictures use the MistWarp app even when signed out', () => {
    expect(avatarUrl('S Ky', 64, 8)).toBe(`https://avatars.rotur.dev/s%20ky?app=${ROTUR_APP_ID}&s=64&radius=8`);
    expect(bannerUrl('Sky')).toBe(`https://avatars.rotur.dev/.banners/sky?app=${ROTUR_APP_ID}`);
    expect(overlayUrl('Sky')).toBe(`https://avatars.rotur.dev/.overlay/sky?app=${ROTUR_APP_ID}`);
});

test('supplied avatar URLs preserve image versions and leave other hosts and student pictures alone', () => {
    const url = 'https://avatars.rotur.dev/sky?v=abcd&app=other';
    expect(scopedMedia(url)).toBe(`https://avatars.rotur.dev/sky?v=abcd&app=${ROTUR_APP_ID}`);
    expect(scopedMedia(avatarUrl('Sky'))).toBe(avatarUrl('Sky'));
    for (const src of ['https://images.example.com/me', 'data:image/png;base64,abc', '/assets/student.svg']) {
        expect(scopedMedia(src)).toBe(src);
    }
});
