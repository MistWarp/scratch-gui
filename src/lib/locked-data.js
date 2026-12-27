import {createProjectStorage} from '../community/embed-storage.js';
import {createFrameHost} from '../modules/frame-link';
import {PROJECT_DATA_LINK, isKeptInProject, isLayoutSetting} from '../modules/locked-editor';
import {createMemoryStorage} from '../modules/memory-storage';
import {answerPlayer, createProjectDataStore} from '../modules/project-data';
import {projectSession} from '../modules/project-session';
import {createStore, local} from '../modules/storage';
import {SAME_PROJECT, getRememberedPlatformProject} from './community/publish.js';
import log from './utils/log.js';

const ENTRIES_LIMIT = 250000;
const MOST_LAYOUT_CHANGES = 200;
const LASTING_SOURCE = /^(?:clone|link|project):/;
const PROJECT_CHANGED = 'mw:platform-project-changed';

const dataKey = vm => {
    const id = getRememberedPlatformProject();
    if (id) return String(id);
    const {openedFrom} = projectSession(vm);
    return openedFrom && LASTING_SOURCE.test(openedFrom) ? `from:${encodeURIComponent(openedFrom)}` : null;
};

const openSaved = key => ({
    entries: createProjectStorage(key, {limit: ENTRIES_LIMIT}),
    databases: createProjectDataStore(key)
});

const openUnsaved = () => {
    const memory = createMemoryStorage();
    const databases = new Map();
    return {
        entries: createProjectStorage('open', {limit: ENTRIES_LIMIT, store: createStore(() => memory)}),
        databases: {
            load: () => Promise.resolve([...databases.values()]),
            save: (name, database) => {
                if (database) databases.set(name, database);
                else databases.delete(name);
                return Promise.resolve('saved');
            }
        }
    };
};

const copyStores = async (from, to) => {
    for (const [name, value] of from.entries.read()) to.entries.set(name, value);
    for (const database of await from.databases.load()) await to.databases.save(database.name, database);
};

const unsavedStores = new WeakMap();

const unsavedOf = vm => {
    if (!unsavedStores.has(vm)) {
        unsavedStores.set(vm, null);
        vm.addLoadProjectInterceptor((input, options, next) => {
            if (!options?.mwSameProject) unsavedStores.set(vm, null);
            return next();
        });
    }
    if (!unsavedStores.get(vm)) unsavedStores.set(vm, openUnsaved());
    return unsavedStores.get(vm);
};

const isUserActive = () => (navigator.userActivation ? navigator.userActivation.isActive : true);

const keepProjectData = ({frame, vm}) => {
    let key = dataKey(vm);
    let stores = key ? openSaved(key) : unsavedOf(vm);
    let isOther = false;
    let layoutChanges = 0;

    const keepLayout = (name, value) => {
        if (!isUserActive() || layoutChanges >= MOST_LAYOUT_CHANGES || local.readString(name) === value) return;
        layoutChanges++;
        local.writeString(name, value);
    };

    const link = createFrameHost({
        frame,
        name: PROJECT_DATA_LINK,
        events: {
            set: ({key: name, value} = {}) => {
                if (typeof name !== 'string' || typeof value !== 'string') return;
                if (isLayoutSetting(name, value)) {
                    keepLayout(name, value);
                } else if (isKeptInProject(name) && !isOther && !stores.entries.set(name, value)) {
                    link.send('full', name);
                }
            },
            remove: ({key: name} = {}) => {
                if (typeof name === 'string' && isKeptInProject(name) && !isOther) stores.entries.remove(name);
            },
            clear: () => {
                if (!isOther) stores.entries.clear();
            },
            data: message => {
                if (isOther || typeof message !== 'object' || message === null) return;
                answerPlayer(stores.databases, message, answer => link.send('data', answer)).catch(log.error);
            }
        },
        handlers: {
            load: () => stores.entries.read()
        }
    });

    const followProject = ({detail}) => {
        const next = dataKey(vm);
        isOther = detail !== SAME_PROJECT && next !== key;
        if (isOther || next === key || !next) return;
        const previous = stores;
        key = next;
        stores = openSaved(key);
        copyStores(previous, stores).catch(error => log.error('Could not copy the data of this project', error));
    };
    const refresh = () => stores.entries.refresh();
    window.addEventListener(PROJECT_CHANGED, followProject);
    window.addEventListener('storage', refresh);
    return () => {
        window.removeEventListener(PROJECT_CHANGED, followProject);
        window.removeEventListener('storage', refresh);
        link.dispose();
    };
};

export {keepProjectData};
