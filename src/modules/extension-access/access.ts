import {codeRunningExtension} from '../extension-trust';

export const PROJECT_CODE = 'builtin:patching';

export interface WithheldExtension {
    url: string;
    name: string | null;
    fromLink: boolean;
    isNew?: boolean;
    show?: boolean;
    source?: string;
}

export interface ExtensionAccess {
    beginProject: (keeps?: (extension: WithheldExtension) => boolean) => void;
    withhold: (extension: Partial<WithheldExtension> & {url: string}) => void;
    isWithheld: (url: string) => boolean;
    release: (url: string) => void;
    remind: () => void;
    withheld: () => readonly WithheldExtension[];
    subscribe: (listener: () => void) => () => void;
}

export const createExtensionAccess = (): ExtensionAccess => {
    let entries: readonly WithheldExtension[] = [];
    const listeners = new Set<() => void>();
    const update = (next: readonly WithheldExtension[]) => {
        if (next.length === entries.length && next.every((entry, index) => entry === entries[index])) return;
        entries = next;
        for (const listener of listeners) listener();
    };
    const isWithheld = (url: string) => entries.some(entry => entry.url === url);
    return {
        beginProject: (keeps = () => false) => {
            update(entries.filter(keeps));
        },
        withhold: ({url, name = null, fromLink = false, isNew, show, source}) => {
            const existing = entries.find(entry => entry.url === url);
            if (existing && (fromLink || !existing.fromLink)) {
                if (source && !existing.source) {
                    update(entries.map(entry => (entry === existing ? {...entry, source} : entry)));
                }
                return;
            }
            const added = {
                url, name, fromLink, ...(isNew && {isNew}), ...(show && {show}), ...(source && {source})
            };
            update([...entries.filter(entry => entry !== existing), added]);
        },
        isWithheld,
        release: url => {
            update(entries.filter(entry => entry.url !== url));
        },
        remind: () => {
            update(entries.map(entry => ({...entry})));
        },
        withheld: () => entries,
        subscribe: listener => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        }
    };
};

const accessByVm = new WeakMap<object, ExtensionAccess>();

export const extensionAccess = (vm: object): ExtensionAccess => {
    let access = accessByVm.get(vm);
    if (!access) {
        access = createExtensionAccess();
        accessByVm.set(vm, access);
    }
    return access;
};

interface CodeHost {
    extensionManager: {setProjectCodeAllowed: (allowed: boolean) => void};
}

export const chooseExtension = (
    vm: CodeHost, url: string, {live = false, canLock = false, isTrusted = true} = {}
): boolean => {
    const access = extensionAccess(vm);
    const isProjectCode = url === 'patching';
    const name = codeRunningExtension(url);
    if (canLock && (isProjectCode || name || !isTrusted)) {
        access.withhold({url: isProjectCode ? PROJECT_CODE : url, name, isNew: true});
        return false;
    }
    if (access.isWithheld(isProjectCode ? PROJECT_CODE : url)) {
        access.remind();
        return false;
    }
    if (isProjectCode && live) access.withhold({url: PROJECT_CODE});
    else if (isProjectCode) vm.extensionManager.setProjectCodeAllowed(true);
    return true;
};
