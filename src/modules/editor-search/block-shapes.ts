export type ShapePart =
    {readonly type: 'text'; readonly text: string} |
    {readonly type: 'slot'; readonly name: string};

export interface RepeatingInputs {
    readonly label: string;
    readonly prefix: string;
    readonly separator: string;
}

export interface BlockShape {
    readonly repeating: RepeatingInputs | null;
    readonly parts: readonly ShapePart[];
    readonly statements: ReadonlySet<string>;
    readonly labels: ReadonlyMap<string, ReadonlyMap<string, string>>;
    readonly colour: string | null;
}

interface RegisteredBlock {
    readonly init?: (this: unknown) => void;
    readonly inputPrefix_?: string;
    readonly prefixLabel_?: string;
    readonly separatorLabel_?: string;
}

export interface BlockDefinitions {
    readonly Blocks: Readonly<Record<string, RegisteredBlock | undefined>>;
    readonly Colours: Readonly<Record<string, unknown>>;
}

export interface BlockShapeWords {
    readonly greenFlag: string;
}

interface DefinitionArgument {
    readonly type?: string;
    readonly name?: string;
    readonly src?: string;
    readonly text?: string;
    readonly options?: unknown;
}

type Definition = Readonly<Record<string, unknown>>;

const PLACEHOLDER = /%(\d+)/g;
const COLOUR_EXTENSION = /^colours_(.+)$/;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const primaryColour = (definitions: BlockDefinitions, name: string): string | null => {
    const colours = definitions.Colours[name];
    return isRecord(colours) && typeof colours.primary === 'string' ? colours.primary : null;
};

const colourOf = (definitions: BlockDefinitions, definition: Definition): string | null => {
    if (typeof definition.colour === 'string') return definition.colour;
    const extensions: unknown[] = Array.isArray(definition.extensions) ? definition.extensions : [];
    for (const extension of extensions) {
        if (extension === 'default_extension_colors') return primaryColour(definitions, 'pen');
        const name = typeof extension === 'string' ? COLOUR_EXTENSION.exec(extension)?.[1] : null;
        if (name) return primaryColour(definitions, name);
    }
    return null;
};

const readOptions = (options: unknown): unknown => {
    if (typeof options !== 'function') return options;
    try {
        return (options as () => unknown)();
    } catch {
        return [];
    }
};

const optionLabels = (options: unknown): Map<string, string> => {
    const labels = new Map<string, string>();
    const list = readOptions(options);
    if (!Array.isArray(list)) return labels;
    for (const option of list as unknown[]) {
        if (!Array.isArray(option)) continue;
        const [label, value] = option as unknown[];
        if (typeof label === 'string' && typeof value === 'string') labels.set(value, label.replace(/\u00a0/g, ' '));
    }
    return labels;
};

const repeatingInputs = (definition: RegisteredBlock | null | undefined): RepeatingInputs | null => (
    definition?.inputPrefix_ ? {
        label: definition.prefixLabel_ ?? '',
        prefix: definition.inputPrefix_,
        separator: definition.separatorLabel_ ?? ''
    } : null
);

const numbered = (name: string, line: number): string => name + String(line);

const imageText = (src: string, words: BlockShapeWords): string => {
    if (src.endsWith('green-flag.svg')) return words.greenFlag;
    if (src.endsWith('rotate-right.svg')) return '\u21bb';
    if (src.endsWith('rotate-left.svg')) return '\u21ba';
    return '';
};

class ShapeRecorder {
    readonly parts: ShapePart[] = [];
    readonly statements = new Set<string>();
    readonly labels = new Map<string, ReadonlyMap<string, string>>();
    colour: string | null = null;

    constructor (private readonly definitions: BlockDefinitions, private readonly words: BlockShapeWords) {}

    addText (text: string): void {
        if (text.trim()) this.parts.push({type: 'text', text: text.replace(/\u00a0/g, ' ')});
    }

    addArgument (argument: DefinitionArgument): void {
        if (argument.type === 'field_image') {
            this.addText(imageText(argument.src ?? '', this.words));
        } else if (argument.type === 'field_label') {
            this.addText(argument.text ?? '');
        } else if (argument.name && argument.type === 'input_statement') {
            this.statements.add(argument.name);
        } else if (argument.name) {
            this.parts.push({type: 'slot', name: argument.name});
            if (argument.options) this.labels.set(argument.name, optionLabels(argument.options));
        }
    }

    readDefinition (definition: Definition): void {
        this.colour = colourOf(this.definitions, definition) ?? this.colour;
        for (let line = 0; typeof definition[numbered('message', line)] === 'string'; line++) {
            const message = definition[numbered('message', line)] as string;
            const lineArguments = definition[numbered('args', line)];
            const list = (Array.isArray(lineArguments) ? lineArguments : []) as DefinitionArgument[];
            let position = 0;
            for (const match of message.matchAll(PLACEHOLDER)) {
                this.addText(message.slice(position, match.index));
                position = match.index + match[0].length;
                const argument = list[Number(match[1]) - 1];
                if (argument) this.addArgument(argument);
            }
            this.addText(message.slice(position));
        }
    }

    addField (field: unknown, name: unknown): void {
        if (typeof field === 'string') {
            this.addText(field);
        } else if (typeof name === 'string' && isRecord(field)) {
            this.parts.push({type: 'slot', name});
            const options = field.menuGenerator_;
            this.labels.set(name, optionLabels(typeof options === 'function' ? options.bind(field) : options));
        }
    }

    asBlock (): object {
        const input: object = new Proxy({}, {
            get: (_target, property) => (...values: unknown[]) => {
                if (property === 'appendField') this.addField(values[0], values[1]);
                return input;
            }
        });
        return new Proxy({}, {
            get: (_target, property) => (...values: unknown[]) => {
                const [value] = values;
                if (property === 'jsonInit' && isRecord(value)) this.readDefinition(value);
                if (property === 'setColour' && typeof value === 'string') this.colour = value;
                if (property === 'appendStatementInput' && typeof value === 'string') this.statements.add(value);
                if (property === 'appendValueInput' && typeof value === 'string') {
                    this.parts.push({type: 'slot', name: value});
                }
                return input;
            }
        });
    }
}

export const createShapeReader = (
    definitions: BlockDefinitions,
    words: BlockShapeWords
): ((opcode: string) => BlockShape) => {
    const shapes = new Map<string, BlockShape>();
    return opcode => {
        const known = shapes.get(opcode);
        if (known) return known;
        const recorder = new ShapeRecorder(definitions, words);
        const definition = Object.hasOwn(definitions.Blocks, opcode) ? definitions.Blocks[opcode] : null;
        try {
            definition?.init?.call(recorder.asBlock());
        } catch {
            recorder.parts.length = 0;
        }
        const {parts, statements, labels, colour} = recorder;
        const shape: BlockShape = {
            repeating: repeatingInputs(definition),
            parts: parts.length ? parts : [{type: 'text', text: opcode.replace(/_/g, ' ')}],
            statements,
            labels,
            colour
        };
        shapes.set(opcode, shape);
        return shape;
    };
};
