import {createFramePrompts} from '../../../src/lib/account/frame-prompts.js';

jest.mock('../../../src/components/account-frame/visibility.js', () => ({supportsVisibilityCheck: () => true}));

const flush = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('account permission popups', () => {
    let sent;
    let view;
    let views;
    let prompts;

    beforeEach(() => {
        jest.useFakeTimers();
        sent = [];
        view = {applyTheme: jest.fn(), clearPrompt: jest.fn(), showPrompt: jest.fn()};
        views = [];
        prompts = createFramePrompts({
            root: document.createElement('div'),
            broadcast: message => sent.push(message.kind),
            loadView: () => new Promise((resolve, reject) => views.push({resolve: () => resolve(view), reject}))
        });
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    test('nothing covers the editor until the popup is ready', async () => {
        const answer = prompts.prompt('signout', {username: 'qa'});
        await flush();
        expect(sent).toEqual([]);
        expect(prompts.isOpen()).toBe(false);

        views[0].resolve();
        await flush();
        expect(sent).toEqual(['show']);
        expect(prompts.isOpen()).toBe(true);
        expect(view.showPrompt.mock.calls[0][1]).toMatchObject({type: 'signout', data: {username: 'qa'}});

        view.showPrompt.mock.calls[0][1].onAnswer(true);
        expect(await answer).toBe(true);
        expect(sent).toEqual(['show', 'hide']);
        expect(prompts.isOpen()).toBe(false);
    });

    test('a popup that cannot load counts as no, and the next one still opens', async () => {
        const first = prompts.prompt('consent', {name: 'Game'});
        const second = prompts.prompt('confirm', {name: 'Game'});
        await flush();
        views[0].reject(new Error('Failed to fetch dynamically imported module'));
        expect(await first).toBe(false);
        expect(sent).toEqual([]);

        await flush();
        views[1].resolve();
        await flush();
        view.showPrompt.mock.calls[0][1].onAnswer(true);
        expect(await second).toBe(true);
    });

    test('the time limit includes loading, and a late popup stays closed', async () => {
        const answer = prompts.prompt('consent', {name: 'Game'}, 5000);
        await flush();
        jest.advanceTimersByTime(5000);
        expect(await answer).toBe(false);
        views[0].resolve();
        await flush();
        expect(view.showPrompt).not.toHaveBeenCalled();
        expect(sent).toEqual([]);
    });

    test('a request cancelled while its popup loads never opens', async () => {
        const controller = new AbortController();
        const answer = prompts.prompt('share', {name: 'Game'}, 5000, controller.signal);
        await flush();
        controller.abort();
        expect(await answer).toBe(false);
        views[0].resolve();
        await flush();
        expect(view.showPrompt).not.toHaveBeenCalled();
    });

    test('a popup that fails while drawing counts as no and uncovers the editor', async () => {
        view.showPrompt.mockImplementation(() => {
            throw new Error('broken');
        });
        const answer = prompts.prompt('consent', {name: 'Game'});
        await flush();
        views[0].resolve();
        expect(await answer).toBe(false);
        expect(sent).toEqual(['show', 'hide']);
        expect(prompts.isOpen()).toBe(false);
    });
});
