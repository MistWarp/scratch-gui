/* eslint-env jest */
import modalsReducer, {
    closeProjectMetadataModal,
    isAnyModalOpen,
    modalsInitialState,
    openProjectMetadataModal
} from '../../../src/reducers/modals';

test('no modal counts as open in the initial state', () => {
    expect(modalsInitialState.projectMetadataView).toBe('project');
    expect(isAnyModalOpen(modalsInitialState)).toBe(false);
});

test('opening and closing a modal toggles isAnyModalOpen', () => {
    const opened = modalsReducer(modalsInitialState, openProjectMetadataModal('details'));
    expect(isAnyModalOpen(opened)).toBe(true);
    const closed = modalsReducer(opened, closeProjectMetadataModal());
    expect(closed.projectMetadataView).toBe('details');
    expect(isAnyModalOpen(closed)).toBe(false);
});
