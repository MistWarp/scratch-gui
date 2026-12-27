const TITLE = 'Unpackage a project - MistWarp';
const DESCRIPTION = 'Get the project file back out of a packaged Scratch, TurboWarp or MistWarp web page or zip.';

export const canUnpackage = page => /<title>[^<]*unpackage/i.test(page);

export const unpackagePage = page => {
    const parts = [
        [/<head>/, '<head><base href="/package/">'],
        [/<title>[^<]*<\/title>/, `<title>${TITLE}</title>`],
        [/<meta name="description" content="[^"]*">/, `<meta name="description" content="${DESCRIPTION}">`]
    ];
    return parts.reduce((html, [pattern, replacement]) => {
        if (!pattern.test(html)) throw new Error(`The packager page has no ${pattern}`);
        return html.replace(pattern, replacement);
    }, page);
};
