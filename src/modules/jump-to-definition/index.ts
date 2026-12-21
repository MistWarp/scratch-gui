import {local, readLegacyAddonSettings} from '../storage';

const STORAGE_KEY = 'mw:jump-to-definition';
const LEGACY_ADDON_ID = 'jump-to-def';
const MIDDLE_BUTTON = 1;

export interface ProcedureCallBlock {
    readonly type: string;
    getSurroundParent: () => ProcedureCallBlock | null;
    getProcCode?: () => string | null | undefined;
}

export interface BlockClickEvent {
    readonly button?: number;
    readonly shiftKey?: boolean;
}

interface BlockClickGesture {
    mostRecentEvent_?: BlockClickEvent | null;
    startBlock_?: ProcedureCallBlock | null;
}

export interface BlockClickGesturePrototype {
    doBlockClick_: (this: BlockClickGesture) => unknown;
}

export interface JumpToDefinitionLibrary {
    Gesture: {prototype: BlockClickGesturePrototype};
}

export interface JumpToDefinitionOptions {
    findDefinition: (procCode: string) => string | null;
    showDefinition: (definitionId: string) => void;
}

export const getJumpToDefinition = (): boolean => {
    const stored = local.readString(STORAGE_KEY);
    if (stored !== null) return stored === 'true';
    const legacyEnabled = readLegacyAddonSettings()[LEGACY_ADDON_ID]?.enabled;
    if (typeof legacyEnabled !== 'boolean') return true;
    local.writeBoolean(STORAGE_KEY, legacyEnabled);
    return legacyEnabled;
};

export const setJumpToDefinition = (enabled: boolean): void => {
    local.writeBoolean(STORAGE_KEY, enabled);
};

export const isJumpToDefinitionClick = (event: BlockClickEvent | null | undefined): boolean => Boolean(
    event && (event.button === MIDDLE_BUTTON || event.shiftKey)
);

export const findProcedureDefinition = (
    clicked: ProcedureCallBlock | null | undefined,
    findDefinition: (procCode: string) => string | null
): string | null => {
    for (let block = clicked ?? null; block; block = block.getSurroundParent()) {
        if (block.type !== 'procedures_call' || !block.getProcCode) continue;
        const procCode = block.getProcCode();
        if (!procCode) continue;
        const definitionId = findDefinition(procCode);
        if (definitionId) return definitionId;
    }
    return null;
};

export const installJumpToDefinition = (
    library: JumpToDefinitionLibrary,
    {findDefinition, showDefinition}: JumpToDefinitionOptions
): (() => void) => {
    const prototype = library.Gesture.prototype;
    const originalDoBlockClick = prototype.doBlockClick_;
    const patched: BlockClickGesturePrototype = {
        doBlockClick_ () {
            if (isJumpToDefinitionClick(this.mostRecentEvent_) && getJumpToDefinition()) {
                const definitionId = findProcedureDefinition(this.startBlock_, findDefinition);
                if (definitionId) {
                    showDefinition(definitionId);
                    return undefined;
                }
            }
            return originalDoBlockClick.call(this);
        }
    };
    const doBlockClickWithJump = patched.doBlockClick_;
    prototype.doBlockClick_ = doBlockClickWithJump;
    return () => {
        if (prototype.doBlockClick_ === doBlockClickWithJump) {
            prototype.doBlockClick_ = originalDoBlockClick;
        }
    };
};
