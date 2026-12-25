import {blockAt, procedureCodeOf, type BlockTextReader, type ProjectBlock, type ProjectBlocks} from './block-text';
import {searchable, type SearchableText, type TextMatcher} from './text-match';

export interface SearchTarget {
    readonly id: string;
    readonly name: string;
    readonly isStage: boolean;
    readonly blocks: ProjectBlocks;
    readonly variables: Readonly<Record<string, {readonly name: string; readonly type: string} | undefined>>;
}

export interface BlockPlace {
    readonly targetId: string;
    readonly blockId: string;
}

export type ProjectEntryKind = 'script' | 'procedure' | 'broadcast' | 'variable' | 'list' | 'block';

export interface ProjectEntry extends SearchableText {
    readonly key: string;
    readonly kind: ProjectEntryKind;
    readonly targetId: string;
    readonly isGlobal: boolean;
    readonly name: string;
    readonly detail: string;
    readonly opcode: string;
    readonly colour: string | null;
    readonly blockIds: string[];
}

export interface ProjectHit {
    readonly entry: ProjectEntry;
    readonly score: number;
}

export interface ProjectHits {
    readonly here: ProjectHit[];
    readonly elsewhere: ProjectHit[];
}

export interface ProjectIndex {
    invalidate: () => void;
    indexNext: (homeTargetId: string) => boolean;
    search: (matcher: TextMatcher, homeTargetId: string) => ProjectHits;
    outline: (targetId: string) => ProjectEntry[];
    placesOf: (entry: ProjectEntry, homeTargetId: string) => BlockPlace[];
    countPlaces: (entry: ProjectEntry) => number;
    entryForBlock: (targetId: string, blockId: string) => ProjectEntry | null;
}

interface TargetIndex {
    readonly entries: ProjectEntry[];
    readonly usesOfVariable: Map<string, string[]>;
    readonly usesOfBroadcast: Map<string, string[]>;
    readonly callsOfProcedure: Map<string, string[]>;
}

const OUTLINE_ORDER: readonly ProjectEntryKind[] = ['script', 'procedure', 'broadcast', 'variable', 'list'];
const BROADCAST_FIELD = 'BROADCAST_OPTION';
const BROADCAST_VARIABLE_TYPE = 'broadcast_msg';
const OPCODE_SCORE = 400;
const MAX_DETAIL_LENGTH = 400;

const append = (map: Map<string, string[]>, key: string, value: string): void => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
};

const coordinate = (value: number | string | undefined): number => Number(value ?? 0) || 0;

const readingOrder = (a: ProjectBlock, b: ProjectBlock): number => (
    coordinate(a.y) - coordinate(b.y) || coordinate(a.x) - coordinate(b.x)
);

const kindOfVariable = (type: string): ProjectEntryKind | null => {
    if (type === '') return 'variable';
    if (type === 'list') return 'list';
    return type === BROADCAST_VARIABLE_TYPE ? 'broadcast' : null;
};

const COLOUR_OPCODES: Readonly<Partial<Record<ProjectEntryKind, string>>> = {
    broadcast: 'event_broadcast',
    variable: 'data_setvariableto',
    list: 'data_addtolist',
    procedure: 'procedures_call'
};

