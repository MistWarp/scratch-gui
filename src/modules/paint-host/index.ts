import {local, readLegacyAddonSettings} from '../storage';

let mounted: {scope: object} | undefined;
const waiting = new Set<(scope: object) => void>();

const notifyWaitingAddons = (): void => {
    if (!mounted) return;
    for (const resolve of waiting) resolve(mounted.scope);
    waiting.clear();
};

export const attachPaper = (scope: object): (() => void) => {
    const owner = {scope};
    mounted = owner;
    queueMicrotask(notifyWaitingAddons);
    return () => {
        if (mounted === owner) mounted = undefined;
    };
};

export const getPaper = (): Promise<object> => new Promise(resolve => {
    waiting.add(resolve);
    if (mounted) queueMicrotask(notifyWaitingAddons);
});

const key = 'mw:onion-skinning';
const listeners = new Set<() => void>();
const percent = (value: unknown, fallback: number): number =>
    (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100 ? value : fallback);
const tint = (value: unknown, fallback: string): string =>
    (typeof value === 'string' && /^#[\da-f]{6}([\da-f]{2})?$/i.test(value) ? value.slice(0, 7) : fallback);

const parse = (data: Record<string, unknown>) => ({
    default: data.default === true,
    previous: percent(data.previous, 1),
    next: percent(data.next, 0),
    opacity: percent(data.opacity, 25),
    opacityStep: percent(data.opacityStep, 10),
    layering: data.layering === 'behind' ? 'behind' : 'front',
    mode: data.mode === 'tint' ? 'tint' : 'merge',
    beforeTint: tint(data.beforeTint, '#ff0000'),
    afterTint: tint(data.afterTint, '#0000ff')
});

const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
type Options = ReturnType<typeof parse> & {enabled: boolean};
let current: Options | undefined;

const read = (): Options => {
    const saved = local.readJSON(key);
    const legacy = readLegacyAddonSettings()['onion-skinning'];
    const options = parse(record(saved) ? saved : {...legacy, default: legacy?.enabled !== false && legacy?.default});
    if (!record(saved) && legacy) local.writeJSON(key, options);
    return {...options, enabled: options.default};
};

export const getOnion = (): Options => (current ??= read());

export const setOnion = (patch: Partial<Options>): void => {
    const previous = getOnion();
    const options = parse({...previous, ...patch});
    current = {...options, enabled: patch.enabled ?? previous.enabled};
    if (Object.keys(patch).some(name => name !== 'enabled')) local.writeJSON(key, options);
    for (const notify of listeners) notify();
};

export const subscribeOnion = (notify: () => void): (() => void) => {
    listeners.add(notify);
    return () => {
        listeners.delete(notify);
    };
};

if (typeof window !== 'undefined') {
    window.addEventListener(`${key}-changed`, () => {
        if (!current) return;
        current = {...read(), enabled: current.enabled};
        for (const notify of listeners) notify();
    });
}

export const exportOnion = (): {enabled: boolean; settings: ReturnType<typeof parse>} => ({
    enabled: true,
    settings: parse(getOnion())
});
export const importOnion = (value: unknown): void => {
    if (!record(value) || !record(value.settings)) return;
    const settings = parse(value.settings);
    if (value.enabled === false) settings.default = false;
    setOnion({...settings, enabled: settings.default});
};
