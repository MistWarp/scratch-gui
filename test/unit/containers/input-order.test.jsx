import CustomProcedures from '../../../src/containers/custom-procedures.jsx';

jest.mock('../../../src/lib/tw-lazy-scratch-blocks', () => ({
    get: () => ({WidgetDiv: {hide: jest.fn()}})
}));
jest.mock('../../../src/components/custom-procedures/custom-procedures.jsx', () => () => null);

const fixture = () => {
    const editor = new CustomProcedures.WrappedComponent({onRequestClose: jest.fn()});
    editor.setState = change => Object.assign(editor.state, change);
    editor.recenterBlock = jest.fn();
    const label = name => ({name, fieldRow: [{getValue: () => name}]});
    const field = {getValue: () => 'amount'};
    editor.mutationRoot = {
        inputList: [label('%2 chance'), {name: 'a', connection: {targetBlock: () => ({getField: () => field})}},
            label('second')],
        removeInput (id) {
            this.inputList = this.inputList.filter(input => input.name !== id);
        },
        onChangeFn () {
            this.procCode_ = this.inputList.map(input => (input.connection ? '%s' : input.name)).join(' ');
        },
        render: jest.fn(),
        mutationToDom: () => document.createElement('mutation')
    };
    return {editor, field, root: editor.mutationRoot};
};

test('deletion keeps adjacent labels independently selectable without internal separators', () => {
    const {editor, field, root} = fixture();
    editor.handleRemove(field);
    expect(editor.state.inputs).toEqual(['%2 chance', 'second']);
    expect(root.procCode_).toBe('%2 chance second');
    editor.handleRemove(root.inputList[1].fieldRow[0]);
    expect(editor.state.inputs).toEqual(['%2 chance']);
    editor.handleRemove(root.inputList[0].fieldRow[0]);
    expect(root.inputList).toHaveLength(1);
});

test('removing the last named label disables saving a blank declaration', () => {
    const {editor, field, root} = fixture();
    root.inputList[0].name = ' ';
    editor.handleRemove(field);
    editor.handleRemove(root.inputList[1].fieldRow[0]);
    expect(editor.state.emptyName).toBe(true);
    editor.handleOk();
    expect(editor.props.onRequestClose).not.toHaveBeenCalled();
});

test('blank leading label does not hide the first argument on reopen', () => {
    const {editor, root} = fixture();
    root.inputList[0].name = ' ';
    editor.handleOk();
    expect(editor.props.onRequestClose.mock.calls[0][0].getAttribute('proccode')).toBe('%s second');
});
