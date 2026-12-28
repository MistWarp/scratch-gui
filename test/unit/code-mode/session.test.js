import {EventEmitter} from 'events';
import {attachCodeMode, useTextController} from '../../../src/lib/code-mode/session.js';

const makeController = () => ({configure: jest.fn(), projectLoaded: jest.fn()});
const makeVm = () => ({runtime: new EventEmitter()});
const getIdentity = () => 'project';

test('code mode that opens later gets the project identity and live changes', () => {
    const vm = makeVm();
    attachCodeMode(vm, {getIdentity});
    vm.runtime.emit('PROJECT_LOADED');
    const controller = makeController();
    useTextController(vm, controller);
    expect(controller.configure).toHaveBeenCalledWith({getIdentity, live: true});
    vm.runtime.emit('PROJECT_LOADED');
    expect(controller.projectLoaded).toHaveBeenCalledTimes(1);
});

test('attaching again reuses the open code editor', () => {
    const vm = makeVm();
    const controller = makeController();
    useTextController(vm, controller);
    expect(controller.configure).not.toHaveBeenCalled();
    const detach = attachCodeMode(vm, {getIdentity});
    expect(attachCodeMode(vm, {getIdentity})).toBe(detach);
    detach();
    vm.runtime.emit('PROJECT_LOADED');
    expect(controller.projectLoaded).not.toHaveBeenCalled();
    attachCodeMode(vm, {getIdentity});
    vm.runtime.emit('PROJECT_LOADED');
    expect(controller.projectLoaded).toHaveBeenCalledTimes(1);
});
