import {afterEach, beforeEach, describe, expect, jest, test} from '@jest/globals';
import {act} from 'preact/test-utils';

import {mountCardPreview, type CardPreview, type MountedCard} from '../../../src/modules/rotur-ui';

const profile = {
    username: 'kit',
    display_name: 'Kit',
    bio: 'hello there',
    background: 'https://cdn.test/worn.mp4',
    profile_overlay: 'https://cdn.test/worn.webp'
};

const mountCard = async (element: Element, preview: CardPreview): Promise<MountedCard> => {
    const cards: MountedCard[] = [];
    await act(() => {
        cards.push(mountCardPreview(element, preview));
    });
    const [card] = cards;
    if (!card) throw new Error('The card did not mount');
    return card;
};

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
        const card = await mountCard(element, {profile, background: 'https://cdn.test/moon.mp4'});
        expect(element.textContent).toContain('Kit');
        expect(element.textContent).toContain('hello there');
        expect(element.querySelector('video')?.getAttribute('src')).toBe('https://cdn.test/moon.mp4');
        expect(element.innerHTML).not.toContain('worn');
        expect(play).toHaveBeenCalled();
        await act(() => {
            card.update({profile, background: 'https://cdn.test/moon.mp4', paused: true});
        });
        expect(pause).toHaveBeenCalled();
        expect(element.querySelector('video')?.getAttribute('preload')).toBe('metadata');
        card.unmount();
        expect(element.childElementCount).toBe(0);
    });

    test('swaps a paused profile overlay for its still', async () => {
        const overlay = {
            profile,
            profileOverlay: 'https://cdn.test/snow.webp',
            profileOverlayStill: 'https://cdn.test/snow.png'
        };
        const card = await mountCard(element, overlay);
        const source = () => element.querySelector('[data-profile-overlay] img')?.getAttribute('src');
        expect(source()).toBe('https://cdn.test/snow.webp');
        await act(() => {
            card.update({...overlay, paused: true});
        });
        expect(source()).toBe('https://cdn.test/snow.png');
        card.unmount();
    });

    test('plays a profile overlay on request under reduced motion', async () => {
        const original = Object.getOwnPropertyDescriptor(window, 'matchMedia');
        Object.defineProperty(window, 'matchMedia', {configurable: true, value: () => ({matches: true})});
        const card = await mountCard(element, {
            profile,
            profileOverlay: 'https://cdn.test/snow.webp',
            profileOverlayStill: 'https://cdn.test/snow.png'
        });
        expect(element.querySelector('[data-profile-overlay] img')?.getAttribute('src'))
            .toBe('https://cdn.test/snow.webp');
        card.unmount();
        if (original) Object.defineProperty(window, 'matchMedia', original);
        else Reflect.deleteProperty(window, 'matchMedia');
    });
});
