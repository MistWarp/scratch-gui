import React from 'react';
import {mount} from 'enzyme';
import {lockedEditor} from '../../src/lib/locked-editor.js';
import PackagerIntegrationHOC from '../../src/lib/components/tw-packager-integration-hoc.jsx';
import PackagerWindow from '../../src/containers/packager.jsx';
import {exportProject} from '../../src/packager/export-project';

jest.mock('../../src/containers/windowed-modal.jsx', () => ({children}) => <div>{children}</div>);
jest.mock('../../src/packager/packager/large-assets', () => ({}));
jest.mock('virtual:packager-runtime', () => ({buildId: 'test'}), {virtual: true});
jest.mock('../../src/packager/packager/web/cache', () => ({}));
jest.mock('../../src/packager/export-project', () => ({exportProject: jest.fn()}));
jest.mock('../../src/packager/settings/download-url', () => jest.fn());

const makeVM = () => ({
    runtime: {getTargetForStage: () => ({variables: {}, comments: {}})},
    extensionManager: {getExtensionURLs: () => ({}), isExtensionLoaded: () => false},
    saveProjectSb3: jest.fn()
});
let wrapper;
afterEach(() => {
    if (wrapper) wrapper.unmount(); wrapper = null;
});

test('opens the complete native form immediately without serializing a project', () => {
    const vm = makeVM();
    wrapper = mount(<PackagerWindow
        vm={vm}
        projectTitle="Instant form"
        onClose={() => {}}
    />);
    expect(wrapper.text()).not.toMatch(/Loading packager|Loading the current project/);
    expect(vm.saveProjectSb3).not.toHaveBeenCalled();
    expect(wrapper.find('input[type="radio"][name="environment"]').map(input => input.prop('value')))
        .toEqual(expect.arrayContaining(['html', 'zip', 'zip-one-asset', 'electron-win64', 'electron-mac',
            'electron-linux64', 'nwjs-win64', 'webview-mac']));
    expect(wrapper.find('input[type="file"]').length).toBe(3);
    wrapper.find('input[type="radio"][value="custom"]').simulate('change', {target: {value: 'custom'}});
    expect(wrapper.find('input[type="file"]').length).toBe(4);
});

test('native number and boolean controls change the options passed to export', async () => {
    exportProject.mockRejectedValue(new Error('Test export complete'));
    const vm = makeVM();
    wrapper = mount(<PackagerWindow
        vm={vm}
        projectTitle="Changed settings"
        onClose={() => {}}
    />);
    const framerate = wrapper.find('input[type="number"]').at(0);
    framerate.simulate('change', {target: {value: '60'}});
    wrapper.find('input[type="checkbox"]').at(0)
        .simulate('change', {target: {checked: true}});
    await wrapper.instance().run(false);
    expect(exportProject).toHaveBeenLastCalledWith(expect.objectContaining({
        vm, options: expect.objectContaining({framerate: 60, turbo: true})
    }));
});

test('opening the packager handles cancellation, missing copies and a failed refresh', async () => {
    const Integration = PackagerIntegrationHOC(() => null).WrappedComponent;
    const vm = {...makeVM(), addLoadProjectInterceptor: jest.fn()};
    const editor = lockedEditor(vm);
    const onReadError = jest.fn();
    const form = new Integration({canOpenPackager: true, vm, onReadError});
    form.setState = jest.fn();
    const failed = new Error('Could not read project');
    editor.refresh = jest.fn().mockRejectedValue(failed);
    await form.handleClickPackager();
    expect(form.setState).toHaveBeenCalledWith({open: true});
    form.setState.mockClear();
    editor.isolate();
    editor.prepareSave = jest.fn().mockRejectedValueOnce({code: 'stayed_in_project'})
        .mockRejectedValueOnce(failed);
    await form.handleClickPackager();
    expect(form.setState).not.toHaveBeenCalled();
    expect(onReadError).not.toHaveBeenCalled();
    await form.handleClickPackager();
    expect(form.setState).not.toHaveBeenCalled();
    expect(onReadError).toHaveBeenCalledWith(failed);
    editor.hasCopy = () => true;
    await form.handleClickPackager();
    expect(form.setState).toHaveBeenCalledWith({open: true});
    expect(onReadError).toHaveBeenCalledTimes(1);
});

test('declining the older copy cancels packaging without an error', async () => {
    exportProject.mockRejectedValueOnce({code: 'stayed_in_project'});
    wrapper = mount(<PackagerWindow
        vm={makeVM()}
        projectTitle="Unresponsive editor"
        onClose={jest.fn()}
    />);
    await wrapper.instance().run(false);
    expect(wrapper.state('error')).toBeNull();
    expect(wrapper.state('progress')).toBeNull();
    expect(wrapper.instance().operation).toBeNull();
});

test('closing the native window cancels an active export', () => {
    exportProject.mockReturnValue(new Promise(() => {}));
    wrapper = mount(<PackagerWindow
        vm={makeVM()}
        projectTitle="Cancel export"
        onClose={() => {}}
    />);
    wrapper.instance().run(false);
    const {signal} = exportProject.mock.calls[exportProject.mock.calls.length - 1][0];
    expect(signal.aborted).toBe(false);
    wrapper.unmount();
    wrapper = null;
    expect(signal.aborted).toBe(true);
});
