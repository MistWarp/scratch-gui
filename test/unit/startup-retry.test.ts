import {afterEach, beforeEach, expect, jest, test} from '@jest/globals';
import {watchStartup} from '../../src/playground/startup-retry';

const fail = (type = 'module') => {
    const script = document.createElement('script');
    script.type = type;
    document.head.append(script);
    script.dispatchEvent(new Event('error'));
    script.remove();
};

const notice = () => document.getElementById('startup-retry');

beforeEach(() => {
    jest.useFakeTimers();
    window.history.replaceState({key: 'route'}, '');
});

afterEach(() => {
    window.StartupReady?.();
    notice()?.remove();
    jest.useRealTimers();
});

test('a missing startup file reloads the page once, however many files are missing', () => {
    const reload = jest.fn();
    watchStartup(reload);
    fail();
    fail();
    jest.advanceTimersByTime(60000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(window.history.state).toEqual({key: 'route', mwStartupRetries: 1});
});

test('a page that has started never reloads and forgets earlier tries', () => {
    const reload = jest.fn();
    window.history.replaceState({key: 'route', mwStartupRetries: 3}, '');
    watchStartup(reload);
    window.StartupReady?.();
    fail();
    jest.advanceTimersByTime(60000);
    expect(reload).not.toHaveBeenCalled();
    expect(window.history.state).toEqual({key: 'route'});
});

test('starting after all cancels a reload that was about to happen', () => {
    const reload = jest.fn();
    watchStartup(reload);
    fail();
    window.StartupReady?.();
    jest.advanceTimersByTime(60000);
    expect(reload).not.toHaveBeenCalled();
    expect(notice()).toBeNull();
});

test('other scripts and errors in code do not reload the page', () => {
    const reload = jest.fn();
    watchStartup(reload);
    fail('text/javascript');
    window.dispatchEvent(new ErrorEvent('error', {message: 'A bug'}));
    jest.advanceTimersByTime(60000);
    expect(reload).not.toHaveBeenCalled();
});

test('files that stay missing end in a message with a button that starts over', () => {
    const reload = jest.fn();
    let tries = 0;
    for (; tries < 20; tries++) {
        reload.mockClear();
        watchStartup(reload);
        fail();
        jest.advanceTimersByTime(30000);
        if (!reload.mock.calls.length) break;
    }
    expect(tries).toBe(7);
    const button = notice()?.querySelector('button');
    expect(notice()?.textContent).toContain('could not finish loading');
    button?.click();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(window.history.state).toEqual({key: 'route'});
});

test('a page that can not remember its tries asks instead of reloading forever', () => {
    const reload = jest.fn();
    const replaceState = jest.spyOn(window.history, 'replaceState').mockImplementation(() => {
        throw new Error('blocked');
    });
    watchStartup(reload);
    fail();
    jest.advanceTimersByTime(60000);
    replaceState.mockRestore();
    expect(reload).not.toHaveBeenCalled();
    expect(notice()?.querySelector('button')).not.toBeNull();
});
