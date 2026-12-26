import {describe, expect, test} from '@jest/globals';
import {rewriteStyleUrls} from '../../../src/modules/player-relay/styles';

const mark = (text: string): string => rewriteStyleUrls(text, url => `<${url}>`);

describe('links in styles', () => {
    test.each([
        ['a{b:url(c.png)}', 'a{b:url(<c.png>)}'],
        ['a{b:URL( "c d.png" )}', 'a{b:URL( "<c d.png>" )}'],
        ["a{b:url('c.png'),url(d.png)}", "a{b:url('<c.png>'),url(<d.png>)}"],
        ['a{b:url(c\\).png)}', 'a{b:url(<c\\).png>)}'],
        ['a{b:url("c\\"\\64 .png")}', 'a{b:url("<c\\"d.png>")}'],
        ['@import "a.css" screen;', '@import "<a.css>" screen;'],
        ['@import/**/\'a.css\';', '@import/**/\'<a.css>\';'],
        ['@IMPORT url(a.css) layer(b);', '@IMPORT url(<a.css>) layer(b);'],
        ['a{b:image-set("c.png" type("image/png") 1x, url(d.png) 2x)}',
            'a{b:image-set("<c.png>" type("image/png") 1x, url(<d.png>) 2x)}'],
        ['a{b:-webkit-image-set("c.png" 1x)}', 'a{b:-webkit-image-set("<c.png>" 1x)}'],
        ['a{b:url(c.png', 'a{b:url(<c.png>']
    ])('are found in %s', (text, expected) => {
        expect(mark(text)).toBe(expected);
    });

    test.each([
        '/* url(a.png) @import "b.css"; */',
        'a{content:"url(b.png)"}',
        'a{content:"\\"url(b.png)"}',
        '@namespace svg url(http://www.w3.org/2000/svg);',
        '@imported "a.css";',
        'a{b:my-url(c.png)}',
        'a{b:url()}',
        'a{b:url("")}',
        'a{b:url(c d.png)}',
        'a{b:url("c.png\n)}',
        '/* unfinished url(a.png)',
        ''
    ])('are left alone in %j', text => {
        expect(mark(text)).toBe(text);
    });

    test('are left alone when they are too long to be requested', () => {
        const quotes = `a{b:url("${'\''.repeat(2000000)}");c:url(${'d'.repeat(8193)});e:url(f)}`;
        expect(mark(quotes) === quotes.replace('url(f)', 'url(<f>)')).toBe(true);
    });

    test('are found after text that is not valid', () => {
        expect(mark('a{b:url(c"d);e:url(f)}')).toBe('a{b:url(c"d);e:url(<f>)}');
        expect(mark('a{b:"c\n;d:url(e)}')).toBe('a{b:"c\n;d:url(<e>)}');
    });

    test.each(['url(', 'url( ', '@import ', '@import/**/', '(', '"', '\\', '/*', 'url("', '@namespace ', 'url(a '])(
        'do not take long to look for in many %j', part => {
            const text = part.repeat(200000);
            const start = performance.now();
            rewriteStyleUrls(text, () => null);
            rewriteStyleUrls(`url(${text}`, () => null);
            rewriteStyleUrls(`url(${' '.repeat(500000)}x`, () => null);
            expect(performance.now() - start).toBeLessThan(3000);
        }
    );
});
