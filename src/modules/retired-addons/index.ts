import {local, readLegacyAddonSettings} from '../storage';

export interface RetiredAddonToggleOptions {
    readonly key: string;
    readonly addonId: string;
    readonly enabledByDefault: boolean;
    readonly setting?: string;
}

export type ToggleListener = (enabled: boolean) => void;

export interface RetiredAddonToggle {
    readonly key: string;
    readonly addonId: string;
    get: () => boolean;
    set: (enabled: boolean) => void;
    subscribe: (listener: ToggleListener) => () => void;
}

export const createRetiredAddonToggle = ({
    key,
    addonId,
    enabledByDefault,
    setting = 'enabled'
}: RetiredAddonToggleOptions): RetiredAddonToggle => {
    const listeners = new Set<ToggleListener>();
    const get = (): boolean => {
        const stored = local.readString(key);
        if (stored === 'true' || stored === 'false') return stored === 'true';
        const legacyEnabled = readLegacyAddonSettings()[addonId]?.[setting];
        if (typeof legacyEnabled !== 'boolean') return enabledByDefault;
        local.writeBoolean(key, legacyEnabled);
        return legacyEnabled;
    };
    const set = (enabled: boolean): void => {
        local.writeBoolean(key, enabled);
        for (const listener of [...listeners]) listener(enabled);
    };
    const followSetting = (): void => {
        const enabled = get();
        for (const listener of [...listeners]) listener(enabled);
    };
    const subscribe = (listener: ToggleListener): (() => void) => {
        if (!listeners.size) window.addEventListener(`${key}-changed`, followSetting);
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
            if (!listeners.size) window.removeEventListener(`${key}-changed`, followSetting);
        };
    };
    return {key, addonId, get, set, subscribe};
};

export const moveToTopBottomToggle = createRetiredAddonToggle({
    key: 'mw:move-to-top-bottom',
    addonId: 'move-to-top-bottom',
    enabledByDefault: true
});

export interface ListMoves {
    readonly canMoveToTop: boolean;
    readonly canMoveToBottom: boolean;
}

export const listMovesFor = (index: number, length: number): ListMoves => ({
    canMoveToTop: index > 0 && index < length,
    canMoveToBottom: index >= 0 && index < length - 1
});

export const noScriptBumping = createRetiredAddonToggle({
    key: 'mw:no-script-bumping',
    addonId: 'no-script-bumping',
    enabledByDefault: false
});

interface BlockPrototype {
    bumpNeighbours_: () => void;
}

export const installScriptSpacing = (prototype: BlockPrototype): void => {
    const bump = prototype.bumpNeighbours_;
    let disabled = noScriptBumping.get();
    noScriptBumping.subscribe(value => {
        disabled = value;
    });
    prototype.bumpNeighbours_ = function (this: BlockPrototype): void {
        if (!disabled) bump.call(this);
    };
};

export const straightenComments = createRetiredAddonToggle({
    key: 'mw:tw-straighten-comments',
    addonId: 'tw-straighten-comments',
    enabledByDefault: false
});

interface CommentDrag {
    draggingBubble_: {comment?: {iconXY_: {y: number}}};
    startXY_: {y: number};
    workspace_: {scale: number; isMutator?: boolean; options?: {parentWorkspace?: {scale: number}}};
    endBubbleDrag: (event: unknown, delta: {y: number}) => void;
}

export const installCommentAlignment = (prototype: CommentDrag, barHeight: number): void => {
    const finish = prototype.endBubbleDrag;
    prototype.endBubbleDrag = function (this: CommentDrag, event, delta) {
        const comment = this.draggingBubble_.comment;
        if (comment && straightenComments.get()) {
            const workspace = this.workspace_;
            const parentScale = workspace.isMutator ? workspace.options?.parentWorkspace?.scale ?? 1 : 1;
            delta.y = (comment.iconXY_.y - (barHeight / 2) - this.startXY_.y) * workspace.scale * parentScale;
        }
        finish.call(this, event, delta);
    };
};

export const hideNewVariables = createRetiredAddonToggle({
    key: 'mw:hide-new-variables',
    addonId: 'hide-new-variables',
    enabledByDefault: false
});

interface VariableFlyout {
    setCheckboxState?: (id: string, checked: boolean) => void;
}

interface VariableWorkspace extends VariableFlyout {
    isFlyout?: boolean;
    getFlyout: () => VariableFlyout | null;
}

type VariableCallback = (id: string | null) => void;

interface Variables {
    createVariable: (workspace: VariableWorkspace, callback?: VariableCallback, type?: string) => void;
}

export const installVariableVisibility = (variables: Variables): void => {
    const create = variables.createVariable;
    variables.createVariable = function (this: Variables, workspace, callback, type) {
        const hide = (id: string | null): void => {
            if (id) {
                const flyout = workspace.isFlyout ? workspace : workspace.getFlyout();
                flyout?.setCheckboxState?.(id, false);
            }
            callback?.(id);
        };
        create.call(this, workspace, hideNewVariables.get() ? hide : callback, type);
    };
};

