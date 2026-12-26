import {ExtensionLibrary} from '../../src/containers/extension-library.jsx';
import {canLockEditor} from '../../src/lib/locked-editor.js';
import {PROJECT_CODE, extensionAccess} from '../../src/modules/extension-access';

jest.mock('../../src/lib/locked-editor.js', () => ({canLockEditor: jest.fn(() => false)}));

const choose = ({loaded, allowed, live = false, withheld = false}) => {
    const vm = {
        extensionManager: {
            isExtensionLoaded: jest.fn(() => loaded),
            loadExtensionURL: jest.fn(() => Promise.resolve()),
            projectCodeAllowed: allowed,
            setProjectCodeAllowed: jest.fn()
        }
    };
    if (withheld) extensionAccess(vm).withhold({url: PROJECT_CODE});
    const onCategorySelected = jest.fn();
    const library = new ExtensionLibrary({vm, live, onCategorySelected, onShowExtensionError: jest.fn()});
    library.handleItemSelect({extensionId: 'patching'});
    return {vm, onCategorySelected};
};

test('picking Patching turns JavaScript on even when it is already loaded', () => {
    const {vm, onCategorySelected} = choose({loaded: true, allowed: false});
    expect(vm.extensionManager.setProjectCodeAllowed).toHaveBeenCalledWith(true);
    expect(vm.extensionManager.loadExtensionURL).not.toHaveBeenCalled();
    expect(onCategorySelected).toHaveBeenCalledWith('patching');
});

test('picking Patching in a project whose JavaScript was held back does not turn it on', () => {
    const {vm} = choose({loaded: true, allowed: false, withheld: true});
    expect(vm.extensionManager.setProjectCodeAllowed).not.toHaveBeenCalled();
});

test('picking Patching in a live session shows the notice', () => {
    const {vm} = choose({loaded: false, allowed: false, live: true});
    expect(vm.extensionManager.setProjectCodeAllowed).not.toHaveBeenCalled();
    expect(extensionAccess(vm).isWithheld(PROJECT_CODE)).toBe(true);
    expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith('patching');
});

test('picking Patching where the editor can be locked holds it back for the locked editor', () => {
    canLockEditor.mockReturnValueOnce(true);
    const {vm} = choose({loaded: false, allowed: false});
    expect(extensionAccess(vm).isWithheld(PROJECT_CODE)).toBe(true);
    expect(vm.extensionManager.setProjectCodeAllowed).not.toHaveBeenCalled();
    expect(vm.extensionManager.loadExtensionURL).not.toHaveBeenCalled();
});
