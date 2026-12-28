import React from 'react';
import PropTypes from 'prop-types';
import {mount} from 'enzyme';
import {act} from 'react-dom/test-utils';

import useStagePanelLayout from '../../../src/components/gui/use-stage-panel-layout.js';

const rect = ({left = 0, width = 0, height = 0}) => ({
    left,
    right: left + width,
    top: 0,
    bottom: height,
    width,
    height,
    x: left,
    y: 0
});

const LAYOUT = {
    container: {width: 1280, height: 700},
    editor: {left: 0, width: 780, height: 700},
    panel: {left: 780, width: 500, height: 700}
};

const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;

beforeEach(() => {
    Element.prototype.getBoundingClientRect = function () {
        const box = LAYOUT[this.className];
        return box ? rect(box) : originalGetBoundingClientRect.call(this);
    };
});

afterEach(() => {
    Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
});

let layout = null;

const Harness = ({
    customStageSize, isFullScreen, isStageElsewhere, onSetStageSize, stageSizeMode, stageSizeRequestId
}) => {
    layout = useStagePanelLayout({
        customStageSize, isFullScreen, isStageElsewhere, onSetStageSize, stageSizeMode, stageSizeRequestId
    });
    return (
        <div className="container">
            <div
                className="editor"
                ref={layout.editorWrapperRef}
            />
            <div
                className="resizer"
                tabIndex={0}
                onKeyDown={layout.handleStagePanelResizeKeyDown}
                // eslint-disable-next-line react/no-unknown-property
                onPointerDown={layout.handleStagePanelResizePointerDown}
            />
            <div
                className="panel"
                ref={layout.stageAndTargetWrapperRef}
            />
        </div>
    );
};

Harness.propTypes = {
    customStageSize: PropTypes.shape({width: PropTypes.number, height: PropTypes.number}),
    isFullScreen: PropTypes.bool,
    isStageElsewhere: PropTypes.bool,
    onSetStageSize: PropTypes.func,
    stageSizeMode: PropTypes.string,
    stageSizeRequestId: PropTypes.number
};

const defaultProps = () => ({
    customStageSize: {width: 480, height: 360},
    isFullScreen: false,
    onSetStageSize: jest.fn(),
    stageSizeMode: 'full',
    stageSizeRequestId: 0
});

const flushFrames = () => new Promise(resolve => setTimeout(resolve, 50));

describe('useStagePanelLayout', () => {
    let wrapper = null;

    afterEach(() => {
        if (wrapper) wrapper.unmount();
        wrapper = null;
        layout = null;
    });

    test('a stage size request lays the panel out at the fixed width for that mode', async () => {
        const props = defaultProps();
        wrapper = mount(<Harness {...props} />);
        await act(flushFrames);

        act(() => {
            wrapper.setProps({stageSizeMode: 'large', stageSizeRequestId: 1});
        });
        await act(flushFrames);

        expect(layout.stagePanelWidth).toBe(484);
        expect(layout.stageContainerWidth).toBe(482);
        expect(props.onSetStageSize).not.toHaveBeenCalled();
    });

    test('the stage keeps its size while it is shown somewhere else', async () => {
        const observers = [];
        global.ResizeObserver = class {
            constructor (callback) {
                observers.push(callback);
            }
            observe () {}
            disconnect () {}
        };
        const {width} = LAYOUT.panel;
        try {
            const props = defaultProps();
            wrapper = mount(<Harness {...props} />);
            await act(flushFrames);
            const before = layout.stageContainerWidth;
            props.onSetStageSize.mockClear();
            act(() => {
                wrapper.setProps({isStageElsewhere: true});
            });
            LAYOUT.panel.width = 304;
            act(() => observers.forEach(callback => callback()));
            await act(flushFrames);
            expect(layout.stageContainerWidth).toBe(before);
            expect(props.onSetStageSize).not.toHaveBeenCalled();
        } finally {
            LAYOUT.panel.width = width;
            delete global.ResizeObserver;
        }
    });

    test('a stage hidden by the user is reported as hidden', () => {
        wrapper = mount(<Harness
            {...defaultProps()}
            stageSizeMode="hidden"
        />);
        expect(layout.isStageHidden).toBe(true);
        act(() => {
            wrapper.setProps({isFullScreen: true});
        });
        expect(layout.isStageHidden).toBe(false);
    });

    test('keyboard resizing narrows the panel and switches the stage to small mode', async () => {
        const props = defaultProps();
        wrapper = mount(<Harness {...props} />);
        await act(flushFrames);

        act(() => {
            wrapper.find('.resizer').simulate('keydown', {key: 'ArrowLeft'});
        });
        await act(flushFrames);

        expect(layout.stagePanelWidth).toBe(258);
        expect(layout.stageContainerWidth).toBe(240);
        expect(props.onSetStageSize).toHaveBeenCalledWith('small');
    });

    test('Home resets the panel to its natural width', async () => {
        const props = defaultProps();
        wrapper = mount(<Harness {...props} />);
        await act(flushFrames);
        act(() => {
            wrapper.find('.resizer').simulate('keydown', {key: 'ArrowRight', shiftKey: true});
        });
        expect(layout.stagePanelWidth).toBe(338);
        act(() => {
            wrapper.find('.resizer').simulate('keydown', {key: 'Home'});
        });
        expect(layout.stagePanelWidth).toBeNull();
    });
});

