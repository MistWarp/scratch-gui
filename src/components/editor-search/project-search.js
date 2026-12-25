import {getScratchBlocks} from '../../modules/blocks-registry';
import {createBlockTextReader, createProjectIndex, createShapeReader} from '../../modules/editor-search';

const REDEFINED_EVENTS = [
    'PROJECT_CHANGED',
    'PROJECT_LOADED',
    'EXTENSION_ADDED',
    'EXTENSION_REMOVED',
    'BLOCKSINFO_UPDATE'
];

const originalTargets = vm => vm.runtime.targets.filter(target => target.isOriginal);

const readTargets = vm => originalTargets(vm).map(target => ({
    id: target.id,
    name: target.sprite.name,
    isStage: target.isStage,
    blocks: target.blocks._blocks,
    variables: target.variables
}));

const createProjectSearch = vm => {
    const listeners = new Set();
    let index = null;
    let builtFor = null;
    let lastEditingTarget = null;

    const invalidate = () => {
        if (!index) return;
        index = null;
        for (const listener of [...listeners]) listener();
    };

    const handleWorkspaceUpdate = () => {
        const isSwitchingSprite = vm.editingTarget !== lastEditingTarget;
        lastEditingTarget = vm.editingTarget;
        if (!isSwitchingSprite) invalidate();
    };

    for (const event of REDEFINED_EVENTS) vm.on(event, invalidate);
    vm.on('workspaceUpdate', handleWorkspaceUpdate);

    return {
        getIndex: ({greenFlag, locale, theme}) => {
            const library = getScratchBlocks();
            if (!library) return null;
            const isCurrent = builtFor && builtFor.locale === locale && builtFor.theme === theme;
            if (!index || !isCurrent) {
                builtFor = {locale, theme};
                lastEditingTarget = vm.editingTarget;
                const reader = createBlockTextReader(createShapeReader(library, {greenFlag}));
                index = createProjectIndex(() => readTargets(vm), reader, {
                    isHat: opcode => vm.runtime.getIsHat(opcode)
                });
            }
            return index;
        },
        onChange: listener => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        }
    };
};

const searches = new WeakMap();

const getProjectSearch = vm => {
    if (!searches.has(vm)) searches.set(vm, createProjectSearch(vm));
    return searches.get(vm);
};

export {
    getProjectSearch,
    originalTargets
};
