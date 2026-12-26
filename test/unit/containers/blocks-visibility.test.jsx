import {Blocks} from '../../../src/containers/blocks.jsx';

describe('returning to the Code tab', () => {
    let blocks;
    let frame;

    beforeEach(() => {
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
            frame = callback;
            return 1;
        });
        jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
        blocks = Object.create(Blocks.prototype);
        blocks.props = {
            isVisible: true,
            locale: 'en',
            theme: {},
            vm: {getLocale: () => 'en'}
        };
        const svg = {width: 0, height: 0};
        blocks.workspace = {
            svg,
            setVisible: jest.fn(),
            refreshToolboxSelection_: jest.fn(),
            resize: jest.fn()
        };
        blocks.ScratchBlocks = {
            svgResize: jest.fn(workspace => {
                workspace.svg.width = 800;
                workspace.svg.height = 600;
                workspace.resize();
            })
        };
    });

    afterEach(() => jest.restoreAllMocks());

    test('returns keyboard shortcuts to the canvas when the custom block dialog closes', () => {
        blocks.workspace.markFocused = jest.fn();
        blocks.componentDidUpdate({...blocks.props, customProceduresVisible: true});
        expect(blocks.workspace.markFocused).toHaveBeenCalledTimes(1);

        blocks.props = {...blocks.props, isVisible: false};
        blocks.componentDidUpdate({...blocks.props, customProceduresVisible: true});
        expect(blocks.workspace.markFocused).toHaveBeenCalledTimes(1);
    });

    test('restores the SVG dimensions after the tab becomes visible', () => {
        blocks.componentDidUpdate({...blocks.props, isVisible: false});
        expect(blocks.workspace.setVisible).toHaveBeenCalledWith(true);
        expect(blocks.workspace.svg.width).toBe(0);

        frame();

        expect(blocks.workspace.svg).toEqual({width: 800, height: 600});
        expect(blocks.workspace.refreshToolboxSelection_).toHaveBeenCalledTimes(1);
        expect(blocks.workspace.resize).toHaveBeenCalledTimes(1);
    });

    test('does not measure a hidden or disposed workspace after a rapid tab switch', () => {
        blocks.componentDidUpdate({...blocks.props, isVisible: false});
        blocks.props = {...blocks.props, isVisible: false};
        frame();
        expect(blocks.ScratchBlocks.svgResize).not.toHaveBeenCalled();

        blocks.props = {...blocks.props, isVisible: true};
        blocks.unmounted = true;
        frame();
        expect(blocks.ScratchBlocks.svgResize).not.toHaveBeenCalled();
    });

    test('loads the scripts when the workspace was rebuilt on another tab', () => {
        const editingTarget = {id: 'sprite'};
        const refreshWorkspace = jest.fn();
        blocks.getToolboxXML = jest.fn(() => null);
        blocks.props = {...blocks.props, vm: {...blocks.props.vm, editingTarget, refreshWorkspace}};
        const hidden = {...blocks.props, isVisible: false};

        blocks.lastWorkspaceTarget = editingTarget;
        blocks.componentDidUpdate(hidden);
        expect(refreshWorkspace).not.toHaveBeenCalled();

        blocks.lastWorkspaceTarget = null;
        blocks.inCodeMode = true;
        blocks.componentDidUpdate(hidden);
        expect(refreshWorkspace).not.toHaveBeenCalled();

        blocks.inCodeMode = false;
        blocks.componentDidUpdate(hidden);
        expect(refreshWorkspace).toHaveBeenCalledTimes(1);
    });
});
