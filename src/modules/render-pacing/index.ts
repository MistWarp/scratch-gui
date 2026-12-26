export interface OutlinedTarget {
    readonly id?: string;
    readonly name?: string;
    readonly order?: number;
    readonly currentCostume?: number;
    readonly costumeCount?: number;
}

export interface TargetLists {
    readonly sprites?: Readonly<Record<string, OutlinedTarget | undefined>>;
    readonly stage?: OutlinedTarget;
}

export interface RenderPacer {
    allow: () => boolean;
    rendered: () => void;
    cancel: () => void;
}

const sameTarget = (before: OutlinedTarget | undefined, after: OutlinedTarget | undefined): boolean => (
    before === after || Boolean(before && after &&
        before.id === after.id &&
        before.name === after.name &&
        before.order === after.order &&
        before.currentCostume === after.currentCostume &&
        before.costumeCount === after.costumeCount)
);

const sameSprites = (before: TargetLists['sprites'], after: TargetLists['sprites']): boolean => {
    if (before === after) return true;
    if (!before || !after) return false;
    const ids = Object.keys(after);
    return ids.length === Object.keys(before).length && ids.every(id => sameTarget(before[id], after[id]));
};

export const onlyTargetDetailsChanged = <Props extends TargetLists>(before: Props, after: Props): boolean => {
    const names = Object.keys(after) as (keyof Props)[];
    return names.length === Object.keys(before).length &&
        names.every(name => name === 'sprites' || name === 'stage' || before[name] === after[name]) &&
        sameTarget(before.stage, after.stage) &&
        sameSprites(before.sprites, after.sprites);
};

export const createRenderPacer = (interval: number, render: () => void): RenderPacer => {
    let renderedAt = -Infinity;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cancel = (): void => {
        if (timer !== null) clearTimeout(timer);
        timer = null;
    };

    return {
        allow: () => {
            const wait = renderedAt + interval - Date.now();
            if (wait <= 0 || wait > interval) return true;
            timer ??= setTimeout(() => {
                timer = null;
                render();
            }, wait);
            return false;
        },
        rendered: () => {
            cancel();
            renderedAt = Date.now();
        },
        cancel
    };
};
