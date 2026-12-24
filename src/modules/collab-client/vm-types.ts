import type {Json, JsonRecord, RecordKind} from '../collab-document';

export interface VmAsset {
    assetId: string;
    data: Uint8Array;
}

export interface VmAssetItem {
    mwEditId?: string;
    md5?: string;
    asset?: VmAsset | null;
    skinId?: number;
    [key: string]: unknown;
}

export interface VmSprite {
    name: string;
    costumes: VmAssetItem[];
    sounds: VmAssetItem[];
    soundBank: unknown;
}

export interface VmBlocks {
    _blocks: Record<string, Record<string, unknown>>;
    getBlock(id: string): Record<string, unknown> | undefined;
    moveBlock(move: {
        id: string; oldParent?: string; oldInput?: string; newParent?: string; newInput?: string;
        newCoordinate?: {x: number; y: number};
    }): void;
    blocklyListen(event: BlockEvent): void;
    blockToXML(id: string, comments: Record<string, object>): string | undefined;
}

export interface VmTarget {
    id: string;
    isOriginal: boolean;
    isStage: boolean;
    sprite: VmSprite;
    blocks: VmBlocks;
    variables: Record<string, {name: string; value: Json; _monitorUpToDate?: boolean}>;
    comments: Record<string, {blockId?: string | null; toXML(): string}>;
    frames?: Record<string, object>;
    currentCostume: number;
    size?: number;
    volume?: number;
    updateAllDrawableProperties?(): void;
    getName(): string;
    setCostume(index: number): void;
    deleteVariable(id: string): void;
    renameVariable(id: string, name: string): void;
}

export interface EngineTargetState {
    id: string;
    name: string;
    isStage: boolean;
    props: JsonRecord;
    blocks: Record<string, JsonRecord>;
    variables: Record<string, JsonRecord>;
    comments: Record<string, JsonRecord>;
    frames: Record<string, JsonRecord>;
    costumes: JsonRecord[];
    sounds: JsonRecord[];
}

export type EnginePatch = Partial<Omit<EngineTargetState, RecordKind>> &
    {costumes?: undefined; sounds?: undefined} &
    Partial<Record<Exclude<RecordKind, 'costumes' | 'sounds'>, Record<string, JsonRecord | null>>>;

export interface EngineCommand {
    method: string;
    args: unknown[];
    targetId: string | null;
}

export type AssetReader = (id: string) => unknown;

export interface EditingEngine {
    handler: ((command: EngineCommand) => Promise<unknown>) | null;
    captureEvent: ((event: BlockEvent, globalVariable?: boolean) => boolean) | null;
    deferRefresh?: boolean;
    refreshPending?: boolean;
    loadingSnapshot?: boolean;
    originals: Record<string, ((...args: unknown[]) => unknown) | undefined>;
    extensions: Record<string, ((...args: unknown[]) => unknown) | undefined>;
    context(target: object | null): EngineContext;
    targetState(target: VmTarget, includeCode?: boolean): EngineTargetState;
    assignEditIds(): void;
    applyState(target: unknown, state: EnginePatch, getAsset: AssetReader, active?: () => boolean): Promise<void>;
    refresh(patches: never[]): void;
    reorder(ids: string[]): void;
}

export interface VmStorage {
    AssetType: Record<string, {name: string}>;
    createAsset(type: unknown, format: string, data: Uint8Array, id: string | null, generateId: boolean): VmAsset;
}

type InstallTargets = (targets: (VmTarget | null)[], ...rest: unknown[]) => Promise<unknown>;

export interface EngineContext {
    editingTarget: VmTarget | null;
    installTargets: InstallTargets;
}

export interface EditorVm {
    editingTarget: VmTarget | null;
    editingCommands: EditingEngine;
    installTargets: InstallTargets;
    extensionManager: {
        _loadedExtensions: Map<string, unknown>;
        setExtensionOrder(ids: string[]): Promise<unknown>;
        getExtensionURLs?: () => Record<string, string>;
        isExtensionUnloaded(id: string): boolean;
        isBuiltinExtension(id: string): boolean;
        recordUnloadedExtension(id: string, url: string, details?: {denied?: boolean; error?: unknown}): void;
    };
    runtime: {
        targets: VmTarget[];
        threads: unknown[];
        storage: VmStorage;
        renderer?: {destroySkin(id: number): void};
        getEditingTarget: () => VmTarget | null;
        getTargetById(id: string): VmTarget | undefined;
        getTargetForStage(): VmTarget;
        setEditingTarget(target: VmTarget): void;
        emitProjectChanged(): void;
        invalidateTargetCaches(): void;
    };
    exports: {JSZip: new () => VmZip};
    emit(name: string, payload: unknown): void;
    emitTargetsUpdate(changed: boolean): void;
    emitWorkspaceUpdate(): void;
    saveProjectSb3DontZip(options: {allowOptimization: boolean}): Record<string, Uint8Array>;
}

export interface VmZip {
    file(name: string, data: Uint8Array | string): void;
    generateAsync(options: {type: 'arraybuffer'}): Promise<ArrayBuffer>;
}

export interface BlockEvent {
    type: string;
    element?: string;
    blockId?: string;
    commentId?: string;
    frameId?: string;
    varId?: string;
    ids?: string[];
    isLocal?: boolean;
    oldParentId?: string;
    oldInputName?: string;
    newParentId?: string;
    newInputName?: string;
    newCoordinate?: {x: number; y: number};
    [key: string]: unknown;
}
