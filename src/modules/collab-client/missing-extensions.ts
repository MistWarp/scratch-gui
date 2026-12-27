import {CORE_OPCODE_PREFIXES} from 'scratch-vm/src/extension-support/core-extensions';
import {textOf, type JsonRecord} from '../collab-document';
import type {EditorVm} from './vm-types';

export const NO_EXTENSION_URL = 'data:text/javascript,';

const CORE = new Set(CORE_OPCODE_PREFIXES);

const extensionOf = (opcode: string): string => (
    opcode.slice(0, Math.max(0, opcode.indexOf('_'))).replace(/[^\w-]/g, '-')
);

export const missingBuiltin = ({extensionManager: manager}: EditorVm, opcode: string): string | null => {
    const id = extensionOf(opcode);
    return id && !CORE.has(id) && manager.isBuiltinExtension(id) && !manager._loadedExtensions.has(id) ? id : null;
};

export const recordMissingExtension = (
    {extensionManager: manager}: EditorVm, opcode: string, isLoading: (id: string) => boolean,
    known: Map<string, JsonRecord>
): void => {
    const id = extensionOf(opcode);
    if (!id || CORE.has(id) || isLoading(id) || manager.isBuiltinExtension(id)) return;
    if (manager._loadedExtensions.has(id) || manager.isExtensionUnloaded(id)) return;
    manager.recordUnloadedExtension(id, textOf(known.get(id)?.url) ?? NO_EXTENSION_URL);
};
