import {expect, jest, test} from '@jest/globals';
import {moveInput, trackDefaults} from '../../../src/modules/input-order';

const declaration = () => ({
    inputList: [{name: 'label'}, {name: 'a'}, {name: 'b'}],
    argumentIds_: ['a', 'b'],
    argumentDefaults_: ['first', 'false'],
    render: jest.fn(),
    onChangeFn () {
        this.argumentIds_ = this.inputList.map(input => input.name).filter(name => name !== 'label');
    },
    moveNumberedInputBefore (from: number, before: number) {
        const [item] = this.inputList.splice(from, 1);
        if (item) this.inputList.splice(before > from ? before - 1 : before, 0, item);
    }
});

test('moving arguments keeps defaults with IDs across labels and deletion', () => {
    const root = declaration();
    trackDefaults(root);
    moveInput(root, 1, 2);
    expect(root.argumentIds_).toEqual(['b', 'a']);
    expect(root.argumentDefaults_).toEqual(['false', 'first']);
    moveInput(root, 2, 0);
    expect(root.argumentDefaults_).toEqual(['first', 'false']);
    root.inputList.shift();
    root.onChangeFn();
    expect(root.argumentDefaults_).toEqual(['false']);
});

test('edges and unchanged positions do nothing', () => {
    const root = declaration();
    moveInput(root, 0, -1);
    moveInput(root, 2, 3);
    moveInput(root, 1, 1);
    expect(root.render).not.toHaveBeenCalled();
});
