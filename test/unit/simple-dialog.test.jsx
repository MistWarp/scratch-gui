import React from 'react';
import {act} from 'react-dom/test-utils';
import {Provider} from 'react-redux';
import {combineReducers, createStore} from 'redux';

import {mountWithIntl} from '../helpers/intl-helpers.jsx';
import SimpleDialog from '../../src/containers/simple-dialog.jsx';
import modals, {closeSettingsModal, openSimpleDialog} from '../../src/reducers/modals.js';

jest.mock('../../src/components/simple-dialog/simple-dialog.jsx', () => () => null);

test('a question that is closed along with another window counts as cancelled', () => {
    const store = createStore(combineReducers({scratchGui: combineReducers({modals})}));
    const wrapper = mountWithIntl(<Provider store={store}><SimpleDialog /></Provider>);
    const onCancel = jest.fn();
    const onOk = jest.fn();
    act(() => {
        store.dispatch(openSimpleDialog({type: 'confirm', title: 'T', message: 'M', onCancel, onOk}));
    });
    act(() => {
        store.dispatch(closeSettingsModal());
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onOk).not.toHaveBeenCalled();
    wrapper.unmount();
});
