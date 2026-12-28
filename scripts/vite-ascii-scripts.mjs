const escaped = character => `\\u${character.charCodeAt(0).toString(16)
    .padStart(4, '0')}`;

export const toAscii = code => code.replace(/(\\*)([\u0080-\uffff])/g, (_, slashes, character) => (
    slashes.slice(slashes.length % 2) + escaped(character)
));

export const asciiScripts = () => ({
    name: 'mw-ascii-scripts',
    apply: 'build',
    augmentChunkHash: () => 'ascii-1',
    generateBundle: {
        order: 'post',
        handler (options, bundle) {
            if (options.sourcemap) return;
            for (const item of Object.values(bundle)) {
                if (item.type === 'chunk') item.code = toAscii(item.code);
            }
        }
    }
});