describe('useStagePanelDrag through useStagePanelLayout', () => {
    let wrapper = null;
    let originalFrame = null;
    let originalCancelFrame = null;
    let frames = [];

    const flushQueuedFrames = () => {
        const queued = frames;
        frames = [];
        act(() => {
            queued.forEach(callback => callback && callback());
        });
    };

    const startDrag = props => {
        if (!wrapper) {
            wrapper = mount(<Harness {...props} />, {attachTo: document.body.appendChild(document.createElement('div'))});
            flushQueuedFrames();
        }
        act(() => {
            wrapper.find('.resizer').simulate('pointerdown', {clientX: 780, button: 0});
        });
    };

    const moveTo = clientX => {
        act(() => {
            window.dispatchEvent(new MouseEvent('pointermove', {clientX}));
        });
        flushQueuedFrames();
    };

    const release = () => {
        act(() => {
            window.dispatchEvent(new MouseEvent('pointerup'));
        });
    };

    beforeEach(() => {
        originalFrame = window.requestAnimationFrame;
        originalCancelFrame = window.cancelAnimationFrame;
        frames = [];
        window.requestAnimationFrame = callback => {
            frames.push(callback);
            return frames.length;
        };
        window.cancelAnimationFrame = id => {
            frames[id - 1] = null;
        };
    });

    afterEach(() => {
        window.requestAnimationFrame = originalFrame;
        window.cancelAnimationFrame = originalCancelFrame;
        if (wrapper) {
            const node = wrapper.getDOMNode().parentNode;
            wrapper.detach();
            node.remove();
        }
        wrapper = null;
        layout = null;
    });

    test('dragging the handle towards the editor widens the stage panel within its limits', () => {
        const props = defaultProps();
        startDrag(props);
        moveTo(760);
        release();

        expect(layout.stagePanelWidth).toBe(520);
        expect(layout.stageContainerWidth).toBe(518);
        expect(props.onSetStageSize).not.toHaveBeenCalledWith('hidden');

        startDrag(props);
        moveTo(0);
        release();
        expect(layout.stagePanelWidth).toBeCloseTo(((700 - 196 - 88) * (4 / 3)) + 4);
    });

    test('dragging well past the minimum hides the stage, and dragging back shows it small', () => {
        const props = defaultProps();
        startDrag(props);
        moveTo(1100);
        expect(props.onSetStageSize).not.toHaveBeenCalledWith('hidden');

        moveTo(1200);
        expect(props.onSetStageSize).toHaveBeenLastCalledWith('hidden');

        moveTo(800);
        release();
        expect(props.onSetStageSize).toHaveBeenLastCalledWith('small');
        expect(layout.stagePanelWidth).toBe(480);
        expect(layout.stageContainerWidth).toBe(478);
    });
});

