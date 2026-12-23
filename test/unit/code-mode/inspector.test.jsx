import React from 'react';
import {createStore} from 'redux';
import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import Inspector from '../../../src/components/code-mode/inspector.jsx';

const open = () => {
    const sprite = {
        id: 'sprite',
        isStage: false,
        variables: {
            name: {id: 'name', name: 'name', type: '', value: 'cat'},
            score: {id: 'score', name: 'score', type: '', value: 1}
        }
    };
    const stage = {id: 'stage', isStage: true, variables: {items: {id: 'items', name: 'items', type: 'list', value: [1, 2]}}};
    const vm = {
        runtime: {
            emitProjectChanged: jest.fn(),
            getTargetById: id => [sprite, stage].find(target => target.id === id),
            getTargetForStage: () => stage
        },
        setVariableValue: jest.fn()
    };
    const wrapper = mountWithIntl(<Inspector
        store={createStore(() => ({scratchGui: {targets: {editingTarget: 'sprite', sprites: {}}}}))}
        vm={vm}
    />);
    wrapper.update();
    return {vm, wrapper};
};

const type = (wrapper, name, value) => {
    const field = wrapper.find('label').filterWhere(label => label.text() === name);
    const input = field.find('input');
    input.simulate('change', {target: {value}});
    input.simulate('blur');
};

test('an edited variable goes through the VM, keeps being a number and marks the project changed', () => {
    const {vm, wrapper} = open();
    type(wrapper, 'score', '42');
    expect(vm.setVariableValue).toHaveBeenLastCalledWith('sprite', 'score', 42);
    type(wrapper, 'name', '42');
    expect(vm.setVariableValue).toHaveBeenLastCalledWith('sprite', 'name', '42');
    expect(vm.runtime.emitProjectChanged).toHaveBeenCalledTimes(2);
    wrapper.unmount();
});

test('a list shows how long it is', () => {
    const {wrapper} = open();
    expect(wrapper.find('button').map(button => button.text())).toContain('2 items');
    wrapper.unmount();
});
