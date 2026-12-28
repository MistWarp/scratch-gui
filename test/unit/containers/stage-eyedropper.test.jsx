import Stage from '../../../src/containers/stage.jsx';

jest.mock('../../../src/components/stage/stage.jsx', () => () => null);
jest.mock('../../../src/lib/stage-renderer.js', () => ({}));
jest.mock('scratch-vm', () => class VM {});

const sample = (event, paintSample = jest.fn()) => {
    const getColorInfo = jest.fn(() => ({color: {r: 0, g: 125, b: 255}}));
    Stage.WrappedComponent.prototype.onPaintSample.call({
        rect: {left: 20, top: 30, width: 200, height: 120},
        props: {paintSample},
        getColorInfo
    }, event);
    return {paintSample, getColorInfo};
};

test('stage release samples the final coordinates and sends a padded hex colour', () => {
    const {getColorInfo, paintSample} = sample({button: 0, clientX: 20, clientY: 31});
    expect(getColorInfo).toHaveBeenCalledWith(0, 1);
    expect(paintSample).toHaveBeenCalledWith('#007dff');
});

test('touch release uses the changed touch and suppresses a follow-up click', () => {
    const preventDefault = jest.fn();
    const {paintSample} = sample({changedTouches: [{clientX: 40, clientY: 50}], cancelable: true, preventDefault});
    expect(paintSample).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalled();
});

test('ignore outside releases, secondary buttons, other touches and inactive paint', () => {
    expect(sample({button: 1, clientX: 40, clientY: 50}).getColorInfo).not.toHaveBeenCalled();
    expect(sample({button: 0, clientX: 220, clientY: 50}).getColorInfo).not.toHaveBeenCalled();
    expect(sample({touches: [{clientX: 40, clientY: 50}]}).getColorInfo).not.toHaveBeenCalled();
    expect(sample({button: 0, clientX: 40, clientY: 50}, null).getColorInfo).not.toHaveBeenCalled();
});
