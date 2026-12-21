import {beforeEach, describe, expect, jest, test} from '@jest/globals';
import {
    findProcedureDefinition,
    getJumpToDefinition,
    installJumpToDefinition,
    isJumpToDefinitionClick,
    setJumpToDefinition,
    type BlockClickEvent,
    type BlockClickGesturePrototype,
    type ProcedureCallBlock
} from '../../../src/modules/jump-to-definition';

const STORAGE_KEY = 'mw:jump-to-definition';
const LEGACY_KEY = 'tw:addons';

const block = (
    type: string,
    parent: ProcedureCallBlock | null = null,
    procCode?: string
): ProcedureCallBlock => ({
    type,
    getSurroundParent: () => parent,
    ...(procCode === undefined ? {} : {getProcCode: () => procCode})
});

const definitions = (entries: Record<string, string>) => (procCode: string): string | null =>
    entries[procCode] ?? null;

beforeEach(() => {
    localStorage.clear();
});

describe('jump to definition setting', () => {
    test('is on when nothing was ever stored', () => {
        expect(getJumpToDefinition()).toBe(true);
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    test('keeps the old addon turned off for people who disabled it', () => {
        localStorage.setItem(LEGACY_KEY, JSON.stringify({'_': 5, 'jump-to-def': {enabled: false}}));
        expect(getJumpToDefinition()).toBe(false);
        expect(localStorage.getItem(STORAGE_KEY)).toBe('false');
    });

    test('keeps the old addon turned on for people who enabled it', () => {
        localStorage.setItem(LEGACY_KEY, JSON.stringify({'_': 5, 'jump-to-def': {enabled: true}}));
        expect(getJumpToDefinition()).toBe(true);
        expect(localStorage.getItem(STORAGE_KEY)).toBe('true');
    });

    test('ignores other addons and unreadable addon settings', () => {
        localStorage.setItem(LEGACY_KEY, JSON.stringify({'editor-devtools': {enabled: false}}));
        expect(getJumpToDefinition()).toBe(true);
        localStorage.setItem(LEGACY_KEY, '{not json');
        expect(getJumpToDefinition()).toBe(true);
    });

    test('prefers the native setting over the old addon setting', () => {
        localStorage.setItem(LEGACY_KEY, JSON.stringify({'jump-to-def': {enabled: false}}));
        setJumpToDefinition(true);
        expect(getJumpToDefinition()).toBe(true);
        setJumpToDefinition(false);
        expect(getJumpToDefinition()).toBe(false);
    });
});

describe('isJumpToDefinitionClick', () => {
    test('accepts Shift+Click and middle-click only', () => {
        expect(isJumpToDefinitionClick({button: 0, shiftKey: true})).toBe(true);
        expect(isJumpToDefinitionClick({button: 1, shiftKey: false})).toBe(true);
        expect(isJumpToDefinitionClick({button: 0, shiftKey: false})).toBe(false);
        expect(isJumpToDefinitionClick({button: 2})).toBe(false);
        expect(isJumpToDefinitionClick(null)).toBe(false);
    });
});

describe('findProcedureDefinition', () => {
    test('finds the definition of the clicked custom block', () => {
        const call = block('procedures_call', null, 'jump %s');
        expect(findProcedureDefinition(call, definitions({'jump %s': 'def-1'}))).toBe('def-1');
    });

    test('walks out of reporters and C blocks to the nearest custom block', () => {
        const call = block('procedures_call', null, 'outer');
        const repeat = block('control_repeat', call);
        const reporter = block('operator_add', repeat);
        expect(findProcedureDefinition(reporter, definitions({outer: 'def-outer'}))).toBe('def-outer');
    });

    test('skips custom blocks whose definition is missing', () => {
        const outer = block('procedures_call', null, 'outer');
        const inner = block('procedures_call', outer, 'missing');
        expect(findProcedureDefinition(inner, definitions({outer: 'def-outer'}))).toBe('def-outer');
    });

    test('returns null for ordinary blocks and nothing clicked', () => {
        expect(findProcedureDefinition(block('motion_movesteps'), definitions({}))).toBeNull();
        expect(findProcedureDefinition(null, definitions({}))).toBeNull();
        expect(findProcedureDefinition(block('procedures_call', null, ''), definitions({'': 'x'}))).toBeNull();
    });
});

describe('installJumpToDefinition', () => {
    const makeLibrary = () => {
        const originalClick = jest.fn((): unknown => 'clicked');
        const prototype: BlockClickGesturePrototype = {doBlockClick_: originalClick};
        return {library: {Gesture: {prototype}}, prototype, originalClick};
    };

    const click = (
        prototype: BlockClickGesturePrototype,
        event: BlockClickEvent,
        startBlock: ProcedureCallBlock
    ): unknown => prototype.doBlockClick_.call({mostRecentEvent_: event, startBlock_: startBlock});

    test('shows the definition on Shift+Click instead of running the script', () => {
        const {library, prototype, originalClick} = makeLibrary();
        const showDefinition = jest.fn();
        installJumpToDefinition(library, {findDefinition: definitions({f: 'def-f'}), showDefinition});

        click(prototype, {button: 0, shiftKey: true}, block('procedures_call', null, 'f'));
        expect(showDefinition).toHaveBeenCalledWith('def-f');
        expect(originalClick).not.toHaveBeenCalled();
    });

    test('runs the normal click without a modifier, without a definition, or when turned off', () => {
        const {library, prototype, originalClick} = makeLibrary();
        const showDefinition = jest.fn();
        installJumpToDefinition(library, {findDefinition: definitions({f: 'def-f'}), showDefinition});

        expect(click(prototype, {button: 0}, block('procedures_call', null, 'f'))).toBe('clicked');
        click(prototype, {button: 1}, block('procedures_call', null, 'other'));
        setJumpToDefinition(false);
        click(prototype, {button: 1}, block('procedures_call', null, 'f'));

        expect(showDefinition).not.toHaveBeenCalled();
        expect(originalClick).toHaveBeenCalledTimes(3);
    });

    test('restores the original click handler when removed', () => {
        const {library, prototype, originalClick} = makeLibrary();
        const remove = installJumpToDefinition(library, {
            findDefinition: definitions({}),
            showDefinition: jest.fn()
        });
        expect(prototype.doBlockClick_).not.toBe(originalClick);
        remove();
        expect(prototype.doBlockClick_).toBe(originalClick);
    });

    test('leaves a later patch in place when removed', () => {
        const {library, prototype} = makeLibrary();
        const remove = installJumpToDefinition(library, {
            findDefinition: definitions({}),
            showDefinition: jest.fn()
        });
        const laterPatch = jest.fn();
        prototype.doBlockClick_ = laterPatch;
        remove();
        expect(prototype.doBlockClick_).toBe(laterPatch);
    });
});
