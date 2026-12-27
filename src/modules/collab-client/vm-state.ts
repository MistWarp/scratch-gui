import {
    assetOrder, listOf, plainCopy, RECORD_KINDS, recordOf, textOf, type Json, type JsonRecord, type ProjectSnapshot,
    type RecordKind, type TargetSnapshot, type TargetState
} from '../collab-document';
import {ASSET_ID, type BaseTarget, type ProjectBase} from '../collab-protocol';
import type {EditorVm, EngineTargetState, VmAssetItem, VmTarget} from './vm-types';

export type AssetKind = 'costumes' | 'sounds';

export const ASSET_KINDS: AssetKind[] = ['costumes', 'sounds'];
export const ORDER_PROPS = {costumes: 'costumeOrder', sounds: 'soundOrder'} as const;
export const SPRITE_PROPS = ['x', 'y', 'direction', 'size', 'visible', 'rotationStyle', 'draggable'];

const ASSET_FIELDS = ['name', 'md5', 'assetId', 'dataFormat', 'rotationCenterX', 'rotationCenterY',
    'bitmapResolution', 'rate', 'sampleCount', 'format'];

export const originalTargets = (vm: EditorVm): VmTarget[] => vm.runtime.targets.filter(target => target.isOriginal);

export const assetRecord = (item: VmAssetItem): JsonRecord => (
    recordOf(plainCopy(Object.fromEntries(ASSET_FIELDS.map(field => [field, item[field]]))))
);

const VARIABLE_FIELDS = ['id', 'name', 'type', 'isCloud', 'value'];

export type LiveRecords = Record<string, object>;

const variableRecord = (variable: object): object =>
    Object.fromEntries(Object.entries(variable).filter(([key]) => VARIABLE_FIELDS.includes(key)));

const mapped = <Item extends object>(records: Record<string, Item>, change: (item: Item) => object): LiveRecords =>
    Object.fromEntries(Object.entries(records).map(([id, item]) => [id, change(item)]));

const assetRecords = (items: VmAssetItem[]): LiveRecords =>
    Object.fromEntries(items.map(item => [item.mwEditId ?? '', assetRecord(item)]));

export const liveRecords = (target: VmTarget, kind: RecordKind): LiveRecords => {
    switch (kind) {
    case 'blocks':
        return target.blocks._blocks;
    case 'variables':
        return mapped(target.variables, variableRecord);
    case 'comments':
        return target.comments;
    case 'frames':
        return target.frames ?? {};
    case 'costumes':
    case 'sounds':
        return assetRecords(target.sprite[kind]);
    }
};

export const editIds = (items: VmAssetItem[]): string[] => items.map(({mwEditId}) => mwEditId ?? '');

export const readProp = (target: VmTarget, key: string): Json => {
    if (key === 'name') return target.getName();
    if (key === 'currentCostume') return target.sprite.costumes[target.currentCostume]?.mwEditId ?? null;
    if (key === 'costumeOrder') return editIds(target.sprite.costumes);
    if (key === 'soundOrder') return editIds(target.sprite.sounds);
    return plainCopy((target as unknown as Record<string, unknown>)[key]);
};

const allProps = (target: VmTarget): string[] => {
    const common = ['name', 'currentCostume', 'costumeOrder', 'soundOrder'];
    return target.isStage ? common : [...common, ...SPRITE_PROPS, 'volume'];
};

export const captureTarget = (target: VmTarget): TargetSnapshot => {
    const records = RECORD_KINDS.map(kind => [kind, plainCopy(liveRecords(target, kind))]);
    return {
        ...Object.fromEntries(records) as Pick<TargetSnapshot, RecordKind>,
        isStage: target.isStage,
        props: Object.fromEntries(allProps(target).map(key => [key, readProp(target, key)]))
    };
};

export const loadedExtensions = (vm: EditorVm): Map<string, JsonRecord> => {
    const urls = vm.extensionManager.getExtensionURLs?.() ?? {};
    return new Map(Array.from(vm.extensionManager._loadedExtensions.keys(), id => {
        const url = urls[id];
        const record: JsonRecord = url ? {url} : {};
        return [id, record];
    }));
};

export const captureProject = (vm: EditorVm): ProjectSnapshot => {
    vm.editingCommands.assignEditIds();
    const targets = originalTargets(vm);
    const extensions = loadedExtensions(vm);
    for (const [id, url] of Object.entries(vm.extensionManager.getExtensionURLs?.() ?? {})) {
        if (!extensions.has(id)) extensions.set(id, {url});
    }
    return {
        targets: Object.fromEntries(targets.map(target => [target.id, captureTarget(target)])),
        extensions: Object.fromEntries(extensions),
        layout: {order: targets.map(({id}) => id), extensionOrder: Array.from(extensions.keys())}
    };
};

const contentId = (vm: EditorVm, bytes: Uint8Array, extension: string): string => {
    const {storage} = vm.runtime;
    const asset = storage.createAsset(storage.AssetType.Sound, extension, bytes.slice(), null, true);
    return `${asset.assetId}.${extension}`;
};

export const baseTargets = (vm: EditorVm): BaseTarget[] => originalTargets(vm).map(target => ({
    id: target.id, name: target.getName(), isStage: target.isStage
}));

