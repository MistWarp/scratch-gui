import React from 'react';
import {mount} from 'enzyme';

import withStableHandlers from '../../src/community/with-stable-handlers.jsx';

describe('withStableHandlers', () => {
    test('skips renders for new callbacks but still calls the latest one', () => {
        const render = jest.fn();
        const Row = ({label, onPick}) => {
            render();
            return (
                <button
                    type="button"
                    onClick={onPick}
                >{label}</button>
            );
        };
        const Stable = withStableHandlers(Row);
        const first = jest.fn();
        const latest = jest.fn();
        const wrapper = mount(
            <Stable
                label="a"
                onPick={first}
            />
        );

        wrapper.setProps({onPick: latest});
        expect(render).toHaveBeenCalledTimes(1);
        wrapper.find('button').simulate('click');
        expect(first).not.toHaveBeenCalled();
        expect(latest).toHaveBeenCalledTimes(1);

        wrapper.setProps({label: 'b'});
        expect(render).toHaveBeenCalledTimes(2);
        expect(wrapper.find('button').text()).toBe('b');
        wrapper.unmount();
    });
});
