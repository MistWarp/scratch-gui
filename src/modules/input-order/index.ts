import {local, readLegacyAddonSettings} from '../storage';

const key = 'mw:reorder-custom-inputs:InsertInputsAfter';

export const setInsertAfter = (value: boolean): void => {
    local.writeBoolean(key, value);
};

export const getInsertAfter = (): boolean => {
    const stored = local.readString(key);
    if (stored === 'true' || stored === 'false') return stored === 'true';
    const legacy = readLegacyAddonSettings()['reorder-custom-inputs'];
    if (typeof legacy?.InsertInputsAfter !== 'boolean') return false;
    const value = legacy.enabled !== false && legacy.InsertInputsAfter;
    setInsertAfter(value);
    return value;
};

interface Declaration {
    inputList: {name: string}[];
    argumentIds_: string[];
    argumentDefaults_: unknown[];
    onChangeFn: () => void;
    moveNumberedInputBefore: (from: number, before: number) => void;
    render: () => void;
}

export const trackDefaults = (root: Declaration): void => {
    const update = root.onChangeFn.bind(root);
    root.onChangeFn = () => {
        const defaults = new Map(root.argumentIds_.map((id, i) => [id, root.argumentDefaults_[i]]));
        update();
        root.argumentDefaults_ = root.argumentIds_.map(id => defaults.get(id) ?? '');
    };
};

export const moveInput = (root: Declaration, from: number, to: number): void => {
    if (from === to || !root.inputList[from] || !root.inputList[to]) return;
    root.moveNumberedInputBefore(from, to > from ? to + 1 : to);
    root.onChangeFn();
    root.render();
};
