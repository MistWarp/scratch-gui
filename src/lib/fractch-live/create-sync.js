import {getFractchClient} from '../code-mode/fractch-client.js';
import {getTextController} from '../code-mode/text-controller.js';
import {ask, confirmBackupFailure, confirmImpact} from '../code-mode/code-dialogs.js';
import {revealInCode} from '../../reducers/editor-tab.js';
import {setLiveProblems} from '../../reducers/extension-dev.js';
import {createLiveSync, parseProjectBuffer} from './live-sync.js';

const createSync = (vm, {dispatch, intl}) => createLiveSync({
    vm,
    client: getFractchClient(),
    controller: getTextController(vm),
    intl,
    dispatchProblems: problems => dispatch(setLiveProblems(problems)),
    ask: config => ask(dispatch, config),
    reveal: targetId => dispatch(revealInCode({kind: 'target', targetId})),
    confirmImpact: impact => confirmImpact(dispatch, intl, impact),
    confirmBackupFailure: error => confirmBackupFailure(dispatch, intl, error)
});

export {createSync, parseProjectBuffer};
