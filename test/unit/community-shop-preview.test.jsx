import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';

import ShopPreview, {ShopItemStage} from '../../src/community/components/ShopPreview.jsx';

const mockCard = {update: jest.fn(), unmount: jest.fn()};
const mockMount = jest.fn(() => mockCard);
jest.mock('../../src/modules/rotur-ui', () => ({mountCardPreview: (...args) => mockMount(...args)}));

const viewer = {username: 'kit', displayName: 'Kit', profile: null};
const item = (type, fields = {}) => ({
    id: type,
    type,
    name: type,
    imageUrl: 'https://cdn.test/live',
    thumbUrl: '',
    posterUrl: '',
    typingText: '',
    ...fields
});
const overlay = item('overlay', {thumbUrl: 'https://cdn.test/still.png'});
const background = item('background', {posterUrl: 'https://cdn.test/poster.jpg'});
const sources = wrapper => wrapper.find('img').map(node => node.prop('src'));
const flush = async wrapper => {
    await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 0));
    });
    wrapper.update();
};

describe('shop previews', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        Object.defineProperty(HTMLMediaElement.prototype, 'muted', {configurable: true, value: true, writable: true});
        jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
        jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => null);
    });

    afterEach(() => jest.restoreAllMocks());

    test('places a nameplate behind the viewer in both previews', () => {
        const plate = item('nameplate', {thumbUrl: 'https://cdn.test/plate.png'});
        const card = mount(<ShopPreview
            item={plate}
            viewer={viewer}
        />);
        expect(card.text()).toContain('Kit');
        expect(sources(card)).toContain(plate.thumbUrl);
        const stage = mount(<ShopItemStage
            item={plate}
            viewer={viewer}
        />);
        expect(stage.text()).toContain('Kit');
        expect(sources(stage)).toContain(plate.imageUrl);
        expect(stage.find('button')).toHaveLength(0);
        expect(mockMount).not.toHaveBeenCalled();
        card.unmount();
        stage.unmount();
    });

    test('shows the still until the card is live', () => {
        const wrapper = mount(<ShopPreview
            item={overlay}
            viewer={viewer}
        />);
        expect(sources(wrapper)).toContain('https://cdn.test/still.png');
        wrapper.setProps({live: true});
        expect(sources(wrapper)).toContain('https://cdn.test/live');
        wrapper.unmount();
    });

    test('does not load a background video until the card is live', () => {
        const wrapper = mount(<ShopPreview
            item={background}
            viewer={viewer}
        />);
        expect(sources(wrapper)).toContain('https://cdn.test/poster.jpg');
        expect(wrapper.find('video').exists()).toBe(false);
        wrapper.setProps({live: true});
        expect(wrapper.find('video').prop('src')).toBe('https://cdn.test/live');
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
        wrapper.unmount();
    });

    test('shows the whole typing phrase after the name', () => {
        const wrapper = mount(
            <ShopPreview
                item={item('typing_indicator', {typingText: 'is hacking'})}
                viewer={viewer}
            />
        );
        expect(wrapper.text()).toBe('Kit is hacking');
        wrapper.unmount();
    });

    test('mounts the real profile card and pauses it from the toggle', async () => {
        const wrapper = mount(<ShopItemStage
            item={background}
            viewer={viewer}
        />);
        await flush(wrapper);
        expect(mockMount).toHaveBeenCalledTimes(1);
        expect(mockMount.mock.calls[0][1]).toMatchObject({
            background: 'https://cdn.test/live', poster: 'https://cdn.test/poster.jpg', paused: false, sample: false
        });
        expect(mockMount.mock.calls[0][1].profile.banner).toContain('/.banners/kit');
        wrapper.find('button').simulate('click');
        await flush(wrapper);
        expect(mockCard.update).toHaveBeenLastCalledWith(expect.objectContaining({paused: true}));
        wrapper.unmount();
        expect(mockCard.unmount).toHaveBeenCalledTimes(1);
    });
});
