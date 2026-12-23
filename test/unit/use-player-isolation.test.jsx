import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import usePlayerIsolation from '../../src/community/use-player-isolation.js';

const frame = {current: {contentWindow: window}};
const Probe = ({project}) => <i>{String(usePlayerIsolation(project, frame))}</i>;
const ask = () => act(() => {
    window.dispatchEvent(new MessageEvent('message', {source: window, data: {type: 'mw:needs-isolation'}}));
});

test('isolates projects known to use extensions and those that ask, one project at a time', () => {
    const wrapper = mount(<Probe project={null} />);
    expect(wrapper.text()).toBe('false');
    wrapper.setProps({project: {projectJsonUrl: 'a', usesExtensions: true}});
    expect(wrapper.text()).toBe('true');
    wrapper.setProps({project: {projectJsonUrl: 'b'}});
    expect(wrapper.text()).toBe('false');
    ask();
    expect(wrapper.text()).toBe('true');
    wrapper.setProps({project: {projectJsonUrl: 'c'}});
    expect(wrapper.text()).toBe('false');
    wrapper.unmount();
});
