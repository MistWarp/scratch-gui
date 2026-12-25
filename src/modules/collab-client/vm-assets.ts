import {plainCopy, recordOf, textOf, type JsonRecord} from '../collab-document';
import type {AssetKind} from './vm-state';
import type {EditorVm, VmAsset, VmAssetItem, VmTarget} from './vm-types';

const IMAGE_FORMATS = new Set(['png', 'jpg', 'jpeg', 'bmp', 'gif', 'webp']);

export const createAsset = (vm: EditorVm, md5: string, bytes: Uint8Array): VmAsset => {
    const {storage} = vm.runtime;
    const [id = '', format = ''] = md5.split('.');
    let type = storage.AssetType.Sound;
    if (format === 'svg') type = storage.AssetType.ImageVector;
    else if (IMAGE_FORMATS.has(format)) type = storage.AssetType.ImageBitmap;
    return storage.createAsset(type, format, bytes, id, false);
};

export const restoreItem = (vm: EditorVm, item: VmAssetItem, record: JsonRecord, bytes: Uint8Array): void => {
    Object.assign(item, plainCopy(record), {asset: createAsset(vm, textOf(record.md5) ?? '', bytes)});
    delete item.broken;
};

export const decodeAsset = async (
    vm: EditorVm, target: VmTarget, kind: AssetKind, record: JsonRecord, bytes: Uint8Array
): Promise<VmAssetItem> => {
    const md5 = textOf(record.md5) ?? '';
    const item: VmAssetItem = {...recordOf(plainCopy(record)), asset: createAsset(vm, md5, bytes)};
    const nothing = (): void => undefined;
    const holder = {
        sprite: {soundBank: target.sprite.soundBank},
        getCostumes: () => [],
        setCostume: nothing,
        addCostume: nothing,
        addSound: nothing
    };
    const engine = vm.editingCommands;
    const context = engine.context(holder);
    if (kind === 'costumes') await engine.originals.addCostume?.call(context, md5, item);
    else await engine.originals.addSound?.call(context, item);
    restoreItem(vm, item, record, bytes);
    return item;
};

export const localAsset = (vm: EditorVm, md5: string): Uint8Array | null => {
    for (const {sprite} of vm.runtime.targets) {
        for (const item of [...sprite.costumes, ...sprite.sounds]) {
            if (item.md5 === md5 && item.asset) return item.asset.data;
        }
    }
    return null;
};

export const releaseSkins = (vm: EditorVm, replaced: VmAssetItem[]): void => {
    const used = new Set(vm.runtime.targets.flatMap(({sprite}) => sprite.costumes.map(({skinId}) => skinId)));
    for (const {skinId} of replaced) {
        if (typeof skinId === 'number' && !used.has(skinId)) vm.runtime.renderer?.destroySkin(skinId);
    }
};
