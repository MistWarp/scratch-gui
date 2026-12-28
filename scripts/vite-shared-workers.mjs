const MODULE_WORKER = /new URL\((['"])([^'"]+\.worker\.js)\1, import\.meta\.url\), \{ ?type: (['"])module\3 ?\}/;

const shareWorkerCode = () => ({
    name: 'mistwarp-shared-workers',
    apply: 'build',
    enforce: 'pre',
    transform: {
        filter: {id: /-worker-spawn\.js$/},
        async handler (code, importer) {
            const match = code.match(MODULE_WORKER);
            if (!match) this.error(`No module worker found in ${importer}`);
            const [text, , source] = match;
            const {id} = await this.resolve(source, importer);
            const name = source.split('/').pop()
                .replace(/\.js$/, '');
            const reference = this.emitFile({type: 'chunk', id, name});
            return code.replace(text, `import.meta.ROLLUP_FILE_URL_${reference}, {type: 'module'}`);
        }
    }
});

export {shareWorkerCode};
