import {clearCodeHistory} from './code-history.js';

const sessions = new WeakMap();
const controllers = new WeakMap();

const configure = (controller, {getIdentity}) => controller.configure({getIdentity, live: true});

export const useTextController = (vm, controller) => {
    controllers.set(vm, controller);
    if (sessions.has(vm)) configure(controller, sessions.get(vm));
};

export const attachCodeMode = (vm, {getIdentity}) => {
    const session = sessions.get(vm) || {detach: null};
    session.getIdentity = getIdentity;
    sessions.set(vm, session);
    if (controllers.has(vm)) configure(controllers.get(vm), session);
    if (session.detach) return session.detach;
    const loaded = () => {
        if (controllers.has(vm)) controllers.get(vm).projectLoaded();
        clearCodeHistory();
    };
    vm.runtime.on('PROJECT_LOADED', loaded);
    session.detach = () => {
        vm.runtime.off('PROJECT_LOADED', loaded);
        sessions.delete(vm);
    };
    return session.detach;
};
