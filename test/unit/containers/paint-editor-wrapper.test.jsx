import React from 'react';
import {mount} from 'enzyme';
import configureStore from 'redux-mock-store';

import PaintEditorWrapper from '../../../src/containers/paint-editor-wrapper.jsx';

jest.mock('../../../src/lib/tw-scratch-paint', () => {
    const MockPaintEditor = () => null;
    return {__esModule: true, default: MockPaintEditor};
});
jest.mock('../../../src/lib/components/error-boundary-hoc.jsx', () => () => Component => Component);

const PaintEditor = jest.requireMock('../../../src/lib/tw-scratch-paint').default;

const makeCostume = (name, skinId) => ({
    name,
    skinId,
    dataFormat: 'png',
    rotationCenterX: 0,
    rotationCenterY: 0,
    asset: {}
});

const makeVM = costumes => {
    const target = {
        id: 'sprite',
        sprite: {costumes},
        getCostumes: () => target.sprite.costumes
    };
    const vm = {
        editingTarget: target,
        on: jest.fn(),
        removeListener: jest.fn(),
        getCostume: jest.fn(index => {
            const asset = target.getCostumes()[index].asset;
            return asset ? 'data:image/png;base64,' : null;
        }),
        renderer: {customFonts: {}},
        runtime: {
            fontManager: {
                getFonts: jest.fn(() => []),
                on: jest.fn(),
                off: jest.fn()
            }
        }
    };
    return vm;
};

const mountWrapper = (vm, selectedCostumeIndex) => {
    const store = configureStore()({
        locales: {isRtl: false},
        scratchGui: {
            vm,
            customStageSize: {width: 480, height: 360},
            theme: {theme: {isDark: () => false}}
        }
    });
    return mount(
        <PaintEditorWrapper
            selectedCostumeIndex={selectedCostumeIndex}
            store={store}
        />
    );
};

describe('PaintEditorWrapper', () => {
    test('retry reads the latest artwork, format and center even when the skin ID stayed the same', () => {
        const costume = makeCostume('a', 1);
        const vm = makeVM([costume]);
        const wrapper = mountWrapper(vm, 0);
        const host = wrapper.find(PaintEditor).prop('paintHost');
        costume.dataFormat = 'svg';
        costume.rotationCenterX = 17;
        costume.rotationCenterY = 9;
        vm.getCostume.mockReturnValue('<svg><path fill="red" d="M0 0H20V10Z"/></svg>');
        host.refreshImage();
        wrapper.update();
        const editor = wrapper.find(PaintEditor);
        expect(editor.prop('image')).toContain('fill="red"');
        expect(editor.prop('imageFormat')).toBe('svg');
        expect(editor.prop('rotationCenterX')).toBe(17);
        expect(editor.prop('rotationCenterY')).toBe(9);
    });

    test('renders nothing for a sprite without costumes', () => {
        const vm = makeVM([]);
        const wrapper = mountWrapper(vm, 0);
        expect(wrapper.find(PaintEditor)).toHaveLength(0);
        expect(vm.getCostume).not.toHaveBeenCalled();
    });

    test('renders nothing when the selected costume was removed before the editor re-rendered', () => {
        const vm = makeVM([makeCostume('a', 1), makeCostume('b', 2)]);
        const wrapper = mountWrapper(vm, 1);
        expect(wrapper.find(PaintEditor)).toHaveLength(1);

        vm.editingTarget.sprite.costumes = [makeCostume('a', 1)];
        vm.getCostume.mockClear();
        vm.runtime.fontManager.getFonts.mockReturnValue([{family: 'New'}]);
        const handleUpdateFonts = vm.runtime.fontManager.on.mock.calls[0][1];
        expect(() => handleUpdateFonts()).not.toThrow();
        wrapper.update();
        expect(wrapper.find(PaintEditor)).toHaveLength(0);
        expect(vm.getCostume).not.toHaveBeenCalled();
    });

    test('stops listening for neighboring costumes when the editor closes', () => {
        const vm = makeVM([makeCostume('a', 1)]);
        const wrapper = mountWrapper(vm, 0);
        expect(vm.on).toHaveBeenCalledWith('targetsUpdate', expect.any(Function));
        const handler = vm.on.mock.calls[0][1];
        wrapper.unmount();
        expect(vm.removeListener).toHaveBeenCalledWith('targetsUpdate', handler);
    });

    test('clamps the selected costume to the last one', () => {
        const vm = makeVM([makeCostume('a', 1), makeCostume('b', 2)]);
        const wrapper = mountWrapper(vm, 5);
        const editor = wrapper.find(PaintEditor);
        expect(editor.prop('name')).toBe('b');
        expect(vm.getCostume).toHaveBeenCalledWith(1);
    });
});
