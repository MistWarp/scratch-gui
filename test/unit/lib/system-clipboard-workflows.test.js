import installSystemClipboardForBlocks from '../../../src/lib/mw/system-clipboard.js';

const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

const makeScratchBlocks = ({paste = jest.fn()} = {}) => ({
    copy_: jest.fn(),
    duplicate_: jest.fn(),
    onKeyDown_: jest.fn(),
    clipboardXml_: document.createElement('block'),
    clipboardSource_: null,
    Xml: {
        domToText: node => node.outerHTML,
        textToDom: text => new DOMParser().parseFromString(text, 'text/xml').documentElement
    },
    Events: {
        setGroup: jest.fn()
    },
    utils: {
        isTargetInput: () => false
    },
    mainWorkspace: {
        options: {readOnly: false},
        rendered: true,
        isVisible: () => true,
        isDragging: () => false,
        paste
    }
});

const pasteShortcut = {
    altKey: false,
    ctrlKey: true,
    metaKey: false,
    keyCode: 86
};

describe('system block clipboard failure handling', () => {
    beforeEach(() => {
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: {
                readText: jest.fn(),
                writeText: jest.fn(() => Promise.resolve())
            }
        });
    });

    test('always closes the Blockly event group when pasting throws', async () => {
        const paste = jest.fn(() => {
            throw new Error('paste failed');
        });
        const onImportError = jest.fn();
        const ScratchBlocks = makeScratchBlocks({paste});
        navigator.clipboard.readText.mockResolvedValue('ordinary clipboard text');

        installSystemClipboardForBlocks(ScratchBlocks, null, onImportError);
        ScratchBlocks.onKeyDown_(pasteShortcut);
        await flushPromises();

        expect(ScratchBlocks.Events.setGroup.mock.calls).toEqual([[true], [false]]);
        expect(paste).toHaveBeenCalledTimes(1);
        expect(onImportError).toHaveBeenCalledTimes(1);
    });

    test('does not paste blocks when a required extension cannot load', async () => {
        const onImportError = jest.fn();
        const ScratchBlocks = makeScratchBlocks();
        const meta = btoa(JSON.stringify({v: 1, ids: ['missing'], urls: {}}));
        navigator.clipboard.readText.mockResolvedValue(
            `<!--mistwarp-extensions-base64:${meta}--><block type="missing_do"></block>`
        );
        const vm = {
            runtime: {getTargetForStage: () => null},
            checkIncomingCode: jest.fn(() => Promise.reject(new Error('extension failed'))),
            extensionManager: {isExtensionLoaded: () => false, isBuiltinExtension: () => false}
        };

        installSystemClipboardForBlocks(ScratchBlocks, vm, onImportError);
        ScratchBlocks.onKeyDown_(pasteShortcut);
        await flushPromises();

        expect(ScratchBlocks.mainWorkspace.paste).not.toHaveBeenCalled();
        expect(onImportError).toHaveBeenCalledTimes(1);
    });

    test('blocks from outside the project are checked by what they contain, not by what they claim', async () => {
        const ScratchBlocks = makeScratchBlocks();
        const meta = btoa(JSON.stringify({v: 1, ids: [], urls: {}}));
        const text = `<!--mistwarp-extensions-base64:${meta}--><block type="event_x"><next>` +
            '<block type="mistsutils_patchcommand"></block></next></block>';
        navigator.clipboard.readText.mockResolvedValue(text);
        let stage = {};
        const vm = {
            runtime: {getTargetForStage: () => stage},
            checkIncomingCode: jest.fn(() => Promise.resolve()),
            extensionManager: {isExtensionLoaded: () => true, isBuiltinExtension: id => id === 'patching'}
        };
        installSystemClipboardForBlocks(ScratchBlocks, vm, jest.fn());
        const pasted = async () => {
            vm.checkIncomingCode.mockClear();
            ScratchBlocks.onKeyDown_(pasteShortcut);
            await flushPromises();
            return vm.checkIncomingCode.mock.calls[0][0];
        };
        expect(await pasted()).toContain('patching');

        ScratchBlocks.copy_();
        expect(await pasted()).not.toContain('patching');

        stage = {};
        expect(await pasted()).toContain('patching');
        expect(ScratchBlocks.mainWorkspace.paste).toHaveBeenCalledTimes(3);
    });
});
