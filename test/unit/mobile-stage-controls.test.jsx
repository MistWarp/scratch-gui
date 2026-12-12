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

    test('forwards text and backspace typed on a phone keyboard', () => {
        const dispatchKey = jest.fn();
        const wrapper = mount(<MobileStageControls
            dispatchKey={dispatchKey}
            gamepadKeys={gamepadKeys}
        />);
        act(() => {
            wrapper.find('button[role="tab"]').at(1)
                .simulate('click');
        });
        wrapper.update();
        const field = wrapper.find('input').getDOMNode();
        const input = wrapper.find('input');
        input.simulate('focus');
        expect(field.value).toBe('\u200b');
        field.value = '\u200bHi';
        input.simulate('input');
        expect(field.value).toBe('\u200b');
        field.value = '';
        input.simulate('input');
        expect(dispatchKey.mock.calls).toEqual([
            ['h', true], ['h', false], ['i', true], ['i', false], ['Backspace', true], ['Backspace', false]
        ]);
        wrapper.unmount();
    });

    test('waits for an IME to commit before sending composed text', () => {
        const dispatchKey = jest.fn();
        const wrapper = mount(<MobileStageControls
            dispatchKey={dispatchKey}
            gamepadKeys={gamepadKeys}
        />);
        act(() => {
            wrapper.find('button[role="tab"]').at(1)
                .simulate('click');
        });
        wrapper.update();
        const field = wrapper.find('input').getDOMNode();
        const input = wrapper.find('input');
        input.simulate('focus');
        input.simulate('compositionstart');
        field.value = '\u200be';
        input.simulate('input');
        input.simulate('keydown', {key: 'e', keyCode: 229});
        expect(field.value).toBe('\u200be');
        field.value = '\u200b\u00e9';
        input.simulate('compositionend');
        expect(field.value).toBe('\u200b');
        input.simulate('input');
        expect(dispatchKey.mock.calls).toEqual([['\u00e9', true], ['\u00e9', false]]);
        wrapper.unmount();
    });
});
