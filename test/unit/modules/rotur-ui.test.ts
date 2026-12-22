import {afterEach, beforeEach, describe, expect, jest, test} from '@jest/globals';

import {mountCardPreview} from '../../../src/modules/rotur-ui';

const profile = {
    username: 'kit',
    display_name: 'Kit',
    bio: 'hello there',
    background: 'https://cdn.test/worn.mp4',
    profile_overlay: 'https://cdn.test/worn.webp'
};

const settle = () => new Promise(resolve => {
    setTimeout(resolve, 20);
});

describe('rotur-ui card preview', () => {
    let element: HTMLElement;
    const play = jest.fn(() => Promise.resolve());
    const pause = jest.fn();

    beforeEach(() => {
        element = document.createElement('div');
        document.body.appendChild(element);
        jest.clearAllMocks();
        Object.assign(HTMLMediaElement.prototype, {pause, play});
    });

    afterEach(() => {
        element.remove();
    });

    test('draws the previewed background instead of what the account wears', async () => {
        const card = mountCardPreview(element, {profile, background: 'https://cdn.test/moon.mp4'});
        await settle();
        expect(element.textContent).toContain('Kit');
        expect(element.textContent).toContain('hello there');
        expect(element.querySelector('video')?.getAttribute('src')).toBe('https://cdn.test/moon.mp4');
        expect(element.innerHTML).not.toContain('worn');
        expect(play).toHaveBeenCalled();
        card.update({profile, background: 'https://cdn.test/moon.mp4', paused: true});
        await settle();
        expect(pause).toHaveBeenCalled();
        card.unmount();
        expect(element.childElementCount).toBe(0);
    });

    test('swaps a paused profile overlay for its still', async () => {
        const overlay = {
            profile,
            profileOverlay: 'https://cdn.test/snow.webp',
            profileOverlayStill: 'https://cdn.test/snow.png'
        };
        const card = mountCardPreview(element, overlay);
        await settle();
        const source = () => element.querySelector('[data-profile-overlay] img')?.getAttribute('src');
        expect(source()).toBe('https://cdn.test/snow.webp');
        card.update({...overlay, paused: true});
        await settle();
        expect(source()).toBe('https://cdn.test/snow.png');
        card.unmount();
    });
});
