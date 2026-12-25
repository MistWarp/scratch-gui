import getCostumeUrl from '../../lib/utils/get-costume-url';
import {searchable} from '../../modules/editor-search';
import {originalTargets} from './project-search.js';

const costumeImage = costume => {
    if (!costume || !costume.asset) return null;
    try {
        return getCostumeUrl(costume.asset);
    } catch (e) {
        return null;
    }
};

const currentCostume = target => target.getCostumes()[target.currentCostume] || target.getCostumes()[0] || null;

const getSprites = vm => originalTargets(vm).map(target => ({
    ...searchable(target.sprite.name),
    kind: 'sprite',
    targetId: target.id,
    isStage: target.isStage,
    getImage: () => costumeImage(currentCostume(target))
}));

const getAssets = (vm, kind) => originalTargets(vm).flatMap(target => (
    (kind === 'costume' ? target.getCostumes() : target.getSounds()).map((asset, index) => ({
        ...searchable(asset.name),
        kind,
        targetId: target.id,
        targetName: target.sprite.name,
        isStage: target.isStage,
        index,
        getImage: () => (kind === 'costume' ? costumeImage(asset) : null)
    }))
));

export {
    getAssets,
    getSprites
};
