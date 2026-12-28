import EventEmitter from 'events';
import React from 'react';
import {act} from 'react-dom/test-utils';
import {mountWithIntl} from '../../helpers/intl-helpers.jsx';

import {CostumeWaitComponent as CostumeWait} from '../../../src/containers/costume-wait.jsx';

const makeVm = waitingForCostumes => Object.assign(new EventEmitter(), {runtime: {waitingForCostumes}});

describe('CostumeWait', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const wait = (note, ms) => {
        act(() => {
            jest.advanceTimersByTime(ms);
        });
        note.update();
        return note.find('[role="status"]').exists();
    };
    const emit = (vm, waiting) => act(() => {
        vm.emit('WAITING_FOR_COSTUMES', waiting);
    });

    test('shows only while scripts keep waiting for costumes', () => {
        const vm = makeVm(false);
        const note = mountWithIntl(<CostumeWait vm={vm} />);
        expect(wait(note, 1000)).toBe(false);
        emit(vm, true);
        expect(wait(note, 200)).toBe(false);
        expect(wait(note, 200)).toBe(true);
        emit(vm, false);
        expect(wait(note, 0)).toBe(false);
    });

    test('a short wait shows nothing', () => {
        const vm = makeVm(false);
        const note = mountWithIntl(<CostumeWait vm={vm} />);
        emit(vm, true);
        emit(vm, false);
        expect(wait(note, 1000)).toBe(false);
    });

    test('shows a wait that began before it was mounted and stops listening when removed', () => {
        const vm = makeVm(true);
        const note = mountWithIntl(<CostumeWait vm={vm} />);
        expect(wait(note, 400)).toBe(true);
        note.unmount();
        expect(vm.listenerCount('WAITING_FOR_COSTUMES')).toBe(0);
    });
});
