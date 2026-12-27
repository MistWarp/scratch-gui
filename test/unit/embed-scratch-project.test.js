/** @jest-environment node */

import fs from 'fs';
import path from 'path';
import {JSDOM} from 'jsdom';

const page = fs.readFileSync(path.resolve(__dirname, '../../src/playground/embed.ejs'), 'utf8')
    .replace('</head>', '<script>player</script></head>');
const [script, code] = page.match(/<script>([\s\S]*?)<\/script>/);

const open = address => {
    const {window} = new JSDOM('', {runScripts: 'outside-only', url: `https://mistwarp.org${address}`});
    let written = '';
    window.document.write = html => {
        written += html;
    };
    window.eval(code);
    const {document} = new JSDOM(page.replace(script, () => written)).window;
    return {
        playerStarted: Boolean(document.querySelector('script, #app')),
        link: document.querySelector('a')?.href
    };
};

describe('embedding a Scratch project', () => {
    test.each(['/123/embed', '/123/embed.html', '/embed#123', '/embed.html?autoplay#123'])(
        'links to Scratch instead of starting the player for %s', address => {
            expect(open(address)).toEqual({playerStarted: false, link: 'https://scratch.mit.edu/projects/123/'});
        }
    );

    test.each([
        '/embed', '/embed#0', '/embed#mw-123', '/embed?platform_project=123', '/embed?platform_project=abc#123',
        '/embed?mw=123', '/123/embed?project_url=https://example.com/a.sb3', '/embed?clone=https://example.com/a.git'
    ])('leaves %s to the player', address => {
        expect(open(address)).toEqual({playerStarted: true});
    });
});
