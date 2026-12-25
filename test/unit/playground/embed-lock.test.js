/** @jest-environment-options {"url": "https://mistwarp.org/embed"} */

const enter = path => {
    window.history.replaceState(null, '', path);
    document.body.innerHTML = '<div id="splash-need-js"><div class="splash-spinner"></div></div>';
    jest.isolateModules(() => {
        expect(() => require('../../../src/playground/embed-lock')).toThrow('kept apart from the account');
    });
    return document.getElementById('splash-need-js');
};

test('a page that holds an account stops loading and says why', () => {
    const splash = enter('/embed');
    expect(splash.querySelector('.splash-spinner')).toBeNull();
    expect(splash.textContent).toBe('This browser cannot play embedded projects.');
    expect(splash.querySelector('a')).toBeNull();
});

test.each([
    '/embed?mw=p17',
    '/embed?project_url=https%3A%2F%2Fexample.com&platform_project=p17',
    '/embed#mw-p17'
])('links to the project it could not play: %s', path => {
    const link = enter(path).querySelector('a');
    expect(link.href).toBe('https://mistwarp.org/project/p17');
    expect(link.textContent).toBe('Play on MistWarp');
});

test('a crafted project id cannot leave the project page', () => {
    const link = enter('/embed?mw=..%2F..%2F%2Fevil.example').querySelector('a');
    expect(link.href).toBe('https://mistwarp.org/project/..%2F..%2F%2Fevil.example');
});
