export interface DrawnScript {
    readonly childBlocks_?: readonly DrawnScript[];
    readonly workspace?: {
        readonly intersectionObserver?: {uncull?: (script: DrawnScript) => void} | null;
    } | null;
}

export interface ContextMenuItem {
    callback?: (...args: unknown[]) => unknown;
}

export const drawOffscreenBlocks = (script: DrawnScript): void => {
    if (script.childBlocks_) script.workspace?.intersectionObserver?.uncull?.(script);
};

export const withWholeScripts = <Item extends ContextMenuItem>(
    items: readonly Item[],
    alreadyThere: readonly Item[],
    getScripts: () => readonly DrawnScript[]
): Item[] => items.map(item => {
        const {callback} = item;
        if (!callback || alreadyThere.includes(item)) return item;
        return {
            ...item,
            callback: (...args: unknown[]) => {
                getScripts().forEach(drawOffscreenBlocks);
                return callback(...args);
            }
        };
    });
