import diff3 from 'diff3';
import git, {type FsClient, type TreeEntry} from 'isomorphic-git';
import {validBranchName} from './branch';

export interface Preview {
    oursOid: string;
    theirsOid: string;
    baseOid: string;
    deletedBy: Record<string, 'ours' | 'theirs'>;
    alreadyMerged: boolean;
    fastForward: boolean;
    conflicts: string[];
}

export interface MergeRequest {
    fs: FsClient;
    dir: string;
    ours: string;
    theirs: string;
    apply?: {
        preview: Preview;
        author: {name: string; email: string};
        resolutions: Record<string, 'ours' | 'theirs'>;
    };
}

const sameEntry = (left?: TreeEntry, right?: TreeEntry): boolean =>
    left?.oid === right?.oid && left?.mode === right?.mode;

const lines = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

const mergeText = (base: Uint8Array, ours: Uint8Array, theirs: Uint8Array): Uint8Array | null => {
    if (Math.max(base.length, ours.length, theirs.length) > 2 * 1024 * 1024) return null;
    const decoder = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});
    try {
        const chunks = diff3(lines(decoder.decode(ours)), lines(decoder.decode(base)), lines(decoder.decode(theirs)));
        const merged: string[] = [];
        for (const chunk of chunks) {
            if (!('ok' in chunk)) return null;
            merged.push(chunk.ok.join(''));
        }
        return new TextEncoder().encode(merged.join(''));
    } catch {
        return null;
    }
};

export const mergeProjectBranches = async ({fs, dir, ours, theirs, apply}: MergeRequest): Promise<Preview> => {
    if (!validBranchName(ours) || !validBranchName(theirs) || ours === theirs) {
        throw new Error('Select two different branches.');
    }
    const tip = (branch: string) => git.resolveRef({fs, dir, ref: `refs/heads/${branch}`});
    const [oursOid, theirsOid] = await Promise.all([tip(ours), tip(theirs)]);
    if (apply && (apply.preview.oursOid !== oursOid || apply.preview.theirsOid !== theirsOid ||
        await git.currentBranch({fs, dir}) !== ours)) {
        throw new Error('The branches changed. Preview the merge again.');
    }
    const bases: unknown[] = await git.findMergeBase({fs, dir, oids: [oursOid, theirsOid]});
    const [baseOid, secondBase] = bases;
    if (typeof baseOid !== 'string' || secondBase) {
        throw new Error('These branches need a single common starting commit.');
    }
    const conflicts: string[] = [];
    const deletedBy: Preview['deletedBy'] = {};
    const preview = {
        oursOid,
        theirsOid,
        baseOid,
        conflicts,
        deletedBy,
        alreadyMerged: baseOid === theirsOid,
        fastForward: baseOid === oursOid
    };
    if (preview.alreadyMerged || preview.fastForward) {
        if (apply && !preview.alreadyMerged) {
            await git.writeRef({fs, dir, ref: `refs/heads/${ours}`, value: theirsOid, force: true});
        }
        return preview;
    }

    const readTree = async (oid?: string) => {
        const entries = oid ? (await git.readTree({fs, dir, oid})).tree : [];
        return new Map(entries.map(entry => [entry.path, entry]));
    };
    const readBlob = async (oid: string) => (await git.readBlob({fs, dir, oid})).blob;
    const mergeTree = async (prefix: string, oursTree: string, theirsTree: string, baseTree?: string):
        Promise<string> => {
        const [base, left, right] = await Promise.all([readTree(baseTree), readTree(oursTree), readTree(theirsTree)]);
        const tree: TreeEntry[] = [];
        for (const name of new Set([...left.keys(), ...right.keys()])) {
            const before = base.get(name);
            const a = left.get(name);
            const b = right.get(name);
            const path = prefix + name;
            if (sameEntry(a, b) || sameEntry(before, b)) {
                if (a) tree.push(a);
            } else if (sameEntry(before, a)) {
                if (b) tree.push(b);
            } else if (a?.type === 'tree' && b?.type === 'tree' && (!before || before.type === 'tree')) {
                const oid = await mergeTree(`${path}/`, a.oid, b.oid, before?.oid);
                tree.push({...a, oid});
            } else {
                if (a?.type === 'blob' && b?.type === 'blob' && before?.type === 'blob' &&
                    a.mode === b.mode && /\.(?:fractch|json|svg|txt|md)$/i.test(path)) {
                    const blob = mergeText(await readBlob(before.oid), await readBlob(a.oid), await readBlob(b.oid));
                    if (blob) {
                        if (apply) tree.push({...a, oid: await git.writeBlob({fs, dir, blob})});
                        continue;
                    }
                }
                conflicts.push(path);
                if (!a) deletedBy[path] = 'ours';
                else if (!b) deletedBy[path] = 'theirs';
                if (!apply) continue;
                const choice = apply.resolutions[path];
                if (choice !== 'ours' && choice !== 'theirs') {
                    throw new Error(`Choose which version of ${path} to keep.`);
                }
                const selected = choice === 'ours' ? a : b;
                if (selected) tree.push(selected);
            }
        }
        return apply ? git.writeTree({fs, dir, tree}) : '';
    };
    const root = async (oid: string) => (await git.readCommit({fs, dir, oid})).commit.tree;
    const tree = await mergeTree('', await root(oursOid), await root(theirsOid), await root(baseOid));
    if (apply) {
        await git.commit({
            fs,
            dir,
            tree,
            ref: `refs/heads/${ours}`,
            parent: [oursOid, theirsOid],
            message: `Merge branch '${theirs}' into ${ours}`,
            author: apply.author
        });
    }
    return preview;
};