export type LiveValues = Record<string, Record<string, Json>>;

const hasOwnValue = (variable: object): boolean => {
    const {isCloud, type} = variable as {isCloud?: boolean; type?: string};
    return !isCloud && type !== 'broadcast_msg';
};

export const liveValues = (vm: EditorVm): LiveValues => Object.fromEntries(originalTargets(vm).map(target => [
    target.id,
    Object.fromEntries(Object.entries(target.variables)
        .filter(([, variable]) => hasOwnValue(variable))
        .map(([id, {value}]) => [id, Array.isArray(value) ? [...value] : value]))
]));

export const restoreValues = (vm: EditorVm, values: LiveValues): void => {
    for (const target of originalTargets(vm)) {
        const known = new Map(Object.entries(values[target.id] ?? {}));
        for (const [id, variable] of Object.entries(target.variables)) {
            const value = known.get(id);
            if (value === undefined || !hasOwnValue(variable)) continue;
            if (Array.isArray(value) !== Array.isArray(variable.value)) continue;
            variable.value = value;
            variable._monitorUpToDate = false;
        }
    }
};

export const captureBase = (vm: EditorVm): {base: ProjectBase; assets: Map<string, Uint8Array>} => {
    const snapshot = captureProject(vm);
    const files = vm.saveProjectSb3DontZip({allowOptimization: false});
    const assets = new Map<string, Uint8Array>();
    const names: Record<string, string> = {};
    for (const [path, content] of Object.entries(files)) {
        let bytes = content;
        if (path === 'project.json') {
            const json = JSON.parse(new TextDecoder().decode(content)) as {targets: JsonRecord[]};
            json.targets = json.targets.map(target => ({...target, blocks: {}, comments: {}}));
            bytes = new TextEncoder().encode(JSON.stringify(json));
        }
        const extension = (/\.([a-z0-9]{1,10})$/i.exec(path)?.[1] ?? 'bin').toLowerCase();
        const id = ASSET_ID.test(path) ? path : contentId(vm, bytes, extension);
        names[path] = id;
        assets.set(id, bytes);
    }
    for (const target of originalTargets(vm)) {
        for (const kind of ASSET_KINDS) {
            for (const {md5, asset} of target.sprite[kind]) {
                if (md5 && asset && !assets.has(md5)) assets.set(md5, asset.data);
            }
        }
    }
    return {base: {files: names, targets: baseTargets(vm), snapshot}, assets};
};

export const zipBase = async (
    vm: EditorVm, base: ProjectBase, assets: Map<string, Uint8Array>
): Promise<ArrayBuffer> => {
    const zip = new vm.exports.JSZip();
    for (const [path, id] of Object.entries(base.files)) {
        const bytes = assets.get(id);
        if (!bytes) throw new Error(`Missing project file ${path}`);
        zip.file(path, bytes);
    }
    return zip.generateAsync({type: 'arraybuffer'});
};

export const assetList = (target: TargetState, kind: AssetKind): (JsonRecord & {mwEditId: string})[] => (
    assetOrder(target, kind).map(id => ({...target[kind].get(id), mwEditId: id}))
);

export const costumeIndex = (target: TargetState): number => Math.max(0,
    assetOrder(target, 'costumes').indexOf(textOf(target.props.currentCostume) ?? ''));

const copyRecords = (records: Map<string, JsonRecord>): Record<string, JsonRecord> =>
    plainCopy(Object.fromEntries(records)) as Record<string, JsonRecord>;

export const engineState = (id: string, target: TargetState): EngineTargetState => {
    const props = Object.fromEntries(SPRITE_PROPS.filter(key => key in target.props)
        .map(key => [key, target.props[key] ?? null]));
    return {
        id,
        name: textOf(target.props.name) ?? '',
        isStage: target.isStage,
        props: {...props, currentCostume: costumeIndex(target)},
        blocks: copyRecords(target.blocks),
        variables: copyRecords(target.variables),
        comments: copyRecords(target.comments),
        frames: copyRecords(target.frames),
        costumes: assetList(target, 'costumes'),
        sounds: assetList(target, 'sounds')
    };
};

export const spriteFile = (state: EngineTargetState): JsonRecord => {
    const file = (item: JsonRecord): JsonRecord => ({
        ...Object.fromEntries(ASSET_FIELDS.filter(field => field in item && field !== 'md5')
            .map(field => [field, item[field] ?? null])),
        md5ext: item.md5 ?? null
    });
    return {
        isStage: false,
        name: state.name,
        variables: {},
        lists: {},
        broadcasts: {},
        blocks: {},
        comments: {},
        currentCostume: 0,
        costumes: state.costumes.map(file),
        sounds: state.sounds.map(file),
        volume: 100,
        visible: true,
        x: 0,
        y: 0,
        size: 100,
        direction: 90,
        draggable: false,
        rotationStyle: 'all around'
    };
};

export const assetIds = (state: {costumes: JsonRecord[]; sounds: JsonRecord[]}): string[] => (
    listOf([...state.costumes, ...state.sounds].map(({md5}) => md5 ?? null))
);
