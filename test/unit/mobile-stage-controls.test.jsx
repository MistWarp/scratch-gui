import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';

import MobileStageControls from '../../src/components/mobile-stage-controls/mobile-stage-controls.jsx';

const gamepadKeys = {
    directions: {up: 'w', down: 's', left: 'a', right: 'd'},
    actions: [' ', 'Enter', 'z', 'x']
};

describe('on-screen stage controls', () => {
    test('sends presses and releases through the given dispatcher', () => {
        const dispatchKey = jest.fn();
        const wrapper = mount(<MobileStageControls
            dispatchKey={dispatchKey}
            gamepadKeys={gamepadKeys}
        />);
        const up = wrapper.find('button[data-key="w"]');
        act(() => {
            up.simulate('pointerdown', {pointerId: 1});
        });
        act(() => {
            up.simulate('pointerup', {pointerId: 1});
        });
        expect(dispatchKey.mock.calls).toEqual([['w', true], ['w', false]]);
        wrapper.unmount();
    });

    test('releases held keys when it goes away', () => {
        const dispatchKey = jest.fn();
        const wrapper = mount(<MobileStageControls
            dispatchKey={dispatchKey}
            gamepadKeys={gamepadKeys}
        />);
        act(() => {
            wrapper.find('button[data-key=" "]').first()
                .simulate('pointerdown', {pointerId: 1});
        });
        wrapper.unmount();
        expect(dispatchKey.mock.calls).toEqual([[' ', true], [' ', false]]);
    });

    test('uses the latest dispatcher after a rerender', () => {
        const first = jest.fn();
        const second = jest.fn();
        const wrapper = mount(<MobileStageControls
            dispatchKey={first}
            gamepadKeys={gamepadKeys}
        />);
        wrapper.setProps({dispatchKey: second});
        act(() => {
            wrapper.find('button[data-key="d"]').simulate('pointerdown', {pointerId: 1});
        });
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledWith('d', true);
        wrapper.unmount();
    });
});
