import {canUnpackage, unpackagePage} from '../../scripts/unpackage-page.mjs';

const PACKAGER = '<html><head><meta charset="utf-8"><title>MistWarp Packager</title>' +
    '<meta name="description" content="Package projects."></head><body><script src="js/p4.js"></script></body></html>';

test('the unpackage page loads its files from the packager', () => {
    const page = unpackagePage(PACKAGER);
    expect(page).toContain('<head><base href="/package/">');
    expect(page).toContain('<title>Unpackage a project - MistWarp</title>');
    expect(page).toContain('<script src="js/p4.js"></script>');
    expect(page).not.toContain('Package projects.');
});

test('a packager page without the expected parts stops the build', () => {
    expect(() => unpackagePage('<html><body></body></html>')).toThrow('The packager page has no');
});

test('a packager that cannot unpackage yet gets no page', () => {
    expect(canUnpackage(PACKAGER)).toBe(false);
    expect(canUnpackage('<title>MistWarp Packager - Package or unpackage a Scratch project</title>')).toBe(true);
});
