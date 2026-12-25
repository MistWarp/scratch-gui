import {isJumpToDefinitionClick, type BlockClickEvent} from '../jump-to-definition';

export interface PointerPosition {
    readonly x: number;
    readonly y: number;
}

export interface ClickedBlock {
    readonly id: string;
    readonly type: string;
    getSurroundParent: () => ClickedBlock | null;
}

interface Gesture {
    mostRecentEvent_?: (BlockClickEvent & {readonly clientX: number; readonly clientY: number}) | null;
    startBlock_?: ClickedBlock | null;
}

interface GesturePrototype {
    doBlockClick_: (this: Gesture) => unknown;
    doWorkspaceClick_: (this: Gesture) => unknown;
}

interface WorkspacePrototype {
    isDeleteArea: (this: unknown, event: {readonly clientX: number; readonly clientY: number}) => unknown;
}

export interface SearchGestureLibrary {
    readonly DELETE_AREA_TOOLBOX: unknown;
    readonly Gesture: {readonly prototype: GesturePrototype};
    readonly WorkspaceSvg: {readonly prototype: WorkspacePrototype};
}

const FINDABLE_BLOCKS = new Set([
    'procedures_definition',
    'procedures_call',
    'data_variable',
    'data_changevariableby',
    'data_setvariableto',
    'data_listcontents',
    'event_whenbroadcastreceived',
    'event_broadcastandwait',
    'event_broadcast'
]);

const replaceMethod = <Owner, Name extends keyof Owner>(
    owner: Owner, name: Name, replace: (original: Owner[Name]) => Pick<Owner, Name>
): (() => void) => {
    const original = owner[name];
    const replaced = replace(original)[name];
    owner[name] = replaced;
    return () => {
        if (owner[name] === replaced) owner[name] = original;
    };
};

export const onFindBlockClick = (
    library: SearchGestureLibrary,
    findBlock: (block: ClickedBlock) => void
): (() => void) => replaceMethod(library.Gesture.prototype, 'doBlockClick_', original => ({
    doBlockClick_ () {
        if (isJumpToDefinitionClick(this.mostRecentEvent_)) {
            for (let block = this.startBlock_ ?? null; block; block = block.getSurroundParent()) {
                if (FINDABLE_BLOCKS.has(block.type)) {
                    findBlock(block);
                    return undefined;
                }
            }
        }
        return original.call(this);
    }
}));

export const onWorkspacePickClick = (
    library: SearchGestureLibrary,
    openPicker: (position: PointerPosition) => void
): (() => void) => replaceMethod(library.Gesture.prototype, 'doWorkspaceClick_', original => ({
    doWorkspaceClick_ () {
        const event = this.mostRecentEvent_;
        if (event && isJumpToDefinitionClick(event)) openPicker({x: event.clientX, y: event.clientY});
        return original.call(this);
    }
}));

export const deleteBlocksDroppedOn = (
    library: SearchGestureLibrary,
    readArea: () => {left: number; right: number; top: number; bottom: number} | null
): (() => void) => replaceMethod(library.WorkspaceSvg.prototype, 'isDeleteArea', original => ({
    isDeleteArea (event) {
        const area = readArea();
        const isInside = area && event.clientX > area.left && event.clientX < area.right &&
            event.clientY > area.top && event.clientY < area.bottom;
        return isInside ? library.DELETE_AREA_TOOLBOX : original.call(this, event);
    }
}));