export const createProjectIndex = (
    readTargets: () => readonly SearchTarget[],
    reader: BlockTextReader,
    hats: {readonly isHat: (opcode: string) => boolean}
): ProjectIndex => {
    const indexes = new Map<string, TargetIndex>();

    const colourFor = (kind: ProjectEntryKind, opcode: string): string | null => (
        reader.shapeOf(COLOUR_OPCODES[kind] ?? opcode).colour
    );

    const isNested = (block: ProjectBlock, blocks: ProjectBlocks): boolean => {
        const parent = blockAt(blocks, block.parent);
        if (block.topLevel || !parent || parent.next === block.id) return false;
        const statements = reader.shapeOf(parent.opcode).statements;
        return !Object.entries(parent.inputs ?? {}).some(([name, input]) => (
            input?.block === block.id && (statements.has(name) || name.startsWith('SUBSTACK'))
        ));
    };

    const recordUses = (block: ProjectBlock, index: TargetIndex): void => {
        for (const [name, field] of Object.entries(block.fields ?? {})) {
            if (!field) continue;
            if (name === BROADCAST_FIELD) {
                append(index.usesOfBroadcast, String(field.value), block.shadow ? block.parent ?? block.id : block.id);
            } else if (field.id) {
                append(index.usesOfVariable, field.id, block.id);
            }
        }
        if (block.opcode === 'procedures_call') {
            const code = block.mutation?.proccode;
            if (typeof code === 'string') append(index.callsOfProcedure, code, block.id);
        }
    };

    const variableEntries = (target: SearchTarget): ProjectEntry[] => (
        Object.entries(target.variables).flatMap(([id, variable]) => {
            const kind = variable ? kindOfVariable(variable.type) : null;
            if (!variable || !kind) return [];
            return [{
                ...searchable(variable.name),
                key: `${kind}:${target.id}:${id}`,
                kind,
                targetId: target.id,
                isGlobal: target.isStage,
                name: kind === 'broadcast' ? variable.name : id,
                detail: '',
                opcode: '',
                colour: colourFor(kind, ''),
                blockIds: []
            }];
        })
    );

    const topLevelEntry = (
        block: ProjectBlock, blocks: ProjectBlocks, targetId: string, kind: 'script' | 'procedure'
    ): ProjectEntry => {
        const following = blockAt(blocks, block.next);
        return {
            ...searchable(reader.textOf(block, blocks)),
            key: `${kind}:${targetId}:${block.id}`,
            kind,
            targetId,
            isGlobal: false,
            name: procedureCodeOf(block, blocks) ?? '',
            detail: following && kind === 'script' ? reader.textOf(following, blocks).slice(0, MAX_DETAIL_LENGTH) : '',
            opcode: block.opcode,
            colour: colourFor(kind, block.opcode),
            blockIds: [block.id]
        };
    };

    const buildTarget = (target: SearchTarget): TargetIndex => {
        const {blocks} = target;
        const index: TargetIndex = {
            entries: [],
            usesOfVariable: new Map(),
            usesOfBroadcast: new Map(),
            callsOfProcedure: new Map()
        };
        const hatBlocks: ProjectBlock[] = [];
        const definitions: ProjectBlock[] = [];
        const byText = new Map<string, ProjectEntry>();
        for (const block of Object.values(blocks)) {
            if (!block?.opcode) continue;
            recordUses(block, index);
            if (block.shadow) continue;
            if (block.opcode === 'procedures_definition') {
                definitions.push(block);
            } else if (block.topLevel && hats.isHat(block.opcode)) {
                hatBlocks.push(block);
            } else if (!isNested(block, blocks)) {
                const text = reader.textOf(block, blocks);
                const same = byText.get(text);
                if (same) {
                    same.blockIds.push(block.id);
                } else {
                    byText.set(text, {
                        ...searchable(text),
                        key: `block:${target.id}:${block.id}`,
                        kind: 'block',
                        targetId: target.id,
                        isGlobal: false,
                        name: '',
                        detail: '',
                        opcode: block.opcode,
                        colour: colourFor('block', block.opcode),
                        blockIds: [block.id]
                    });
                }
            }
        }
        for (const block of hatBlocks.sort(readingOrder)) {
            index.entries.push(topLevelEntry(block, blocks, target.id, 'script'));
        }
        for (const block of definitions.sort(readingOrder)) {
            index.entries.push(topLevelEntry(block, blocks, target.id, 'procedure'));
        }
        index.entries.push(
            ...variableEntries(target).sort((a, b) => a.folded.localeCompare(b.folded)),
            ...byText.values()
        );
        return index;
    };

    const indexOf = (targetId: string): TargetIndex | null => {
        const known = indexes.get(targetId);
        if (known) return known;
        const target = readTargets().find(candidate => candidate.id === targetId);
        if (!target) return null;
        const index = buildTarget(target);
        indexes.set(targetId, index);
        return index;
    };

    const isHere = (entry: ProjectEntry, homeTargetId: string): boolean => {
        if (entry.kind === 'broadcast') return Boolean(indexOf(homeTargetId)?.usesOfBroadcast.has(entry.name));
        return entry.isGlobal || entry.targetId === homeTargetId;
    };

    const usesIn = (index: TargetIndex, entry: ProjectEntry): readonly string[] => {
        if (entry.kind === 'broadcast') return index.usesOfBroadcast.get(entry.name) ?? [];
        return index.usesOfVariable.get(entry.name) ?? [];
    };

    const homeFirst = (homeTargetId: string): string[] => [
        homeTargetId,
        ...readTargets().filter(target => target.id !== homeTargetId)
            .map(target => target.id)
    ];

    return {
        invalidate: () => {
            indexes.clear();
        },
        indexNext: homeTargetId => {
            const next = homeFirst(homeTargetId).find(id => !indexes.has(id));
            if (!next) return false;
            return indexOf(next) !== null;
        },
        search: (matcher, homeTargetId) => {
            const here: ProjectHit[] = [];
            const elsewhere: ProjectHit[] = [];
            const opcodeScores = new Map<string, number>();
            const opcodeScore = (opcode: string): number => {
                let score = opcodeScores.get(opcode);
                if (score === undefined) {
                    score = opcode && matcher.score({text: opcode, folded: opcode}, true) ? OPCODE_SCORE : 0;
                    opcodeScores.set(opcode, score);
                }
                return score;
            };
            indexOf(homeTargetId);
            for (const index of indexes.values()) {
                for (const entry of index.entries) {
                    const score = matcher.score(entry, entry.kind === 'block') || opcodeScore(entry.opcode);
                    if (score) (isHere(entry, homeTargetId) ? here : elsewhere).push({entry, score});
                }
            }
            const best = (a: ProjectHit, b: ProjectHit): number => b.score - a.score;
            return {here: here.sort(best), elsewhere: elsewhere.sort(best)};
        },
        outline: targetId => {
            const stage = readTargets().find(target => target.isStage);
            const entries = [...new Set([targetId, stage?.id ?? targetId])]
                .flatMap(id => indexOf(id)?.entries ?? [])
                .filter(entry => entry.kind !== 'block' && isHere(entry, targetId));
            return OUTLINE_ORDER.flatMap(kind => entries.filter(entry => entry.kind === kind));
        },
        placesOf: (entry, homeTargetId) => {
            if (entry.kind === 'block' || entry.kind === 'script') {
                return entry.blockIds.map(blockId => ({targetId: entry.targetId, blockId}));
            }
            if (entry.kind === 'procedure') {
                const calls = indexOf(entry.targetId)?.callsOfProcedure.get(entry.name) ?? [];
                return [...entry.blockIds, ...calls].map(blockId => ({targetId: entry.targetId, blockId}));
            }
            const targetIds = entry.isGlobal ? homeFirst(homeTargetId) : [entry.targetId];
            return targetIds.flatMap(targetId => {
                const index = indexOf(targetId);
                return index ? usesIn(index, entry).map(blockId => ({targetId, blockId})) : [];
            });
        },
        countPlaces: entry => {
            if (entry.kind === 'block' || entry.kind === 'script') return entry.blockIds.length;
            if (entry.kind === 'procedure') {
                const calls = indexes.get(entry.targetId)?.callsOfProcedure.get(entry.name) ?? [];
                return entry.blockIds.length + calls.length;
            }
            const own = indexes.get(entry.targetId);
            const searched = entry.isGlobal ? [...indexes.values()] : [own];
            return searched.reduce((total, index) => total + (index ? usesIn(index, entry).length : 0), 0);
        },
        entryForBlock: (targetId, blockId) => {
            const stage = readTargets().find(target => target.isStage);
            const candidates = [targetId, stage?.id ?? targetId].flatMap(id => indexOf(id)?.entries ?? []);
            const index = indexOf(targetId);
            const blocks = readTargets().find(target => target.id === targetId)?.blocks ?? {};
            const block = blockAt(blocks, blockId);
            if (!index) return null;
            if (!block) return candidates.find(entry => entry.name === blockId) ?? null;
            if (block.opcode === 'procedures_definition' || block.opcode === 'procedures_call') {
                const code = procedureCodeOf(block, blocks);
                return candidates.find(entry => entry.kind === 'procedure' && entry.name === code) ?? null;
            }
            return candidates.find(entry => (
                entry.kind !== 'procedure' && entry.kind !== 'script' && entry.kind !== 'block' &&
                usesIn(index, entry).includes(blockId)
            )) ?? null;
        }
    };
};
