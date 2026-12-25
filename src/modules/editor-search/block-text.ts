import type {BlockShape, RepeatingInputs} from './block-shapes';

export interface ProjectBlock {
    readonly id: string;
    readonly opcode: string;
    readonly parent?: string | null;
    readonly next?: string | null;
    readonly topLevel?: boolean;
    readonly shadow?: boolean;
    readonly x?: number | string;
    readonly y?: number | string;
    readonly fields?: Readonly<Record<string, {readonly value?: unknown; readonly id?: string | null} | undefined>>;
    readonly inputs?: Readonly<Record<string, {
        readonly block?: string | null;
        readonly shadow?: string | null;
    } | undefined>>;
    readonly mutation?: Readonly<Record<string, unknown>> | null;
}

export type ProjectBlocks = Readonly<Record<string, ProjectBlock | undefined>>;

export interface BlockTextReader {
    textOf: (block: ProjectBlock, blocks: ProjectBlocks) => string;
    shapeOf: (opcode: string) => BlockShape;
}

const MAX_DEPTH = 200;
const MAX_NESTED_BLOCKS = 5000;
const MAX_TEXT_LENGTH = 100000;
const PROCEDURE_SLOT = /%[nbs]/g;

export const blockAt = (blocks: ProjectBlocks, id: string | null | undefined): ProjectBlock | undefined => (
    id && Object.hasOwn(blocks, id) ? blocks[id] : undefined
);

const stringList = (value: unknown): string[] => {
    if (typeof value !== 'string') return [];
    try {
        const parsed: unknown = JSON.parse(value);
        return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
        return [];
    }
};

const plain = (value: unknown): string => (
    typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value).trim() : ''
);

const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim();

export const procedureCodeOf = (block: ProjectBlock | undefined, blocks: ProjectBlocks): string | null => {
    if (!block) return null;
    const holder = block.opcode === 'procedures_definition' ?
        blockAt(blocks, block.inputs?.custom_block?.block) : block;
    return plain(holder?.mutation?.proccode) || null;
};

export const createBlockTextReader = (shapeOf: (opcode: string) => BlockShape): BlockTextReader => {
    let nestedBlocksLeft = MAX_NESTED_BLOCKS;

    const fieldText = (block: ProjectBlock, name: string): string => {
        const value = plain(block.fields?.[name]?.value);
        return shapeOf(block.opcode).labels.get(name)?.get(value) ?? value;
    };

    const inputText = (id: string | null | undefined, blocks: ProjectBlocks, depth: number): string => {
        const block = blockAt(blocks, id);
        if (!block || depth > MAX_DEPTH || nestedBlocksLeft <= 0) return '';
        nestedBlocksLeft--;
        const isSingleField = !Object.keys(block.inputs ?? {}).length && Object.keys(block.fields ?? {}).length === 1;
        if (block.shadow || isSingleField) {
            const fieldTexts = Object.keys(block.fields ?? {}).map(name => fieldText(block, name));
            return fieldTexts.join(' ');
        }
        return `(${readBlock(block, blocks, depth + 1)})`;
    };

    const procedureText = (code: string, slots: readonly string[]): string => {
        let index = 0;
        return code.replace(PROCEDURE_SLOT, () => slots[index++] ?? '');
    };

    const callText = (block: ProjectBlock, blocks: ProjectBlocks, depth: number): string => {
        const slots = stringList(block.mutation?.argumentids).map(id => (
            inputText(block.inputs?.[id]?.block, blocks, depth)
        ));
        return procedureText(plain(block.mutation?.proccode), slots);
    };

    const definitionText = (block: ProjectBlock, blocks: ProjectBlocks): string => {
        const prototype = blockAt(blocks, block.inputs?.custom_block?.block);
        const names = stringList(prototype?.mutation?.argumentnames).map(name => `(${name})`);
        return procedureText(plain(prototype?.mutation?.proccode), names);
    };

    const slotText = (block: ProjectBlock, name: string, blocks: ProjectBlocks, depth: number): string => {
        if (block.fields && name in block.fields) return fieldText(block, name);
        const input = block.inputs?.[name];
        return inputText(input?.block ?? input?.shadow, blocks, depth);
    };

    const repeatingText = (
        block: ProjectBlock, {label, prefix, separator}: RepeatingInputs, blocks: ProjectBlocks, depth: number
    ): string => {
        const items = Object.keys(block.inputs ?? {})
            .filter(name => name.startsWith(prefix))
            .sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length)))
            .map(name => slotText(block, name, blocks, depth));
        return `${label} ${items.join(` ${separator} `)}`.trim();
    };

    const readBlock = (block: ProjectBlock, blocks: ProjectBlocks, depth: number): string => {
        if (block.opcode === 'procedures_call') return callText(block, blocks, depth);
        if (block.opcode === 'procedures_definition') return definitionText(block, blocks);
        const shape = shapeOf(block.opcode);
        if (shape.repeating) return repeatingText(block, shape.repeating, blocks, depth);
        const read = new Set<string>();
        const words = shape.parts.map(part => {
            if (part.type === 'text') return part.text;
            read.add(part.name);
            return slotText(block, part.name, blocks, depth);
        });
        for (const name of Object.keys(block.inputs ?? {})) {
            if (!read.has(name) && !shape.statements.has(name)) words.push(slotText(block, name, blocks, depth));
        }
        return words.join(' ');
    };

    return {
        shapeOf,
        textOf: (block, blocks) => {
            nestedBlocksLeft = MAX_NESTED_BLOCKS;
            return tidy(readBlock(block, blocks, 0)).slice(0, MAX_TEXT_LENGTH);
        }
    };
};
