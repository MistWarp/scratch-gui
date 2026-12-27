import fs from 'fs';
import path from 'path';

const page = fs.readFileSync(path.resolve(__dirname, '../../src/playground/embed.ejs'), 'utf8');
const [, script] = page.match(/<script>([\s\S]*?)<\/script>/);

const open = address => {
    document.body.innerHTML = '<div id="app"></div>';
    window.history.replaceState({}, '', address);
    window.stop = jest.fn();
    new Function(script)();
    return {
        stopped: window.stop.mock.calls.length === 1,
        link: document.querySelector('a')?.href
    };
};

describe('embedding a Scratch project', () => {
    test.each(['/123/embed', '/123/embed.html', '/embed#123', '/embed.html?autoplay#123'])(
        'links to Scratch instead of loading the player for %s', address => {
            expect(open(address)).toEqual({stopped: true, link: 'https://scratch.mit.edu/projects/123/'});
            expect(document.body.textContent).toContain('no longer plays Scratch projects');
        }
    );

    test.each([
        '/embed', '/embed#0', '/embed#mw-123', '/embed?platform_project=123', '/embed?platform_project=abc#123',
        '/embed?mw=123', '/123/embed?project_url=https://example.com/a.sb3', '/embed?clone=https://example.com/a.git'
    ])('leaves %s to the player', address => {
        expect(open(address)).toEqual({stopped: false});
        expect(document.querySelector('#app')).not.toBeNull();
    });
});
