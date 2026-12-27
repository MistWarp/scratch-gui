import {
    diffRecord, extensionOrder, plainCopy, RECORD_KINDS, sameValue, targetOrder, textOf, type Edit, type Json,
    type JsonRecord, type ProjectSnapshot, type ProjectState, type RecordKind, type TargetSnapshot, type TargetState,
    type Touched, type TouchedTarget
} from '../collab-document';
import {isEdit, reconcileEvent} from './block-events';
import {missingBuiltin, recordMissingExtension} from './missing-extensions';
import {decodeAsset, releaseSkins, restoreItem} from './vm-assets';
import {
    ASSET_KINDS, assetIds, assetList, captureTarget, editIds, engineState, liveRecords, loadedExtensions, ORDER_PROPS,
    originalTargets, readProp, SPRITE_PROPS, spriteFile, type AssetKind
} from './vm-state';
import type {BlockEvent, EditorVm, EngineCommand, EnginePatch, VmAssetItem, VmTarget} from './vm-types';
import type {WorkspaceView} from './workspace-view';

export const READ_ONLY_MESSAGE = 'You are watching this project and cannot edit it.';
const LOADING_MESSAGE = 'Wait for the live project to finish loading.';
const SWEEP_MS = 1000;
const CREATE_PATIENCE_MS = 20 * 1000;

const CODE_KINDS = ['blocks', 'variables', 'comments', 'frames'] as const;
type CodeKind = typeof CODE_KINDS[number];

const EVERY_TARGET = new Set(['shareBlocksToTarget', 'addSprite', 'duplicateSprite', 'renameSprite', 'renameCostume',
    'renameSound']);
const TARGET_LIST = new Set(['addSprite', 'duplicateSprite', 'deleteSprite', 'reorderTarget']);
const EXTENSIONS = new Set(['loadExtensionURL', 'removeExtension', 'reorderExtension']);

export interface BridgeSession {
    readonly replica: {readonly state: ProjectState};
    readonly assets: {
        download: (id: string) => Promise<Uint8Array>;
        provide: (id: string, bytes: Uint8Array) => void;
        release: (id: string) => void;
    };
    on: (name: 'changed', listener: (touched: Touched) => void) => () => void;
    submit: (edits: Edit[]) => Touched;
}

export interface BridgeOptions {
    vm: EditorVm;
    session: BridgeSession;
    view: WorkspaceView;
    isReadOnly: () => boolean;
    loadExtension: (id: string, record: JsonRecord) => Promise<boolean>;
    onExtensionRemoved?: (id: string) => void;
}

interface Dirty {
    code: boolean;
    sweep: boolean;
    assets: boolean;
    props: Set<string>;
    values: Set<string>;
}

const fromSnapshot = ({isStage, props, ...records}: TargetSnapshot): TargetState => {
    const maps = RECORD_KINDS.map(kind => [kind, new Map(Object.entries(records[kind]))]);
    return {...Object.fromEntries(maps) as Record<RecordKind, Map<string, JsonRecord>>, isStage, props};
};

const toTargetState = (target: VmTarget): TargetState => fromSnapshot(captureTarget(target));

const copyTarget = (target: TargetState): TargetState => {
    const maps = RECORD_KINDS.map(kind => [kind, new Map(target[kind])]);
    return {
        ...Object.fromEntries(maps) as Record<RecordKind, Map<string, JsonRecord>>,
        isStage: target.isStage,
        props: {...target.props}
    };
};

const itemKey = (targetId: string, kind: AssetKind, id: string, record: JsonRecord): string =>
    `${targetId}\n${kind}\n${id}\n${textOf(record.md5) ?? ''}`;

