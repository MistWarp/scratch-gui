import React from 'react';
import {mount} from 'enzyme';
import {act} from 'react-dom/test-utils';
import ThumbnailPicker from '../../src/community/components/ThumbnailPicker.jsx';

jest.mock('../../src/community/api', () => ({}));

test.each(['Free', 'Plus'])('GIF preview for %s owners', tier => {
    const old = window.Image;
    const original = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    const poster = new Blob(['still'], {type: 'image/png'});
    const gif = new File(['gif'], 'game.gif', {type: 'image/gif'});
    const image = {naturalWidth: 800, naturalHeight: 600};
    window.Image = jest.fn(() => image);
    URL.createObjectURL = jest.fn(() => 'blob:test');
    URL.revokeObjectURL = jest.fn();
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({drawImage: jest.fn()});
    jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(poster));
    const onPick = jest.fn();
    const wrapper = mount(<ThumbnailPicker
        ownProject
        tier={tier}
        inputRef={React.createRef()}
        onPick={onPick}
    />);
    try {
        wrapper.find('input').simulate('change', {target: {files: [gif]}});
        const frame = () => wrapper.find('button').filterWhere(button => button.text() === 'Use first frame');
        expect(frame().prop('disabled')).toBe(true);
        act(() => image.onload());
        wrapper.update();
        expect(wrapper.find('a[href*="gifThumbnails"]')).toHaveLength(tier === 'Free' ? 1 : 0);
        if (tier === 'Free') {
            wrapper.setProps({tier: 'Plus'});
            expect(wrapper.find('a[href*="gifThumbnails"]')).toHaveLength(0);
            expect(wrapper.text()).toContain('Use GIF');
            wrapper.setProps({tier});
        }
        expect(onPick).not.toHaveBeenCalled();
        wrapper.find('button').filterWhere(button => button.text() ===
            (tier === 'Free' ? 'Use first frame' : 'Use GIF'))
            .simulate('click');
        expect(onPick.mock.calls[0][0]).toBe(tier === 'Free' ? poster : gif);
    } finally {
        wrapper.unmount();
        jest.restoreAllMocks();
        window.Image = old;
        URL.createObjectURL = original;
        URL.revokeObjectURL = revoke;
    }
});
