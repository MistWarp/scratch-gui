import {local, readLegacyAddonSettings} from '../storage';

const key = 'mw:input-shapes';
export const inputShapesId = 'editor-square-inputs';

export interface InputShapes {
    text: boolean;
    color: boolean;
    number: boolean;
}

interface SavedShapes extends InputShapes {
    dormant?: InputShapes;
}

const rounded: InputShapes = {text: false, number: false, color: false};
const isShapes = (value: unknown): value is InputShapes =>
    typeof value === 'object' && value !== null &&
    'text' in value && typeof value.text === 'boolean' &&
    'number' in value && typeof value.number === 'boolean' &&
    'color' in value && typeof value.color === 'boolean';

const migrate = (enabled: boolean, settings: Record<string, unknown>): SavedShapes => {
    const shapes = {
        text: typeof settings.text === 'boolean' ? settings.text : true,
        color: typeof settings.color === 'boolean' ? settings.color : true,
        number: settings.number === true
    };
    return enabled ? shapes : {...rounded, dormant: shapes};
};

let transient: SavedShapes | undefined;
const save = (value: SavedShapes): void => {
    transient = local.writeJSON(key, value) ? undefined : value;
};

const read = (): SavedShapes => {
    if (transient) return transient;
    const stored = local.readJSON(key);
    if (isShapes(stored)) return stored;
    const legacy = readLegacyAddonSettings()[inputShapesId];
    if (!legacy) return rounded;
    const value = migrate(legacy.enabled === true, legacy);
    save(value);
    return value;
};

export const getInputShapes = (): InputShapes => {
    const {text, color, number} = read();
    return {text, color, number};
};

export const exportShapes = (): {enabled: boolean; settings: InputShapes} => {
    const {text, color, number, dormant} = read();
    const enabled = text || color || number;
    const settings = !enabled && isShapes(dormant) ? dormant : {text, color, number};
    return {enabled, settings: {text: settings.text, color: settings.color, number: settings.number}};
};

const eventName = `${key}-changed`;
export const subscribeShapes = (listener: () => void): (() => void) => {
    window.addEventListener(eventName, listener);
    return () => {
        window.removeEventListener(eventName, listener);
    };
};

export const setInputShapes = (value: InputShapes): void => {
    save(value);
    window.dispatchEvent(new Event(eventName));
};

export const importShapes = (value?: {enabled?: unknown; settings?: Record<string, unknown>}): void => {
    if (typeof value?.enabled === 'boolean') setInputShapes(migrate(value.enabled, value.settings ?? {}));
};

interface Block {
    type: string;
    jsonInit: (json: object) => void;
    getOutputShape: () => number | null;
    setOutputShape: (shape: number | null) => void;
    rendered: boolean;
    render: () => void;
}

interface Workspace {
    getAllBlocks: () => Block[];
    getFlyout?: () => {getWorkspace: () => Workspace} | null;
}

interface Editor {
    OUTPUT_SHAPE_SQUARE: number;
    BlockSvg?: {prototype: Block};
    getMainWorkspace: () => Workspace | null;
}

const inputs = new Map<string, keyof InputShapes>([
    ['text', 'text'], ['argument_editor_string_number', 'text'], ['colour_picker', 'color'],
    ['math_number', 'number'], ['math_integer', 'number'], ['math_whole_number', 'number'],
    ['math_positive_number', 'number'], ['math_angle', 'number'], ['note', 'number']
]);

export const installInputShapes = (editor: Editor): void => {
    const prototype = editor.BlockSvg?.prototype;
    if (!prototype?.jsonInit) return;
    const init = prototype.jsonInit;
    const original = new WeakMap<Block, number | null>();
    let shapes = getInputShapes();
    const apply = (block: Block): void => {
        const kind = inputs.get(block.type);
        if (!kind || !original.has(block)) return;
        const shape = shapes[kind] ? editor.OUTPUT_SHAPE_SQUARE : original.get(block) ?? null;
        if (shape === block.getOutputShape()) return;
        block.setOutputShape(shape);
        if (block.rendered) block.render();
    };
    prototype.jsonInit = function (json) {
        init.call(this, json);
        if (!inputs.has(this.type)) return;
        original.set(this, this.getOutputShape());
        apply(this);
    };
    subscribeShapes(() => {
        shapes = getInputShapes();
        const main = editor.getMainWorkspace();
        main?.getAllBlocks().forEach(apply);
        const palette = main?.getFlyout?.()?.getWorkspace();
        palette?.getAllBlocks().forEach(apply);
    });
};
