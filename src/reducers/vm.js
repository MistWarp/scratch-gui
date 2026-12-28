import VM from 'scratch-vm';
import storage from '../lib/persistence/storage';
import {MAXIMUM_CLOUD_VARIABLES} from '../lib/constants/tw-cloud-limits';
import {installProjectMetadata} from '../modules/project-metadata';
import {waitForProjectFonts} from '../lib/project-fonts.js';
import {installCloudIdentity} from '../modules/cloud-server';

const SET_VM = 'scratch-gui/vm/SET_VM';
const defaultVM = new VM();
defaultVM.setCompatibilityMode(true);
defaultVM.runtime.cloudOptions.limit = MAXIMUM_CLOUD_VARIABLES;
defaultVM.attachStorage(storage);
defaultVM.runtime.setMaxListeners(40);
installProjectMetadata(defaultVM);
installCloudIdentity(defaultVM);
waitForProjectFonts(defaultVM);
const initialState = defaultVM;

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
    case SET_VM:
        return action.vm;
    default:
        return state;
    }
};
const setVM = function (vm) {
    return {
        type: SET_VM,
        vm: vm
    };
};

export {
    reducer as default,
    initialState as vmInitialState,
    setVM
};
