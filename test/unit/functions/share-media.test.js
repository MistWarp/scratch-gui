/** @jest-environment node */
import {content} from '../../../functions/_share/content.js';
import {postImage} from '../../../functions/_share/media.js';

test('selects an image for posts with mixed attachments', () => {
    const image = 'https://cdn.example/shot.png';
    expect(postImage({attachments: ['https://cdn.example/video.mp4', image]})).toBe(image);
    expect(postImage({attachments: [], attachment: image})).toBe(image);
    expect(postImage({attachment: 'javascript:alert(1)'})).toBeNull();
});

test('only fetch public, visible thumbnails at the MistWarp origin', async () => {
    const original = global.fetch;
    global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
    try {
        const project = {shared: true, visibility: 'public', thumbUrl: 'https://api.mistwarp.org/thumbnails/p1.png'};
        const result = await content('/users/Ada', {projects: [
            {...project, shared: false},
            {...project, visibility: 'private'},
            {...project, moderationHidden: true},
            {...project, thumbUrl: 'https://example.org/thumbnails/p1.png'},
            project
        ]});
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch).toHaveBeenCalledWith(project.thumbUrl, expect.objectContaining({redirect: 'manual'}));
        expect(result.covers).toEqual([]);
    } finally {
        global.fetch = original;
    }
});
