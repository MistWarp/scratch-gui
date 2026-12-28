import React from 'react';
import {act} from 'react-dom/test-utils';
import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import ConnectedSample from '../../../src/containers/mobile-stage-sample.jsx';

const Sample = ConnectedSample.WrappedComponent;

afterEach(() => jest.restoreAllMocks());

test('the stage preview samples its displayed snapshot and detaches after cancellation', () => {
    const sample = jest.fn();
    const context = {getImageData: jest.fn(() => ({data: [0, 16, 170, 255]})), drawImage: jest.fn()};
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
    const image = {width: 960, height: 720};
    jest.spyOn(window, 'Image').mockImplementation(() => image);
    const renderer = {requestSnapshot: jest.fn(done => done('snapshot'))};
    const wrapper = mountWithIntl(<Sample
        renderer={renderer}
        sample={sample}
    />);
    act(() => image.onload());
    const preview = wrapper.find('canvas').getDOMNode();
    preview.getBoundingClientRect = () => ({width: 160, height: 120, left: 10, top: 20});
    const release = x => preview.dispatchEvent(new MouseEvent('mouseup', {clientX: x, clientY: 80}));
    release(170);
    expect(sample).not.toHaveBeenCalled();
    release(90);
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 480, 360, 1, 1, 0, 0, 1, 1);
    expect(context.getImageData).toHaveBeenCalledWith(0, 0, 1, 1);
    expect(sample).toHaveBeenCalledWith('#0010aa');
    wrapper.setProps({sample: null});
    release(90);
    expect(sample).toHaveBeenCalledTimes(1);
    wrapper.unmount();
});

test('an inactive picker does not request any image', () => {
    const renderer = {requestSnapshot: jest.fn()};
    const wrapper = mountWithIntl(<Sample renderer={renderer} />);
    expect(renderer.requestSnapshot).not.toHaveBeenCalled();
    expect(wrapper.find('canvas')).toHaveLength(0);
    wrapper.unmount();
});
