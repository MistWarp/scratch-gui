import JSZip from '@turbowarp/jszip';

export const KEPT_ROOT_FILES = ['.gitignore', 'README.md'];
const KEPT_ROOT_ENTRIES = new Set(['.git', ...KEPT_ROOT_FILES]);

export const isKeptRootEntry = (name: string): boolean => KEPT_ROOT_ENTRIES.has(name);

export const buildSb3FromFiles = async (
    files: Map<string, Uint8Array>, meta: Record<string, unknown> = {}
): Promise<Uint8Array> => {
    const {filesToProject} = await import('fractch');
    const {projectJson, assets} = await filesToProject(files);
    const zip = new JSZip();
    zip.file('project.json', JSON.stringify({...projectJson, meta: {...projectJson.meta, ...meta}}));
    for (const [md5ext, data] of assets) zip.file(md5ext, data);
    return zip.generateAsync({type: 'uint8array'});
};
