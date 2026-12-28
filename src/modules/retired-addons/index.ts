import {local, readLegacyAddonSettings} from '../storage';

export interface RetiredAddonToggleOptions {
    readonly key: string;
    readonly addonId: string;
    readonly enabledByDefault: boolean;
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
    enabledByDefault
}: RetiredAddonToggleOptions): RetiredAddonToggle => {
    const listeners = new Set<ToggleListener>();
    const get = (): boolean => {
        const stored = local.readString(key);
        if (stored === 'true' || stored === 'false') return stored === 'true';
        const legacyEnabled = readLegacyAddonSettings()[addonId]?.enabled;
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
