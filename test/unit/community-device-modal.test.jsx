import React from 'react';
import {mount} from 'enzyme';
import {act} from 'react-dom/test-utils';
import DeviceModal from '../../src/community/components/DeviceModal.jsx';

describe('the question before a project uses a device', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const open = kind => {
        const answers = {onAllow: jest.fn(), onBlock: jest.fn(), onDeny: jest.fn()};
        const component = mount(
            <DeviceModal
                data={{kind, name: 'Maze'}}
                {...answers}
            />
        );
        return {answers, component};
    };
    const buttons = component => component.update().find('button');

    test.each([
        ['camera', 'video from your camera'],
        ['microphone', 'sound from your microphone'],
        ['location', 'where you are']
    ])('names the project and the %s', (kind, words) => {
        const text = open(kind).component.text();
        expect(text).toContain('"Maze"');
        expect(text).toContain(words);
    });

    test('can only be answered once there was time to read it', () => {
        const {answers, component} = open('camera');
        expect(buttons(component).everyWhere(button => button.prop('disabled'))).toBe(true);
        act(() => {
            jest.advanceTimersByTime(700);
        });
        expect(buttons(component).someWhere(button => button.prop('disabled'))).toBe(false);
        const allow = buttons(component).last();
        allow.simulate('click');
        expect(answers.onAllow).toHaveBeenCalledTimes(1);
    });
});