const keepSize = (target: VmTarget, size: Json | undefined): void => {
    if (typeof size !== 'number' || target.size === size) return;
    target.size = size;
    target.updateAllDrawableProperties?.();
};

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export class VmBridge {
    private readonly mirror = new Map<string, TargetState>();
    private readonly extensions = new Set<string>();
    private readonly refusedExtensions = new Set<string>();
    private readonly loadingExtensions = new Set<string>();
    private readonly dirty = new Map<string, Dirty>();
    private readonly deleted = new Set<string>();
    private readonly creating = new Set<string>();
    private readonly loaded = new Map<string, VmAssetItem | null>();
    private readonly loadingAssets = new Set<string>();
    private targetsDirty = false;
    private extensionOrderDirty = false;
    private suspended = true;
    private closed = false;
    private scheduled = false;
    private sweepTimer: ReturnType<typeof setInterval> | null = null;
    private sweepIndex = 0;
    private readonly stopListening: () => void;

    constructor (private readonly options: BridgeOptions) {
        this.stopListening = options.session.on('changed', touched => {
            if (this.suspended) return;
            this.flush();
            this.pull(touched);
        });
    }

    get isSuspended (): boolean {
        return this.suspended;
    }

    private takeOver (): void {
        const engine = this.options.vm.editingCommands;
        engine.deferRefresh = false;
        engine.handler = command => this.run(command);
        engine.captureEvent = event => this.capture(event);
    }

    suspend (): void {
        this.takeOver();
        this.suspended = true;
        this.options.vm.editingCommands.loadingSnapshot = true;
        if (this.sweepTimer !== null) clearInterval(this.sweepTimer);
        this.sweepTimer = null;
    }

    resume (captured?: ProjectSnapshot): void {
        const {vm} = this.options;
        this.takeOver();
        this.mirror.clear();
        this.extensions.clear();
        this.refusedExtensions.clear();
        this.dirty.clear();
        this.deleted.clear();
        this.loaded.clear();
        this.targetsDirty = false;
        vm.editingCommands.assignEditIds();
        if (captured && !this.options.isReadOnly()) {
            for (const [id, target] of Object.entries(captured.targets)) {
                this.mirror.set(id, fromSnapshot(target));
                if (this.vmTarget(id)) {
                    const dirty = this.marks(id);
                    dirty.code = true;
                    dirty.assets = true;
                    dirty.props = new Set(Object.keys(target.props));
                    dirty.values = new Set(Object.keys(target.variables));
                } else {
                    this.deleted.add(id);
                }
            }
            this.targetsDirty = true;
            for (const id of Object.keys(captured.extensions)) {
                if (!vm.extensionManager.isExtensionUnloaded(id)) this.extensions.add(id);
            }
        } else {
            for (const target of originalTargets(vm)) this.mirror.set(target.id, toTargetState(target));
            for (const id of loadedExtensions(vm).keys()) this.extensions.add(id);
        }
        for (const id of this.state.extensions.keys()) {
            if (vm.extensionManager.isExtensionUnloaded(id)) this.refusedExtensions.add(id);
        }
        this.suspended = false;
        vm.editingCommands.loadingSnapshot = false;
        if (captured) this.flush();
        this.pullEverything();
        for (const target of this.state.targets.values()) {
            for (const block of target.blocks.values()) this.noteExtension(block);
        }
        this.sweepTimer = setInterval(() => {
            this.sweep();
        }, SWEEP_MS);
    }

    finish (): void {
        if (!this.active) return;
        this.options.view.finishEvents();
        this.flush();
    }

    close (): void {
        if (this.closed) return;
        this.finish();
        this.closed = true;
        this.suspended = true;
        this.stopListening();
        if (this.sweepTimer !== null) clearInterval(this.sweepTimer);
        const engine = this.options.vm.editingCommands;
        engine.handler = null;
        engine.captureEvent = null;
        engine.loadingSnapshot = false;
        this.options.view.close();
    }

    private get state (): ProjectState {
        return this.options.session.replica.state;
    }

    private get active (): boolean {
        return !this.closed && !this.suspended;
    }

    private vmTarget (id: string): VmTarget | null {
        return this.options.vm.runtime.targets.find(target => target.isOriginal && target.id === id) ?? null;
    }

    private marks (id: string): Dirty {
        let entry = this.dirty.get(id);
        if (!entry) {
            entry = {code: false, sweep: false, assets: false, props: new Set(), values: new Set()};
            this.dirty.set(id, entry);
        }
        return entry;
    }

    private markCode (id: string): void {
        this.marks(id).code = true;
        this.schedule();
    }

    private markAllCode (): void {
        for (const {id} of originalTargets(this.options.vm)) this.markCode(id);
    }

    private schedule (): void {
        if (this.scheduled) return;
        this.scheduled = true;
        queueMicrotask(() => {
            this.scheduled = false;
            this.flush();
        });
    }

    private run (command: EngineCommand): Promise<unknown> {
        const {vm, isReadOnly} = this.options;
        if (isReadOnly()) return Promise.reject(new Error(READ_ONLY_MESSAGE));
        if (!this.active) return Promise.reject(new Error(LOADING_MESSAGE));
        const {method, args, targetId} = command;
        const target = targetId === null ? null : vm.runtime.getTargetById(targetId) ?? null;
        if (method === 'deleteSprite' && typeof args[0] === 'string') this.deleted.add(args[0]);
        let result: unknown;
        try {
            result = this.runNative(method, args, target);
        } catch (error) {
            result = Promise.reject(error instanceof Error ? error : new Error(String(error)));
        }
        const settled = Promise.resolve(result);
        if (method !== 'updateBitmap') this.markCommand(command);
        return settled.finally(() => {
            if (!this.active) return;
            this.markCommand(command);
            this.flush();
        });
    }

    private runNative (method: string, args: unknown[], target: VmTarget | null): unknown {
        const {vm} = this.options;
        const engine = vm.editingCommands;
        if (method === 'selectCostume') {
            target?.setCostume(Number(args[0]));
            vm.emitTargetsUpdate(true);
            return undefined;
        }
        if (EXTENSIONS.has(method)) return engine.extensions[method]?.(...args);
        const native = engine.originals[method];
        if (!native) throw new Error(`Unknown editing command ${method}`);
        if (method === 'postSpriteInfo' && target && target !== vm.editingTarget) {
            const result = native.apply(engine.context(target), args);
            vm.emitTargetsUpdate(true);
            return result;
        }
        return native.apply(vm, args);
    }

    private markCommand ({method, args, targetId}: EngineCommand): void {
        const {vm} = this.options;
        if (method === 'postSpriteInfo') {
            if (targetId === null) return;
            const {props} = this.marks(targetId);
            for (const key of Object.keys(args[0] ?? {})) if (SPRITE_PROPS.includes(key)) props.add(key);
        } else if (method === 'setVariableValue') {
            const [owner, variable] = args;
            if (typeof owner === 'string' && typeof variable === 'string') this.marks(owner).values.add(variable);
        } else if (method === 'reorderExtension') {
            this.extensionOrderDirty = true;
        } else if (!EXTENSIONS.has(method)) {
            if (TARGET_LIST.has(method)) this.targetsDirty = true;
            if (EVERY_TARGET.has(method)) this.markAllCode();
            if (method === 'renameSprite' && typeof args[0] === 'string') this.marks(args[0]).props.add('name');
            for (const {id} of originalTargets(vm)) this.marks(id).assets = true;
            const chosen = [targetId, ...args].filter(id => typeof id === 'string' && this.mirror.has(id)) as string[];
            for (const id of chosen) this.marks(id).props.add('currentCostume');
        }
        this.schedule();
    }

    private capture (event: BlockEvent): boolean {
        if (!isEdit(event) || !this.active) return false;
        const {vm, view, isReadOnly} = this.options;
        if (isReadOnly()) {
            vm.emit('EDIT_COMMAND_ERROR', new Error(READ_ONLY_MESSAGE));
            view.redrawEverything();
            return true;
        }
        const target = vm.editingTarget;
        if (!target) return true;
        if (event.type.startsWith('var_')) this.markAllCode();
        else this.markCode(target.id);
        const outcome = reconcileEvent(target.blocks, event);
        if (outcome === 'stale') {
            for (const id of [event.blockId, event.newParentId]) if (id) view.redraw(target.id, id);
        }
        return outcome !== 'native';
    }

    private sweep (): void {
        if (!this.active || this.options.isReadOnly() || document.hidden) return;
        const targets = originalTargets(this.options.vm);
        const target = targets[this.sweepIndex++ % Math.max(1, targets.length)];
        if (!target) return;
        this.marks(target.id).sweep = true;
        this.flush();
    }

    flush (): void {
        if (!this.active || this.options.isReadOnly()) {
            this.dirty.clear();
            return;
        }
        const edits: Edit[] = [];
        const uploads = new Map<string, Uint8Array>();
        if (this.targetsDirty) this.captureTargets(edits, uploads);
        this.captureExtensions(edits);
        const stage = this.options.vm.runtime.getTargetForStage() as VmTarget | undefined;
        if (stage) this.captureVariables(stage, edits, new Set(), true);
        const marks = Array.from(this.dirty);
        this.dirty.clear();
        if (marks.some(([, {assets}]) => assets)) this.options.vm.editingCommands.assignEditIds();
        for (const [id, dirty] of marks) {
            const target = this.vmTarget(id);
            if (target && this.mirror.has(id)) this.captureChanges(target, dirty, edits, uploads);
        }
        if (!edits.length) return;
        const touched = this.options.session.submit(edits);
        for (const [md5, bytes] of uploads) this.options.session.assets.provide(md5, bytes);
        this.pull(touched);
    }

    private captureTargets (edits: Edit[], uploads: Map<string, Uint8Array>): void {
        const {vm} = this.options;
        this.targetsDirty = false;
        const added = originalTargets(vm).filter(({id}) => (
            !this.mirror.has(id) && !this.state.targets.has(id) && !this.creating.has(id)
        ));
        this.giveNewEditIds(added);
        for (const target of added) {
            edits.push({k: 'target', t: target.id, v: captureTarget(target)});
            this.mirror.set(target.id, toTargetState(target));
            for (const kind of ASSET_KINDS) for (const item of target.sprite[kind]) this.upload(item, uploads);
        }
        for (const id of this.deleted) {
            if (this.vmTarget(id)) continue;
            this.deleted.delete(id);
            if (this.mirror.delete(id)) edits.push({k: 'target', t: id, v: null});
        }
        const shared = new Set([...this.state.targets.keys(), ...added.map(({id}) => id)]);
        const order = originalTargets(vm).filter(({id}) => shared.has(id))
            .map(({id}) => id);
        const known = targetOrder(this.state).filter(id => order.includes(id));
        if (!sameValue(order, known)) edits.push({k: 'layout', p: {order}});
    }

    private giveNewEditIds (added: VmTarget[]): void {
        const taken = new Set(Array.from(this.mirror.values(), ({costumes, sounds}) => (
            [...costumes.keys(), ...sounds.keys()]
        )).flat());
        for (const {sprite} of added) {
            for (const item of [...sprite.costumes, ...sprite.sounds]) {
                if (taken.has(item.mwEditId ?? '')) delete item.mwEditId;
            }
        }
        this.options.vm.editingCommands.assignEditIds();
    }

    private captureExtensions (edits: Edit[]): void {
        const live = loadedExtensions(this.options.vm);
        for (const [id, record] of live) {
            if (this.extensions.has(id) || this.loadingExtensions.has(id)) continue;
            this.extensions.add(id);
            this.refusedExtensions.delete(id);
            if (!this.state.extensions.has(id)) edits.push({k: 'extension', i: id, v: record});
        }
        for (const id of this.extensions) {
            if (live.has(id)) continue;
            this.extensions.delete(id);
            if (this.state.extensions.has(id)) edits.push({k: 'extension', i: id, v: null});
        }
        if (this.extensionOrderDirty) {
            this.extensionOrderDirty = false;
            edits.push({k: 'layout', p: {extensionOrder: Array.from(live.keys())}});
        }
    }

    private upload (item: VmAssetItem, uploads: Map<string, Uint8Array>): void {
        if (item.md5 && item.asset) uploads.set(item.md5, item.asset.data);
    }

    private captureChanges (
        target: VmTarget, {code, sweep, assets, props, values}: Dirty, edits: Edit[], uploads: Map<string, Uint8Array>
    ): void {
        const known = this.mirror.get(target.id);
        if (!known) return;
        if (code || values.size) this.captureVariables(target, edits, values, false);
        else if (sweep) this.captureVariables(target, edits, values, true);
        if (code || sweep) {
            for (const kind of ['blocks', 'comments', 'frames'] as const) {
                this.captureRecords(target, kind, known, edits);
            }
        }
        if (assets) {
            for (const kind of ASSET_KINDS) {
                const before = new Map(known[kind]);
                this.captureRecords(target, kind, known, edits);
                for (const item of target.sprite[kind]) {
                    if (before.get(item.mwEditId ?? '')?.md5 !== item.md5) this.upload(item, uploads);
                }
                const order = ORDER_PROPS[kind];
                if (!sameValue(editIds(target.sprite[kind]), known.props[order])) props.add(order);
            }
        }
        const changed: JsonRecord = {};
        for (const key of props) {
            const value = readProp(target, key);
            if (!sameValue(value, known.props[key])) changed[key] = value;
        }
        if (Object.keys(changed).length) {
            known.props = {...known.props, ...changed};
            edits.push({k: 'props', t: target.id, p: changed});
        }
    }

    private captureRecords (
        target: VmTarget, kind: Exclude<RecordKind, 'variables'>, known: TargetState, edits: Edit[]
    ): void {
        const live = liveRecords(target, kind);
        for (const [id, value] of Object.entries(live)) {
            this.captureRecord(target.id, kind, id, value, known, edits);
        }
        for (const [id, before] of Array.from(known[kind])) {
            if (id in live) continue;
            known[kind].delete(id);
            const edit = diffRecord(target.id, kind, id, before, undefined);
            if (edit) edits.push(edit);
        }
    }

    private captureRecord (
        targetId: string, kind: RecordKind, id: string, live: object, known: TargetState, edits: Edit[]
    ): void {
        const before = known[kind].get(id);
        if (before && sameValue(before, live)) return;
        const after = plainCopy(live) as JsonRecord;
        const edit = diffRecord(targetId, kind, id, before, after);
        if (!edit) return;
        known[kind].set(id, after);
        edits.push(edit);
    }

    private captureVariables (target: VmTarget, edits: Edit[], values: Set<string>, onlyKnown: boolean): void {
        const known = this.mirror.get(target.id);
        if (!known) return;
        const live = liveRecords(target, 'variables');
        for (const [id, variable] of Object.entries(live)) {
            const before = known.variables.get(id);
            if (!before && onlyKnown) continue;
            const record = before && !values.has(id) ? {...variable, value: before.value} : variable;
            this.captureRecord(target.id, 'variables', id, record, known, edits);
        }
        for (const id of Array.from(known.variables.keys())) {
            if (id in live) continue;
            known.variables.delete(id);
            edits.push({k: 'variables', t: target.id, i: id, v: null});
        }
    }

    private pullEverything (): void {
        const touched: Touched = {targets: new Map(), extensions: new Set(), layout: true};
        const whole = {
            ...Object.fromEntries(RECORD_KINDS.map(kind => [kind, new Set<string>()])), whole: true, props: new Set()
        } as unknown as TouchedTarget;
        for (const id of new Set([...this.mirror.keys(), ...this.state.targets.keys()])) touched.targets.set(id, whole);
        for (const id of new Set([...this.extensions, ...this.state.extensions.keys()])) touched.extensions.add(id);
        this.pull(touched);
    }

    private pull (touched: Touched): void {
        let changed = false;
        for (const id of touched.extensions) this.pullExtension(id);
        for (const [id, entry] of touched.targets) {
            const wanted = this.state.targets.get(id);
            const known = this.mirror.get(id);
            if (!wanted) {
                if (known) changed = this.removeTarget(id) || changed;
            } else if (known) {
                changed = this.pullTarget(id, wanted, known, entry) || changed;
            } else {
                void this.createTarget(id);
            }
        }
        if (touched.layout) changed = this.pullOrder() || changed;
        if (!changed) return;
        this.options.vm.emitTargetsUpdate(false);
        this.options.vm.runtime.emitProjectChanged();
    }

    private pullOrder (): boolean {
        const {vm} = this.options;
        const current = originalTargets(vm).map(({id}) => id);
        const wanted = targetOrder(this.state).filter(id => current.includes(id));
        const extra = current.filter(id => !wanted.includes(id));
        if (this.extensions.size) {
            const loaded = Array.from(loadedExtensions(vm).keys());
            const order = extensionOrder(this.state).filter(id => loaded.includes(id));
            const rest = loaded.filter(id => !order.includes(id));
            if (!sameValue(loaded, [...order, ...rest])) void vm.extensionManager.setExtensionOrder(order);
        }
        if (sameValue(current, [...wanted, ...extra])) return false;
        vm.editingCommands.reorder(wanted);
        return true;
    }

    private pullExtension (id: string): void {
        const {vm, view} = this.options;
        const record = this.state.extensions.get(id);
        const isLoaded = vm.extensionManager._loadedExtensions.has(id);
        if (!record) {
            this.refusedExtensions.delete(id);
            this.options.onExtensionRemoved?.(id);
            if (!isLoaded || !this.extensions.delete(id)) return;
            vm.editingCommands.extensions.removeExtension?.(id);
            view.redrawEverything();
            return;
        }
        if (!isLoaded) this.startExtension(id, record);
    }

    private startExtension (id: string, record: JsonRecord): void {
        if (this.loadingExtensions.has(id) || this.refusedExtensions.has(id)) return;
        const {vm, view, loadExtension} = this.options;
        const isListed = this.state.extensions.has(id);
        this.loadingExtensions.add(id);
        view.hold();
        const loading = loadExtension(id, record).catch(() => false);
        void loading.then(ok => {
            this.loadingExtensions.delete(id);
            if (!this.closed) {
                if (!ok || !vm.extensionManager._loadedExtensions.has(id)) this.refusedExtensions.add(id);
                else if (isListed) this.extensions.add(id);
                if (isListed && !this.state.extensions.has(id)) this.pullExtension(id);
                view.redrawEverything();
            }
            view.release();
        });
    }

    private removeTarget (id: string): boolean {
        const {vm, view} = this.options;
        const target = this.vmTarget(id);
        if (target?.isStage) return false;
        this.mirror.delete(id);
        if (!target) return false;
        view.finishEvents();
        const wasEditing = vm.editingTarget === target;
        const next = wasEditing ? originalTargets(vm).find(item => item !== target && !item.isStage) : null;
        vm.editingCommands.originals.deleteSprite?.call(vm.editingCommands.context(target), id);
        if (wasEditing) {
            vm.editingTarget = next ?? vm.runtime.getTargetForStage();
            vm.runtime.setEditingTarget(vm.editingTarget);
            view.redrawEverything();
        }
        return true;
    }

    private pullTarget (id: string, wanted: TargetState, known: TargetState, touched: TouchedTarget): boolean {
        const {vm} = this.options;
        const target = this.vmTarget(id);
        if (!target) return false;
        const patch: EnginePatch = {};
        for (const kind of CODE_KINDS) {
            const ids = touched.whole ? new Set([...wanted[kind].keys(), ...known[kind].keys()]) : touched[kind];
            const changes = this.pullRecords(target, kind, ids, wanted, known);
            if (changes) patch[kind] = changes;
        }
        const props: JsonRecord = {};
        for (const key of ['name', ...SPRITE_PROPS]) {
            const value = wanted.props[key];
            if (value === undefined || sameValue(value, known.props[key])) continue;
            known.props = {...known.props, [key]: value};
            if (key === 'name') patch.name = textOf(value) ?? '';
            else props[key] = value;
        }
        if (Object.keys(props).length) patch.props = props;
        const changed = Object.keys(patch).length > 0;
        if (changed) {
            void vm.editingCommands.applyState(target, patch, () => null).catch((error: unknown) => {
                console.error('A live change could not be applied', error);
            });
            keepSize(target, props.size);
        }
        return this.pullAssets(id) || changed;
    }

    private pullRecords (
        target: VmTarget, kind: CodeKind, ids: Iterable<string>, wanted: TargetState, known: TargetState
    ): Record<string, JsonRecord | null> | null {
        const {view} = this.options;
        const changes: Record<string, JsonRecord | null> = {};
        for (const id of ids) {
            const before = known[kind].get(id);
            const after = wanted[kind].get(id);
            if (before === after) continue;
            if (after) known[kind].set(id, after);
            else known[kind].delete(id);
            if (before && after && sameValue(before, after)) continue;
            if (kind === 'blocks') {
                view.blockChanged(target.id, id, before, after);
                this.noteExtension(after);
            } else if (kind === 'comments') view.commentChanged(target.id, id, before, after);
            else if (this.isDrawn(target, kind, before, after)) view.redrawEverything();
            if (kind === 'variables') this.pullVariable(target, id, changes, before, after);
            else changes[id] = after ? plainCopy(after) as JsonRecord : null;
        }
        return Object.keys(changes).length ? changes : null;
    }

    private noteExtension (block?: JsonRecord): void {
        const opcode = textOf(block?.opcode);
        if (!opcode) return;
        const isLoading = (id: string): boolean => this.loadingExtensions.has(id);
        const builtin = missingBuiltin(this.options.vm, opcode);
        if (builtin && !this.state.extensions.has(builtin)) this.startExtension(builtin, {});
        recordMissingExtension(this.options.vm, opcode, isLoading, this.state.extensions);
    }

    private isDrawn (target: VmTarget, kind: CodeKind, before?: JsonRecord, after?: JsonRecord): boolean {
        if (kind === 'variables' && before && after) {
            if (sameValue({...before, value: null}, {...after, value: null})) return false;
            return target.isStage || this.options.vm.editingTarget === target;
        }
        return (kind === 'variables' && target.isStage) || this.options.vm.editingTarget === target;
    }

    private pullVariable (
        target: VmTarget, id: string, changes: Record<string, JsonRecord | null>,
        before?: JsonRecord, after?: JsonRecord
    ): void {
        if (!after) {
            target.deleteVariable(id);
            this.options.view.variableRemoved(id);
            return;
        }
        const live = target.variables[id];
        const record = plainCopy(after) as JsonRecord;
        const name = textOf(after.name) ?? '';
        if (live && live.name !== name) target.renameVariable(id, name);
        if (live && before && sameValue(before.value, after.value)) record.value = plainCopy(live.value);
        else if (live && '_monitorUpToDate' in live) live._monitorUpToDate = false;
        changes[id] = record;
    }

    private pullAssets (id: string): boolean {
        const wanted = this.state.targets.get(id);
        const known = this.mirror.get(id);
        const target = this.vmTarget(id);
        if (!wanted || !known || !target) return false;
        let changed = false;
        for (const kind of ASSET_KINDS) {
            const records = assetList(wanted, kind);
            const same = records.length === known[kind].size &&
                records.every((record, index) => {
                    const {mwEditId, ...rest} = record;
                    const before = known[kind].get(mwEditId);
                    return before && sameValue(before, rest) && target.sprite[kind][index]?.mwEditId === mwEditId;
                });
            if (!same) changed = this.installAssets(target, kind, records, known) || changed;
        }
        return this.pullCostume(target, wanted, known) || changed;
    }

    private pullCostume (target: VmTarget, wanted: TargetState, known: TargetState): boolean {
        const chosen = wanted.props.currentCostume ?? null;
        if (sameValue(chosen, known.props.currentCostume)) return false;
        const index = target.sprite.costumes.findIndex(({mwEditId}) => mwEditId === chosen);
        if (index === -1) return false;
        known.props = {...known.props, currentCostume: chosen};
        target.setCostume(index);
        return true;
    }

    private installAssets (
        target: VmTarget, kind: AssetKind, records: (JsonRecord & {mwEditId: string})[], known: TargetState
    ): boolean {
        const {vm} = this.options;
        const {sprite} = target;
        const previous = sprite[kind];
        const next: VmAssetItem[] = [];
        const installed = new Map<string, JsonRecord>();
        for (const record of records) {
            const {mwEditId: id, ...rest} = record;
            const existing = previous.find(item => item.mwEditId === id);
            const current = existing?.md5 === rest.md5;
            const key = itemKey(target.id, kind, id, rest);
            const item = current ? existing : this.loaded.get(key);
            if (item) {
                Object.assign(item, plainCopy(record));
                next.push(item);
                installed.set(id, rest);
                this.loaded.delete(key);
            } else {
                if (!this.loaded.has(key)) void this.loadItem(target.id, kind, id, rest);
                const before = known[kind].get(id);
                if (existing && before) {
                    next.push(existing);
                    installed.set(id, before);
                }
            }
        }
        if (kind === 'costumes' && !next.length) return false;
        const clones = vm.runtime.targets.filter(item => item.sprite === sprite);
        const shown = clones.map(clone => sprite.costumes[clone.currentCostume]?.mwEditId);
        sprite[kind] = next;
        known[kind] = installed;
        known.props = {...known.props, [ORDER_PROPS[kind]]: editIds(next)};
        if (kind === 'costumes') {
            clones.forEach((clone, index) => {
                const position = next.findIndex(({mwEditId}) => mwEditId === shown[index]);
                clone.setCostume(position === -1 ? Math.min(clone.currentCostume, next.length - 1) : position);
            });
            const lost = known.props.currentCostume ?? null;
            if (!next.some(({mwEditId}) => mwEditId === lost)) {
                known.props = {...known.props, currentCostume: readProp(target, 'currentCostume')};
            }
            releaseSkins(vm, previous.filter(item => !next.includes(item)));
        }
        return true;
    }

    private async loadItem (targetId: string, kind: AssetKind, id: string, record: JsonRecord): Promise<void> {
        const key = itemKey(targetId, kind, id, record);
        const md5 = textOf(record.md5);
        const target = this.vmTarget(targetId);
        if (!md5 || !target || this.loadingAssets.has(key)) return;
        this.loadingAssets.add(key);
        const {session, vm} = this.options;
        let item: VmAssetItem | null = null;
        try {
            const bytes = await session.assets.download(md5);
            item = await decodeAsset(vm, target, kind, {...record, mwEditId: id}, bytes);
        } catch (error) {
            if (this.closed) return;
            console.error(`The live asset ${md5} could not be loaded`, describe(error));
        } finally {
            this.loadingAssets.delete(key);
        }
        if (this.closed) return;
        const wanted = this.state.targets.get(targetId)?.[kind].get(id);
        if (textOf(wanted?.md5) !== md5) return;
        this.loaded.set(key, item);
        if (!this.active || !item) return;
        this.flush();
        if (this.pullAssets(targetId)) {
            session.assets.release(md5);
            vm.emitTargetsUpdate(false);
            vm.runtime.emitProjectChanged();
        }
    }

    private async createTarget (id: string): Promise<void> {
        if (this.creating.has(id)) return;
        this.creating.add(id);
        const {session, vm} = this.options;
        const files = new Map<string, Uint8Array>();
        const started = Date.now();
        const wanted = (): TargetState | undefined => (this.active ? this.state.targets.get(id) : undefined);
        try {
            for (let target = wanted(); target; target = wanted()) {
                const missing = assetIds(engineState(id, target)).filter(md5 => !files.has(md5));
                const late = Date.now() - started >= CREATE_PATIENCE_MS;
                const usable = Array.from(target.costumes.values()).some(({md5}) => files.has(textOf(md5) ?? ''));
                if (!missing.length || (late && usable)) {
                    await this.addTarget(id, target, files);
                    break;
                }
                await Promise.race([
                    Promise.all(missing.map(async md5 => files.set(md5, await session.assets.download(md5)))),
                    new Promise(resolve => {
                        setTimeout(resolve, late ? SWEEP_MS : CREATE_PATIENCE_MS);
                    })
                ]);
            }
        } catch (error) {
            if (!this.closed) {
                console.error('A sprite someone added could not be loaded', error);
                vm.emit('EDIT_COMMAND_ERROR', new Error(`A sprite could not be loaded: ${describe(error)}`));
            }
        } finally {
            this.creating.delete(id);
        }
        if (!this.active) return;
        this.flush();
        const touched: Touched = {targets: new Map(), extensions: new Set(), layout: true};
        if (this.mirror.has(id)) this.touchWhole(touched, id);
        this.pull(touched);
        for (const md5 of files.keys()) session.assets.release(md5);
    }

    private touchWhole (touched: Touched, id: string): void {
        const sets = Object.fromEntries(RECORD_KINDS.map(kind => [kind, new Set<string>()]));
        touched.targets.set(id, {...sets as Record<RecordKind, Set<string>>, whole: true, props: new Set()});
    }

    private async addTarget (id: string, wanted: TargetState, files: Map<string, Uint8Array>): Promise<void> {
        const {vm} = this.options;
        const mirror = copyTarget(wanted);
        for (const kind of ASSET_KINDS) {
            for (const [item, record] of wanted[kind]) {
                if (!files.has(textOf(record.md5) ?? '')) mirror[kind].delete(item);
            }
            mirror.props[ORDER_PROPS[kind]] = assetList(mirror, kind).map(({mwEditId}) => mwEditId as Json);
        }
        const state = engineState(id, mirror);
        const engine = vm.editingCommands;
        const zip = new vm.exports.JSZip();
        zip.file('sprite.json', JSON.stringify(spriteFile(state)));
        for (const md5 of assetIds(state)) zip.file(md5, files.get(md5) ?? new Uint8Array());
        const context = engine.context(null);
        context.installTargets = (targets, ...rest) => {
            for (const target of targets) if (target) target.id = id;
            return vm.installTargets.call(context, targets, ...rest);
        };
        await engine.originals.addSprite?.call(context, await zip.generateAsync({type: 'arraybuffer'}));
        const target = context.editingTarget;
        if (!target) throw new Error('The sprite was not created');
        for (const kind of ASSET_KINDS) {
            const items = target.sprite[kind];
            state[kind].forEach((record, index) => {
                const item = items[index];
                if (item) restoreItem(vm, item, record, files.get(textOf(record.md5) ?? '') ?? new Uint8Array());
            });
        }
        await engine.applyState(target, {...state, costumes: undefined, sounds: undefined}, () => null);
        keepSize(target, state.props.size);
        if (typeof wanted.props.volume === 'number') target.volume = wanted.props.volume;
        for (const block of wanted.blocks.values()) this.noteExtension(block);
        this.mirror.set(id, mirror);
    }
}
