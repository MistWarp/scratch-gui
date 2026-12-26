import prefetchOnIntent from '../../src/community/route-prefetch.js';

const hover = selector => document.querySelector(selector)
    .dispatchEvent(new MouseEvent('pointerover', {bubbles: true}));

describe('prefetchOnIntent', () => {
    beforeEach(() => {
        document.body.innerHTML = '<a id="game" href="/project/1"><span id="inner">Game</span></a>' +
            '<a id="same" href="/project/2">Two</a>' +
            '<a id="away" href="https://editor.example/project/1">Editor</a>';
    });

    const setup = options => {
        const route = {preload: jest.fn()};
        const stop = prefetchOnIntent([[/^\/project\/[^/]+$/, route]], {
            origin: 'http://localhost', ...options
        });
        return {route, stop};
    };

    test('loads a linked route once when someone points at it', () => {
        const {route, stop} = setup();
        hover('#away');
        expect(route.preload).not.toHaveBeenCalled();
        hover('#inner');
        hover('#same');
        expect(route.preload).toHaveBeenCalledTimes(1);
        stop();
    });

    test('does nothing when the browser asks to save data', () => {
        const {route, stop} = setup({connection: {saveData: true}});
        hover('#game');
        expect(route.preload).not.toHaveBeenCalled();
        stop();
    });
});
