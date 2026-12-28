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
    let sessionValue: boolean | undefined;
    const get = (): boolean => {
        if (sessionValue !== undefined) return sessionValue;
        const stored = local.readString(key);
        if (stored === 'true' || stored === 'false') return stored === 'true';
        const legacyEnabled = readLegacyAddonSettings()[addonId]?.enabled;
        if (typeof legacyEnabled !== 'boolean') return enabledByDefault;
        local.writeBoolean(key, legacyEnabled);
        return legacyEnabled;
    };
    const set = (enabled: boolean): void => {
        sessionValue = local.writeBoolean(key, enabled) ? undefined : enabled;
        for (const listener of [...listeners]) listener(enabled);
    };
    const followSetting = (): void => {
        sessionValue = undefined;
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

export interface ListMoves {
    readonly canMoveToTop: boolean;
    readonly canMoveToBottom: boolean;
}

export const listMovesFor = (index: number, length: number): ListMoves => ({
    canMoveToTop: index > 0 && index < length,
    canMoveToBottom: index >= 0 && index < length - 1
});

export const squarePaintPicker = createRetiredAddonToggle({
    key: 'mw:2d-color-picker',
    addonId: '2d-color-picker',
    enabledByDefault: false
});