export const scriptSnap = createRetiredAddonToggle({
    key: 'mw:script-snap',
    addonId: 'script-snap',
    enabledByDefault: false
});

const gridKey = 'mw:script-snap:grid';
const gridEvent = `${gridKey}-changed`;
const validSpacing = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

export const getGridSpacing = (): number => {
    const stored = Number(local.readString(gridKey));
    if (validSpacing(stored)) return stored;
    const legacy = readLegacyAddonSettings()[scriptSnap.addonId]?.grid;
    if (!validSpacing(legacy)) return 40;
    local.writeString(gridKey, String(legacy));
    return legacy;
};

export const setGridSpacing = (value: number): void => {
    if (validSpacing(value)) local.writeString(gridKey, String(value));
    window.dispatchEvent(new Event(gridEvent));
};

export const subscribeGridSpacing = (listener: () => void): (() => void) => {
    window.addEventListener(gridEvent, listener);
    return () => {
        window.removeEventListener(gridEvent, listener);
    };
};

interface GridWorkspace {
    scale: number;
    grid_?: {
        spacing_: number;
        snapToGrid_: boolean;
        update: (scale: number) => void;
    } | null;
}

export const attachScriptGrid = (workspace: GridWorkspace): (() => void) => {
    const grid = workspace.grid_;
    if (!grid) return () => undefined;
    const {spacing_, snapToGrid_} = grid;
    const apply = (enabled: boolean): void => {
        grid.snapToGrid_ = enabled || snapToGrid_;
        grid.spacing_ = enabled ? getGridSpacing() : spacing_;
        grid.update(workspace.scale);
    };
    if (scriptSnap.get()) apply(true);
    const stopToggle = scriptSnap.subscribe(apply);
    const stopSpacing = subscribeGridSpacing(() => {
        if (scriptSnap.get()) apply(true);
    });
    return () => {
        stopToggle();
        stopSpacing();
    };
};

export const pasteInPlace = createRetiredAddonToggle({
    key: 'mw:disable-paste-offset',
    addonId: 'disable-paste-offset',
    enabledByDefault: false
});

interface PaintStore {
    getState: () => {scratchPaint?: {clipboard?: {pasteOffset: number}}};
    subscribe: (listener: () => void) => () => void;
    dispatch: (action: {type: string}) => unknown;
}

export const followPastePosition = (store: PaintStore): (() => void) => {
    const clear = (): void => {
        if (store.getState().scratchPaint?.clipboard?.pasteOffset) {
            store.dispatch({type: 'scratch-paint/clipboard/CLEAR_PASTE_OFFSET'});
        }
    };
    let unsubscribe: (() => void) | undefined;
    const change = (enabled: boolean): void => {
        unsubscribe?.();
        unsubscribe = undefined;
        clear();
        if (enabled) {
            unsubscribe = store.subscribe(clear);
        } else if (store.getState().scratchPaint?.clipboard) {
            store.dispatch({type: 'scratch-paint/clipboard/INCREMENT_PASTE_OFFSET'});
        }
    };
    if (pasteInPlace.get()) change(true);
    const stop = pasteInPlace.subscribe(change);
    return () => {
        stop();
        unsubscribe?.();
    };
};

export const moveSpriteToFront = createRetiredAddonToggle({
    key: 'mw:move-to-top-layer',
    addonId: 'move-to-top-layer',
    enabledByDefault: false
});

export const mergeOperators = createRetiredAddonToggle({
    key: 'mw:merge-operators',
    addonId: 'merge-operators',
    enabledByDefault: false
});

export const autoExtensions = createRetiredAddonToggle({
    key: 'mw:load-extensions',
    addonId: 'load-extensions',
    enabledByDefault: false
});

const extensionPreference = (setting: string, enabledByDefault: boolean): RetiredAddonToggle =>
    createRetiredAddonToggle({
        key: `mw:load-extensions:${setting}`,
        addonId: autoExtensions.addonId,
        setting,
        enabledByDefault
    });

export const extensionChoices = {
    music: extensionPreference('music', true),
    pen: extensionPreference('pen', true),
    text2speech: extensionPreference('text2speech', false),
    translate: extensionPreference('translate', false)
};

interface BuiltinExtensions {
    isExtensionLoaded: (id: string) => boolean;
    loadExtensionIdSync: (id: string) => void;
}

const initializedManagers = new WeakSet<BuiltinExtensions>();

export const loadPreferredExtensions = (manager: BuiltinExtensions): void => {
    if (initializedManagers.has(manager)) return;
    initializedManagers.add(manager);
    if (!autoExtensions.get()) return;
    for (const [id, preference] of Object.entries(extensionChoices)) {
        if (preference.get() && !manager.isExtensionLoaded(id)) manager.loadExtensionIdSync(id);
    }
};
