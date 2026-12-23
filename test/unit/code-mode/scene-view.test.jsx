import React from 'react';
import ReactDOM from 'react-dom';
import {IntlProvider} from 'react-intl';
import {createStore} from 'redux';
import {act} from 'react-dom/test-utils';
import SceneView from '../../../src/components/code-mode/scene-view.jsx';

jest.mock('../../../src/containers/stage.jsx', () => {
    const ReactLib = require('react');
    return ({vm}) => {
        const ref = ReactLib.useRef(null);
        ReactLib.useLayoutEffect(() => {
            ref.current.appendChild(vm.renderer.canvas);
        }, [vm]);
        return ReactLib.createElement('div', {ref});
    };
});
jest.mock('../../../src/containers/stage-header.jsx', () => () => null);
jest.mock('../../../src/lib/utils/tw-environment-support-prober.js', () => ({isRendererSupported: () => true}));

const makeSprite = (id, drawableID) => ({
    direction: 90,
    drawableID,
    id,
    isOriginal: true,
    isStage: false,
    rotationStyle: 'all around',
    size: 100,
    visible: true,
    x: 0,
    y: 0
});

const makeVm = () => {
    const sprites = [makeSprite('a', 1), makeSprite('b', 2)];
    const canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () => ({height: 360, left: 0, top: 0, width: 480});
    const skin = {rotationCenter: [50, 50], size: [100, 100]};
    const vm = {
        editingTarget: sprites[0],
        getTargetIdForDrawableId: drawable => sprites.find(sprite => sprite.drawableID === drawable).id,
        log: [],
        postSpriteInfo: info => {
            vm.log.push(['post', (vm.dragged || vm.editingTarget).id, info]);
            Object.assign(vm.dragged || vm.editingTarget, info);
        },
        renderer: {
            _allDrawables: {1: {skin}, 2: {skin}},
            canvas,
            getBounds: () => {},
            pick: () => 2
        },
        runtime: {getTargetById: id => sprites.find(sprite => sprite.id === id)},
        setEditingTarget: id => {
            vm.log.push(['select', id]);
            vm.editingTarget = vm.runtime.getTargetById(id);
        },
        startDrag: id => {
            vm.log.push(['start', id]);
            vm.dragged = vm.runtime.getTargetById(id);
        },
        stopDrag: id => {
            vm.log.push(['stop', id]);
            vm.dragged = null;
        }
    };
    return {sprites, vm};
};

const pointer = (type, x, y, options = {}) => {
    const event = new MouseEvent(type, {bubbles: true, button: 0, clientX: x, clientY: y, ...options});
    const pointerId = options.pointerId || 1;
    Object.defineProperties(event, {isPrimary: {value: pointerId === 1}, pointerId: {value: pointerId}});
    return event;
};

const state = running => ({
    locales: {isRtl: false},
    scratchGui: {
        colorPicker: {active: false}, customStageSize: {height: 360, width: 480}, vmStatus: {running}
    }
});

describe('Scene tab', () => {
    const sizes = ['clientWidth', 'clientHeight'].map(key => [key, Object.getOwnPropertyDescriptor(
        Element.prototype, key)]);
    let holder;
    let made;
    let store;

    const open = () => {
        store = createStore((previous = state(false), action) => (action.type === 'run' ? state(true) : previous));
        act(() => {
            ReactDOM.render(<IntlProvider locale="en">
                <SceneView
                    store={store}
                    vm={made.vm}
                />
            </IntlProvider>, holder);
        });
        return holder.querySelector('[role="application"]');
    };
    const send = (node, event) => act(() => {
        node.dispatchEvent(event);
    });

    beforeEach(() => {
        for (const [key] of sizes) Object.defineProperty(Element.prototype, key, {configurable: true, value: 600});
        holder = document.body.appendChild(document.createElement('div'));
        made = makeVm();
    });

    afterEach(() => {
        ReactDOM.unmountComponentAtNode(holder);
        holder.remove();
        for (const [key, descriptor] of sizes) Object.defineProperty(Element.prototype, key, descriptor);
    });

    test('a value still being typed is given to its sprite before another one is selected', () => {
        const frame = open();
        frame.addEventListener('focus', () => made.vm.log.push(['focus']));
        send(made.vm.renderer.canvas, pointer('pointerdown', 240, 180));
        expect(made.vm.log).toEqual([['focus'], ['select', 'b']]);
    });

    test('dragging moves the grabbed sprite as one drag and ignores other fingers', () => {
        open();
        send(made.vm.renderer.canvas, pointer('pointerdown', 240, 180));
        made.vm.log.length = 0;
        send(window, pointer('pointermove', 300, 100, {pointerId: 2}));
        expect(made.vm.log).toEqual([]);
        send(window, pointer('pointermove', 250, 170));
        made.vm.editingTarget = made.sprites[0];
        send(window, pointer('pointermove', 260, 160));
        send(window, pointer('pointerup', 260, 160));
        send(window, pointer('pointermove', 400, 10));
        expect(made.vm.log).toEqual([
            ['start', 'b'],
            ['post', 'b', {force: true, x: 10, y: 10}],
            ['post', 'b', {force: true, x: 20, y: 20}],
            ['stop', 'b']
        ]);
    });

    test('holding an arrow key is one move', () => {
        const frame = open();
        const key = type => send(frame, new KeyboardEvent(type, {bubbles: true, key: 'ArrowRight'}));
        key('keydown');
        key('keydown');
        key('keyup');
        expect(made.vm.log).toEqual([
            ['start', 'a'],
            ['post', 'a', {force: true, x: 1, y: 0}],
            ['post', 'a', {force: true, x: 2, y: 0}],
            ['stop', 'a']
        ]);
    });

    test('deleting a sprite while it is dragged leaves nothing being dragged', () => {
        open();
        send(made.vm.renderer.canvas, pointer('pointerdown', 240, 180));
        send(window, pointer('pointermove', 260, 160));
        made.vm._dragTarget = made.sprites.pop();
        send(window, pointer('pointermove', 270, 150));
        expect(made.vm._dragTarget).toBeNull();
        expect(made.vm.log.filter(([kind]) => kind === 'post')).toHaveLength(1);
    });

    test('a drag ends when the scene closes', () => {
        open();
        send(made.vm.renderer.canvas, pointer('pointerdown', 240, 180));
        send(window, pointer('pointermove', 260, 160));
        ReactDOM.unmountComponentAtNode(holder);
        expect(made.vm.log[made.vm.log.length - 1]).toEqual(['stop', 'b']);
    });

    test('the running project gets the keyboard and the mouse', () => {
        const frame = open();
        expect(frame.getAttribute('tabindex')).toBe('0');
        act(() => {
            store.dispatch({type: 'run'});
        });
        expect(frame.hasAttribute('tabindex')).toBe(false);
        send(made.vm.renderer.canvas, pointer('pointerdown', 240, 180));
        expect(made.vm.log).toEqual([]);
    });
});
