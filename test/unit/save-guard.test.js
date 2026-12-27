import {EventEmitter} from 'events';
import {lockedEditor} from '../../src/lib/locked-editor.js';
import {guardSavedCallback} from '../../src/lib/mw/save-guard.js';

const makeVM = () => Object.assign(new EventEmitter(), {addLoadProjectInterceptor: jest.fn()});

test('a change during a save keeps the project unsaved', () => {
    const vm = makeVM();
    const onSaved = jest.fn();
    const done = guardSavedCallback(vm, onSaved);
    vm.emit('PROJECT_CHANGED');
    done();
    expect(onSaved).not.toHaveBeenCalled();
});

test('changes read into a locked project\'s copy count as saved, later ones do not', () => {
    const vm = makeVM();
    const editor = lockedEditor(vm);
    let refreshed;
    editor.getState = () => ({phase: 'open'});
    editor.onRefreshed = jest.fn(listener => {
        refreshed = listener;
        return jest.fn();
    });
    const onSaved = jest.fn();
    const done = guardSavedCallback(vm, onSaved);
    vm.emit('PROJECT_CHANGED');
    refreshed();
    done();
    expect(onSaved).toHaveBeenCalledTimes(1);
    vm.emit('PROJECT_CHANGED');
    done();
    expect(onSaved).toHaveBeenCalledTimes(1);
});

test('saving the backup does not mark work in an unresponsive editor as saved', () => {
    const vm = makeVM();
    const editor = lockedEditor(vm);
    const onSaved = jest.fn();
    const done = guardSavedCallback(vm, onSaved);
    editor.backupsSaved = () => 1;
    done();
    expect(onSaved).not.toHaveBeenCalled();
});
