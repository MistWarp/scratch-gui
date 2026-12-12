import React, {useRef} from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import useFullscreenBridge from '../../src/community/pages/project/use-fullscreen-bridge.js';
import {
    parentFullscreenAvailable,
    requestParentFullscreen,
    subscribeToParentFullscreen
} from '../../src/lib/community/parent-fullscreen.js';

jest.mock('../../src/lib/community/embed-bridge.js', () => ({
    hasBridge: () => true
}));

const Bridge = ({frame}) => {
    const ref = useRef(frame);
    useFullscreenBridge(ref);
    return null;
};

const setDocumentFullscreen = ({enabled, element}) => {
    Object.defineProperty(document, 'fullscreenEnabled', {configurable: true, get: () => enabled});
    Object.defineProperty(document, 'fullscreenElement', {configurable: true, get: () => element});
};

const fromPlayer = (frame, data) => act(async () => {
    window.dispatchEvent(new MessageEvent('message', {source: frame.contentWindow, data}));
    await Promise.resolve();
});

const playerFrame = () => ({
    contentWindow: {postMessage: jest.fn()},
    requestFullscreen: jest.fn(() => Promise.resolve())
});

describe('project page side', () => {
    afterEach(() => {
        delete document.fullscreenEnabled;
        delete document.fullscreenElement;
        delete document.exitFullscreen;
    });

    test('tells the player whether the page can go full screen', async () => {
        setDocumentFullscreen({enabled: true, element: null});
        const frame = playerFrame();
        const wrapper = mount(<Bridge frame={frame} />);
        await fromPlayer(frame, {type: 'mw:fullscreen', kind: 'hello'});
        expect(frame.contentWindow.postMessage).toHaveBeenCalledWith(
            {type: 'mw:fullscreen-state', available: true, fullscreen: false}, '*'
        );
        wrapper.unmount();
    });

    test('puts the player frame in full screen when the player asks', async () => {
        setDocumentFullscreen({enabled: true, element: null});
        const frame = playerFrame();
        const wrapper = mount(<Bridge frame={frame} />);
        await fromPlayer(frame, {type: 'mw:fullscreen', kind: 'enter'});
        expect(frame.requestFullscreen).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test('leaves full screen when the player asks', async () => {
        const frame = playerFrame();
        setDocumentFullscreen({enabled: true, element: frame});
        document.exitFullscreen = jest.fn(() => Promise.resolve());
        const wrapper = mount(<Bridge frame={frame} />);
        await fromPlayer(frame, {type: 'mw:fullscreen', kind: 'exit'});
        expect(document.exitFullscreen).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test('reports leaving full screen with Escape back to the player', async () => {
        setDocumentFullscreen({enabled: true, element: null});
        const frame = playerFrame();
        const wrapper = mount(<Bridge frame={frame} />);
        await act(async () => {
            document.dispatchEvent(new Event('fullscreenchange'));
        });
        expect(frame.contentWindow.postMessage).toHaveBeenCalledWith(
            {type: 'mw:fullscreen-state', available: true, fullscreen: false}, '*'
        );
        wrapper.unmount();
    });

    test('corrects the player when an older Safari refuses full screen without saying so', async () => {
        jest.useFakeTimers();
        setDocumentFullscreen({enabled: true, element: null});
        const frame = {
            contentWindow: {postMessage: jest.fn()},
            webkitRequestFullscreen: jest.fn(() => undefined)
        };
        const wrapper = mount(<Bridge frame={frame} />);
        await fromPlayer(frame, {type: 'mw:fullscreen', kind: 'enter'});
        expect(frame.webkitRequestFullscreen).toHaveBeenCalledTimes(1);
        expect(frame.contentWindow.postMessage).not.toHaveBeenCalled();
        act(() => {
            jest.advanceTimersByTime(1000);
        });
        expect(frame.contentWindow.postMessage).toHaveBeenCalledWith(
            {type: 'mw:fullscreen-state', available: true, fullscreen: false}, '*'
        );
        wrapper.unmount();
        jest.useRealTimers();
    });

    test('resends the state when the page comes back from the back-forward cache', async () => {
        setDocumentFullscreen({enabled: true, element: null});
        const frame = playerFrame();
        const wrapper = mount(<Bridge frame={frame} />);
        await act(async () => {
            window.dispatchEvent(new Event('pageshow'));
        });
        expect(frame.contentWindow.postMessage).toHaveBeenCalledWith(
            {type: 'mw:fullscreen-state', available: true, fullscreen: false}, '*'
        );
        wrapper.unmount();
    });

    test('ignores requests from other frames', async () => {
        setDocumentFullscreen({enabled: true, element: null});
        const frame = playerFrame();
        const other = playerFrame();
        const wrapper = mount(<Bridge frame={frame} />);
        await fromPlayer(other, {type: 'mw:fullscreen', kind: 'enter'});
        expect(frame.requestFullscreen).not.toHaveBeenCalled();
        expect(other.requestFullscreen).not.toHaveBeenCalled();
        wrapper.unmount();
    });
});

describe('player side', () => {
    test('offers full screen only once the page says it can, and asks the page for it', () => {
        const postMessage = jest.spyOn(window, 'postMessage').mockImplementation(() => {});
        const states = [];
        const unsubscribe = subscribeToParentFullscreen(state => states.push(state));
        expect(postMessage).toHaveBeenCalledWith({type: 'mw:fullscreen', kind: 'hello'}, '*');
        expect(parentFullscreenAvailable()).toBe(false);

        requestParentFullscreen(true);
        expect(postMessage).toHaveBeenCalledTimes(1);

        window.dispatchEvent(new MessageEvent('message', {
            source: window,
            data: {type: 'mw:fullscreen-state', available: true, fullscreen: false}
        }));
        expect(parentFullscreenAvailable()).toBe(true);
        expect(states).toEqual([{available: true, fullscreen: false}]);

        requestParentFullscreen(true);
        expect(postMessage).toHaveBeenLastCalledWith({type: 'mw:fullscreen', kind: 'enter'}, '*');
        requestParentFullscreen(false);
        expect(postMessage).toHaveBeenLastCalledWith({type: 'mw:fullscreen', kind: 'exit'}, '*');
        expect(postMessage).toHaveBeenCalledTimes(3);

        unsubscribe();
        postMessage.mockRestore();
    });
});
