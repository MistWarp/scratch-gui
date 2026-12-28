import {local as localStore} from '../../modules/storage';

const USERNAME_OVERRIDE_KEY = 'tw:username-override';
const DIRTY_KEY = 'tw:settings-dirty';
const NEW_THEMES_KEY = 'tw:custom-themes-new';

const MENU_BAR_PARTS = ['order', 'hidden', 'accent', 'text', 'compactSave', 'features'];
const SECTIONS = [
    'theme',
    'customThemes',
    'rotur',
    'menuBar',
    'notificationPreferences',
    'username',
    ...MENU_BAR_PARTS.map(part => `menuBar.${part}`)
];
const ALL = 'all';

let stampCount = 0;
const newStamp = () => `${Date.now().toString(36)}.${Math.random().toString(36)
    .slice(2)}.${stampCount++}`;

let generation = 0;
let pushTimer = null;

const syncGeneration = () => generation;

const cancelPush = () => {
    clearTimeout(pushTimer);
    pushTimer = null;
};

const pushAfter = (delay, push) => {
    cancelPush();
    pushTimer = setTimeout(() => {
        pushTimer = null;
        push();
    }, delay);
};

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const readDirty = () => {
    const raw = localStore.readString(DIRTY_KEY);
    if (raw === null) return {};
    let parsed = null;
    try {
        parsed = JSON.parse(raw);
    } catch (_) {
        parsed = null;
    }
    if (!isObject(parsed)) return {[ALL]: raw};
    const dirty = {};
    for (const key of Object.keys(parsed)) {
        if (key === ALL || SECTIONS.includes(key)) dirty[key] = String(parsed[key]);
    }
    return dirty;
};

const writeDirty = dirty => {
    if (Object.keys(dirty).length) localStore.writeJSON(DIRTY_KEY, dirty);
    else localStore.remove(DIRTY_KEY);
};

const markDirty = section => {
    const dirty = readDirty();
    dirty[SECTIONS.includes(section) ? section : ALL] = newStamp();
    writeDirty(dirty);
};

const writeNewThemes = uuids => {
    if (uuids.length) localStore.writeJSON(NEW_THEMES_KEY, uuids);
    else localStore.remove(NEW_THEMES_KEY);
};

const onRoturLogout = () => {
    generation += 1;
    cancelPush();
    writeDirty({});
    writeNewThemes([]);
    localStore.remove(USERNAME_OVERRIDE_KEY);
};

export {
    ALL,
    NEW_THEMES_KEY,
    USERNAME_OVERRIDE_KEY,
    markDirty,
    onRoturLogout,
    pushAfter,
    readDirty,
    syncGeneration,
    writeDirty,
    writeNewThemes
};
