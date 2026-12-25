import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';

import SettingsStore from '../../../src/addons/settings-store-singleton';
import useAddonEnabled from '../../../src/components/gui/use-addon-enabled.js';

const ADDON = 'editor-stage-left';

const Probe = () => <span>{String(useAddonEnabled(ADDON))}</span>;

test('follows changes made in the settings window and changes sent from another tab', () => {
    const wrapper = mount(<Probe />);
    expect(wrapper.text()).toBe('false');
    act(() => SettingsStore.setAddonEnabled(ADDON, true));
    expect(wrapper.text()).toBe('true');
    const store = JSON.parse(JSON.stringify(SettingsStore.store));
    store[ADDON].enabled = false;
    act(() => SettingsStore.setStore(store));
    expect(wrapper.text()).toBe('false');
    wrapper.unmount();
});
