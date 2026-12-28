import notes from './notes.json';

export const openUpdates = (): boolean => window.dispatchEvent(new Event('mw-open-updates'));
export const requestAddonReload = (): boolean => window.dispatchEvent(new Event('mw-addon-reload'));
export const recentReleases = (incoming: unknown): typeof notes => {
    if (!Array.isArray(incoming)) return notes;
    const releases = incoming.filter((item: unknown): item is typeof notes[number] =>
        typeof item === 'object' && item !== null && 'version' in item && typeof item.version === 'string' &&
        /^\d+\.\d+\.\d+$/.test(item.version) && 'changes' in item && Array.isArray(item.changes) &&
        item.changes.length > 0 && item.changes.every(change => typeof change === 'string')
    );
    return releases.length ? releases.slice(0, 6) : notes;
};
