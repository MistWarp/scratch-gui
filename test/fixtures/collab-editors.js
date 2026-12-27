import VM from 'scratch-vm';
const Storage = require('@turbowarp/scratch-storage');
const Sprite = require('scratch-vm/src/sprites/sprite');
const RenderedTarget = require('scratch-vm/src/sprites/rendered-target');
const Renderer = require('./fake-renderer');

export const makeVM = () => {
    const vm = new VM();
    vm.attachStorage(new Storage());
    const renderer = new Renderer();
    renderer.destroyDrawable = () => {};
    renderer.destroySkin = () => {};
    renderer.updateSVGSkin = () => {};
    vm.attachRenderer(renderer);
    const asset = vm.runtime.storage.get(vm.runtime.storage.defaultAssetId.ImageVector);
    for (const [name, stage] of [['Stage', true], ['Sprite', false]]) {
        const sprite = new Sprite(null, vm.runtime);
        sprite.name = name;
        sprite.costumes = [{
            name: 'costume',
            asset,
            assetId: asset.assetId,
            bitmapResolution: 1,
            rotationCenterX: 0,
            rotationCenterY: 0,
            dataFormat: asset.dataFormat,
            md5: `${asset.assetId}.${asset.dataFormat}`,
            skinId: 1
        }];
        const target = new RenderedTarget(sprite, vm.runtime);
        target.isStage = stage;
        target.isOriginal = true;
        vm.runtime.addTarget(target);
    }
    vm.editingTarget = vm.runtime.targets[1];
    vm.runtime.setEditingTarget(vm.editingTarget);
    return vm;
};

export const wait = ms => new Promise(resolve => {
    setTimeout(resolve, ms);
});

export const until = async predicate => {
    for (let round = 0; round < 1500; round++) {
        if (predicate()) return;
        await wait(2);
    }
    throw new Error('Collaboration did not settle');
};

export const addBlock = (vm, id, opcode = 'motion_ifonedgebounce') => vm.blockListener({
    type: 'create',
    blockId: id,
    ids: [id],
    workspaceId: 'w',
    xml: {outerHTML: `<block type="${opcode}" id="${id}" x="10" y="10"></block>`}
});

export const assetServer = world => {
    const assets = new Map();
    return async (url, {method, body} = {}) => {
        const id = String(url).split('/')
            .pop();
        if (method === 'PUT') {
            const isNew = !assets.has(id);
            assets.set(id, body);
            if (isNew) world.room.assetStored(id);
            return {ok: true, status: 204};
        }
        const bytes = assets.get(id);
        if (!bytes) {
            world.room.assetMissing(id);
            return {ok: false, status: 404};
        }
        return {ok: true, status: 200, headers: new Map(), arrayBuffer: async () => bytes.slice().buffer};
    };
};
