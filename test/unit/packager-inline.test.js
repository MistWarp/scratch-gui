import {toInlineImage, toInlineJSON} from '../../src/packager/common/inline';

test('text in a script cannot close it', () => {
    const text = '</script><script>alert(1)</script><!--';
    const json = toInlineJSON({title: text});
    expect(json).not.toContain('<');
    expect(JSON.parse(json)).toEqual({title: text});
});

test('ordinary pictures are left alone', () => {
    for (const type of ['image/png', 'image/svg+xml', 'image/vnd.microsoft.icon', 'application/octet-stream']) {
        expect(toInlineImage(`data:${type};base64,QUJD`)).toBe(`data:${type};base64,QUJD`);
    }
});

test('the type of a picture cannot add code', () => {
    for (const type of ['image/png"><script>1</script>', 'image/png,"><script>1</script>', 'x)}</style>']) {
        expect(toInlineImage(`data:${type};base64,QUJD`)).toBe('data:;base64,QUJD');
    }
});
