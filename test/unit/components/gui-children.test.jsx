import React from 'react';
import VM from 'scratch-vm';
import {act} from 'react-dom/test-utils';

import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import {lockedEditor} from '../../../src/lib/locked-editor.js';
import {PROJECT_CODE, extensionAccess} from '../../../src/modules/extension-access';
import {GUIComponent} from '../../../src/components/gui/gui.jsx';

jest.mock('../../../src/components/gui/gui-components', () => {
    const empty = () => null;
    const components = new Proxy({}, {get: () => empty});
    return {
        getGuiComponents: () => components,
        preloadLazyGuiComponents: () => {}
    };
});
jest.mock('../../../src/components/loader/loader.jsx', () => ({messageId}) => (
    <div data-loader={messageId || 'fallback'} />
));
jest.mock('../../../src/components/gui/editor-pane.jsx', () => () => null);
jest.mock('../../../src/components/gui/gui-windows.jsx', () => () => null);
jest.mock('../../../src/components/gui/editor-overlays.jsx', () => () => null);
jest.mock('../../../src/components/gui/asset-library-windows.jsx', () => () => null);
jest.mock('../../../src/components/gui/player-page.jsx', () => () => null);
jest.mock('../../../src/components/gui/stage-panel.jsx', () => () => null);
jest.mock('../../../src/components/gui/stage-panel-resizer.jsx', () => () => null);
jest.mock('../../../src/components/gui/starter-guide.jsx', () => () => null);
jest.mock('../../../src/components/mw-chat/chat-dock.jsx', () => () => null);
jest.mock('../../../src/containers/locked-editor-frame.jsx', () => () => null);

const baseProps = () => ({
    customStageSize: {width: 480, height: 360},
    onActivateTab: jest.fn(),
    onClosePanel: jest.fn(),
    onSetStageSize: jest.fn(),
    stageSizeMode: 'full',
    stageSizeRequestId: 0,
    vm: new VM()
});

describe('GUIComponent children', () => {
    test('one loader spans fetching, opening and recovery and stays out of the way of retry', () => {
        const props = baseProps();
        const editor = lockedEditor(props.vm);
        const initial = {...editor.getState(), direct: true};
        const state = jest.spyOn(editor, 'getState').mockReturnValue(initial);
        const updates = new Set();
        jest.spyOn(editor, 'subscribe').mockImplementation(listener => {
            updates.add(listener);
            return () => updates.delete(listener);
        });
        const wrapper = mountWithIntl(<GUIComponent
            {...props}
            isCreating
            loading
        />);
        const loader = () => wrapper.find('[data-loader]').hostNodes();
        const phase = value => {
            state.mockReturnValue({...initial, phase: value});
            act(() => updates.forEach(update => update()));
            wrapper.update();
        };
        try {
            expect(loader()).toHaveLength(1);
            const first = loader().getDOMNode();
            expect(first.dataset.loader).toBe('gui.loader.headline');
            phase('starting');
            wrapper.setProps({loading: false, isCreating: false});
            expect(loader().getDOMNode()).toBe(first);
            phase('open');
            expect(loader()).toHaveLength(0);
            wrapper.setProps({loading: true});
            phase('stopped');
            expect(loader()).toHaveLength(0);
            phase('starting');
            expect(loader()).toHaveLength(1);
            wrapper.setProps({isPlayerOnly: true});
            expect(loader()).toHaveLength(1);
            phase('open');
            wrapper.setProps({loading: false});
            expect(loader()).toHaveLength(0);
        } finally {
            wrapper.unmount();
        }
    });

    test('one loader stays from loading a project until its fallback frame opens, and returns for a retry', () => {
        const props = baseProps();
        const editor = lockedEditor(props.vm);
        const initial = editor.getState();
        const state = jest.spyOn(editor, 'getState').mockReturnValue(initial);
        const updates = new Set();
        jest.spyOn(editor, 'subscribe').mockImplementation(listener => {
            updates.add(listener);
            return () => updates.delete(listener);
        });
        const wrapper = mountWithIntl(<GUIComponent
            {...props}
            loading
        />);
        const loader = () => wrapper.find('[data-loader]').hostNodes();
        const phase = value => {
            state.mockReturnValue({...initial, phase: value});
            act(() => updates.forEach(update => update()));
            wrapper.update();
        };
        try {
            const first = loader().getDOMNode();
            act(() => extensionAccess(props.vm).withhold({url: PROJECT_CODE}));
            wrapper.setProps({loading: false, isShowingProject: true});
            expect(loader().getDOMNode()).toBe(first);
            phase('starting');
            expect(loader().getDOMNode()).toBe(first);
            phase('open');
            expect(loader()).toHaveLength(0);
            phase('stopped');
            expect(loader()).toHaveLength(0);
            phase('starting');
            expect(loader()).toHaveLength(1);
        } finally {
            wrapper.unmount();
        }
    });

    test('replacing a stopped editor on the player route covers the old retry button', () => {
        const props = baseProps();
        const editor = lockedEditor(props.vm);
        jest.spyOn(editor, 'getState').mockReturnValue({...editor.getState(), direct: false, phase: 'stopped'});
        const wrapper = mountWithIntl(<GUIComponent
            {...props}
            loading
        />);
        try {
            expect(wrapper.find('[data-loader]').hostNodes()).toHaveLength(1);
            wrapper.setProps({loading: false});
            expect(wrapper.find('[data-loader]').hostNodes()).toHaveLength(0);
        } finally {
            wrapper.unmount();
        }
    });

    test('switching between custom children and the editor keeps the hook order stable', () => {
        const wrapper = mountWithIntl(
            <GUIComponent {...baseProps()}>
                <div className="custom-child" />
            </GUIComponent>
        );
        expect(wrapper.find('.custom-child')).toHaveLength(1);

        expect(() => wrapper.setProps({children: null})).not.toThrow();
        expect(wrapper.find('.custom-child')).toHaveLength(0);
        expect(wrapper.find('[dir="ltr"]').hostNodes()).toHaveLength(1);

        expect(() => wrapper.setProps({children: <div className="custom-child" />})).not.toThrow();
        expect(wrapper.find('.custom-child')).toHaveLength(1);
        wrapper.unmount();
    });
});