describe('useStagePanelLayout on tablets', () => {
    const originalContainer = {...LAYOUT.container};
    const originalViewport = {innerWidth: window.innerWidth, innerHeight: window.innerHeight};
    let wrapper = null;

    const setSpace = (width, height) => {
        LAYOUT.container.width = width;
        LAYOUT.container.height = height;
        window.innerWidth = width;
        window.innerHeight = height + 48;
    };

    const resizeTo = async (width, height) => {
        setSpace(width, height);
        act(() => {
            window.dispatchEvent(new Event('resize'));
        });
        await act(flushFrames);
    };

    const mountEditor = async () => {
        const props = defaultProps();
        props.onSetStageSize.mockImplementation(mode => {
            props.stageSizeRequestId++;
            props.stageSizeMode = mode;
            if (wrapper) wrapper.setProps({stageSizeMode: mode, stageSizeRequestId: props.stageSizeRequestId});
        });
        wrapper = mount(<Harness {...props} />, {
            attachTo: document.body.appendChild(document.createElement('div'))
        });
        wrapper.setProps({stageSizeMode: props.stageSizeMode, stageSizeRequestId: props.stageSizeRequestId});
        await act(flushFrames);
        return props;
    };

    beforeEach(() => {
        global.ResizeObserver = class {
            observe () {}
            disconnect () {}
        };
    });

    afterEach(() => {
        const node = wrapper.getDOMNode().parentNode;
        wrapper.detach();
        node.remove();
        wrapper = null;
        layout = null;
        delete global.ResizeObserver;
        Object.assign(LAYOUT.container, originalContainer);
        Object.assign(window, originalViewport);
        delete window.matchMedia;
    });

    test('short windows keep a full sprite row and restore the stage when height returns', async () => {
        setSpace(1440, 570);
        await mountEditor();
        expect(layout.stagePanelWidth).toBeCloseTo(((570 - 230 - 88) * (4 / 3)) + 4);
        await resizeTo(1440, 800);
        expect(layout.stagePanelWidth).toBe(484);
    });

    test('portrait stacks the stage above the scripts at half the width', async () => {
        setSpace(820, 1052);
        await mountEditor();
        expect(layout.arrangement).toBe('stacked');
        expect(layout.isStageHidden).toBe(false);
        expect(layout.stageContainerWidth).toBe(412);
        expect(layout.stagePanelWidth).toBeNull();
    });

    test('rotating moves between the layouts and brings the stage size back', async () => {
        setSpace(820, 1052);
        await mountEditor();
        await resizeTo(1180, 692);
        expect(layout.arrangement).toBe('side');
        expect(layout.stagePanelWidth).toBe(484);
        await resizeTo(820, 1052);
        expect(layout.arrangement).toBe('stacked');
        expect(layout.stageContainerWidth).toBe(412);
    });

    test('a narrow split view hides the stage behind tabs and widening shows it again', async () => {
        setSpace(820, 1052);
        const props = await mountEditor();
        await resizeTo(507, 1052);
        expect(layout.arrangement).toBe('phone');
        expect(layout.isStageHidden).toBe(true);
        await resizeTo(820, 1052);
        expect(layout.arrangement).toBe('stacked');
        expect(layout.isStageHidden).toBe(false);
        expect(layout.stageContainerWidth).toBe(412);
        expect(props.stageSizeMode).toBe('full');
    });

    test('a stage the user hid stays hidden after rotating', async () => {
        setSpace(820, 1052);
        const props = await mountEditor();
        act(() => props.onSetStageSize('hidden'));
        await resizeTo(1180, 692);
        await resizeTo(820, 1052);
        expect(layout.isStageHidden).toBe(true);
    });

    test('up and down arrows resize the stacked stage and Home resets it', async () => {
        setSpace(820, 1052);
        await mountEditor();
        const press = init => act(() => {
            wrapper.find('.resizer').simulate('keydown', init);
        });
        press({key: 'ArrowDown'});
        expect(layout.stageContainerWidth).toBeGreaterThan(412);
        press({key: 'ArrowUp', shiftKey: true});
        expect(layout.stageContainerWidth).toBeLessThan(412);
        press({key: 'Home'});
        expect(layout.stageContainerWidth).toBe(412);
    });

    test('a touch keyboard does not shrink the side stage', async () => {
        window.matchMedia = () => ({matches: true});
        setSpace(1280, 700);
        await mountEditor();
        const width = layout.stagePanelWidth;
        const input = wrapper.getDOMNode().parentNode.appendChild(document.createElement('input'));
        input.focus();
        await resizeTo(1280, 400);
        expect(layout.stagePanelWidth).toBe(width);
        input.blur();
        await resizeTo(1280, 400);
        expect(layout.stagePanelWidth).toBe(242);
    });

    test('the on-screen keyboard shrinking the page does not change the layout', async () => {
        window.matchMedia = () => ({matches: true});
        setSpace(820, 1052);
        await mountEditor();
        const input = wrapper.getDOMNode().parentNode.appendChild(document.createElement('input'));
        input.focus();
        await resizeTo(820, 600);
        expect(layout.arrangement).toBe('stacked');
        expect(layout.stageContainerWidth).toBe(412);
        input.blur();
        await resizeTo(820, 600);
        expect(layout.arrangement).toBe('phone');
    });

    test('an older iPad in landscape keeps a comfortable workspace beside the stage', async () => {
        setSpace(1024, 640);
        await mountEditor();
        expect(layout.arrangement).toBe('side');
        expect(layout.stagePanelWidth).toBe(358);
    });
});
