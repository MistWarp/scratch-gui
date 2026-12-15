import JSZip from '@turbowarp/jszip';

import {validBranchName} from './branch';

interface WorktreeDelta {
    projectId: string;
    branch: string;
    remoteHead: string;
    remixParent?: string;
    baseCommit?: string;
    files: ReadonlyMap<string, Uint8Array | string>;
    assetRefs?: ReadonlyMap<string, string>;
}

export const buildWorktreeDelta = async ({
    projectId, branch, remoteHead, remixParent, baseCommit, files, assetRefs
}: WorktreeDelta): Promise<{blob: Blob; manifest: Record<string, unknown>}> => {
    if (!validBranchName(branch) || !/^[0-9a-f]{40}$/.test(remoteHead)) {
        throw Object.assign(new Error('The saved branch is unavailable.'), {code: 'history_unavailable'});
    }
    const zip = new JSZip();
    const refs = new Map<string, string>();
    for (const [path, data] of files) {
        if (path === 'mwp.json' || path.includes('\\') || path.split('/').some(part =>
            !part || part.startsWith('.') || Array.from(part).some(character =>
                character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127))) {
            throw new Error('Invalid path in the project files.');
        }
        const asset = assetRefs?.get(path);
        if (asset) refs.set(path, asset);
        else zip.file(path, data, {compression: /\.(?:json|svg|fractch|js|txt|md)$/i.test(path) ? 'DEFLATE' : 'STORE'});
    }
    zip.file('.git/HEAD', `ref: refs/heads/${branch}\n`);
    zip.file(`.git/refs/heads/${branch}`, `${remoteHead}\n`);
    const manifest = {
        format: 'mistwarp-project',
        version: 1,
        createdWith: 'MistWarp',
        projectId,
        branch,
        head: remoteHead,
        baseHead: remoteHead,
        worktree: true,
        delta: true,
        remixParent: remixParent ?? null,
        baseCommit: baseCommit ?? null
    };
    const archived = refs.size ? {...manifest, worktreeAssets: Object.fromEntries(refs)} : manifest;
    zip.file('mwp.json', JSON.stringify(archived));
    const blob = await zip.generateAsync({type: 'blob', mimeType: 'application/x-mistwarp-project'});
    return {blob, manifest};
};
