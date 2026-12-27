import {createFrameHost} from '../modules/frame-link';
import {PROJECT_DATA_LINK, isKeptInProject, isLayoutSetting} from '../modules/locked-editor';
import {
    answerPlayer, createMemoryDataStore, createProjectDataStore, createProjectHome
} from '../modules/project-data';
import {projectSession} from '../modules/project-session';
import {local} from '../modules/storage';
import {getRememberedPlatformProject} from './community/publish.js';
import log from './utils/log.js';

const DATABASE = 'mw:editor-project-data';
const LINKS = {prefix: 'from:', limit: 200 * 1024 * 1024};
const MOST_LAYOUT_CHANGES = 200;
const LONGEST_ADDRESS = 4000;
const LASTING_SOURCE = /^(?:clone|link|project):(.+)$/s;
const PROJECT_CHANGED = 'mw:platform-project-changed';

const hasLogin = address => {
    try {
        const {password, username} = new URL(address);
        return Boolean(password || username);
    } catch {
        return false;
    }
};

const savedPlace = key => ({
    key,
    home: createProjectHome(createProjectDataStore(key, {
        database: DATABASE, shared: key.startsWith(LINKS.prefix) ? LINKS : null
    }))
});

const sourceKey = vm => {
    const {isReplacedByFile, openedFrom} = projectSession(vm);
    const [, address] = (!isReplacedByFile && openedFrom && LASTING_SOURCE.exec(openedFrom)) || [];
    if (!address || address.length > LONGEST_ADDRESS || hasLogin(address)) return null;
    return `${LINKS.prefix}${openedFrom}`;
};

const unsavedPlace = vm => {
    const session = projectSession(vm);
    session.unsavedData = session.unsavedData || {key: null, home: createProjectHome(createMemoryDataStore())};
    return session.unsavedData;
};

const placeOf = vm => {
    const id = projectSession(vm).isReplacedByFile ? null : getRememberedPlatformProject();
    const key = id ? `project:${id}` : sourceKey(vm);
    return key ? savedPlace(key) : unsavedPlace(vm);
};

const placeBefore = (vm, previousId) => {
    const key = previousId ? `project:${previousId}` : sourceKey(vm);
    const {unsavedData} = projectSession(vm);
    return place => (key ? place.key === key : place === unsavedData);
};

const isUserActive = () => (navigator.userActivation ? navigator.userActivation.isActive : true);

const createKeeper = vm => {
    const now = {place: null, cameFrom: null};
    let queue = Promise.resolve();

    const inTurn = run => {
        const result = queue.then(run);
        queue = result.catch(error => log.error('Could not keep the data of this project', error));
        return result;
    };

    const moveData = async next => {
        const {cameFrom, place: previous} = now;
        await previous.home.settled();
        await next.home.copyFrom(previous.home);
        Object.assign(now, {place: next, cameFrom: previous});
        if (cameFrom && cameFrom.key === next.key) await previous.home.clear();
    };

    window.addEventListener(PROJECT_CHANGED, ({detail}) => {
        if (!detail) return;
        const isBefore = placeBefore(vm, detail.previousId);
        const next = placeOf(vm);
        inTurn(() => (
            now.place && isBefore(now.place) && next.key !== now.place.key ? moveData(next) : null
        ));
    });

    return {
        inTurn: run => inTurn(() => run(now.place.home)),
        open: () => {
            const next = placeOf(vm);
            inTurn(async () => {
                if (now.place) await now.place.home.settled();
                Object.assign(now, {place: next, cameFrom: null});
            });
        }
    };
};

const keepers = new WeakMap();

const keeperOf = vm => {
    if (!keepers.has(vm)) keepers.set(vm, createKeeper(vm));
    return keepers.get(vm);
};

const keepProjectData = ({frame, vm}) => {
    const keeper = keeperOf(vm);
    let layoutChanges = 0;
    keeper.open();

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
                } else if (isKeptInProject(name)) {
                    keeper.inTurn(async home => {
                        if (!await home.setEntry(name, value)) link.send('full', name);
                    });
                }
            },
            remove: ({key: name} = {}) => {
                if (typeof name === 'string' && isKeptInProject(name)) {
                    keeper.inTurn(home => home.removeEntry(name));
                }
            },
            clear: () => keeper.inTurn(home => home.clearEntries()),
            data: message => {
                if (typeof message !== 'object' || message === null) return;
                keeper.inTurn(home => answerPlayer(home.databases, message, answer => link.send('data', answer)));
            }
        },
        handlers: {
            load: () => keeper.inTurn(home => home.entries())
        }
    });
    return link.dispose;
};

export {keepProjectData};
