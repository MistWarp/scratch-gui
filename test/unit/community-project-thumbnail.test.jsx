import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';

import ProjectThumbnail, {fallbackTitle} from '../../src/community/components/ProjectThumbnail.jsx';

describe('ProjectThumbnail', () => {
    test('only adds an ellipsis when the fallback title is truncated', () => {
        expect(fallbackTitle('Cat')).toBe('Cat');
        expect(fallbackTitle('Platformer')).toBe('Platf…');
    });

    test('retries after the thumbnail URL changes', () => {
        const wrapper = mount(<ProjectThumbnail project={{title: 'Game', thumbUrl: '/old.png'}} />);
        act(() => wrapper.find('img').prop('onError')({}));
        wrapper.update();
        expect(wrapper.find('img')).toHaveLength(0);

        act(() => {
            wrapper.setProps({project: {title: 'Game', thumbUrl: '/new.png'}});
        });
        wrapper.update();

        expect(wrapper.find('img').prop('src')).toBe('/new.png');
    });
});

test('plays on hover and falls back to the poster if motion fails', () => {
    const media = window.matchMedia;
    window.matchMedia = () => ({matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn()});
    const thumbUrl = 'https://api.mistwarp.org/thumbnails/p.png?v=1&animated=1&k=abc';
    const wrapper = mount(<article><ProjectThumbnail project={{thumbUrl}} /></article>);
    const card = wrapper.getDOMNode();
    const source = () => wrapper.update().find('img')
        .prop('src');
    try {
        expect(source()).toBe(`${thumbUrl}&w=480`);
        act(() => {
            card.dispatchEvent(new Event('mouseenter'));
        });
        expect(source()).toBe(`${thumbUrl}&play=1`);
        act(() => {
            card.dispatchEvent(new Event('mouseleave'));
        });
        expect(source()).toBe(`${thumbUrl}&w=480`);
        act(() => {
            card.dispatchEvent(new Event('mouseenter'));
        });
        wrapper.update();
        act(() => wrapper.find('img').prop('onError')({}));
        expect(source()).toBe(`${thumbUrl}&w=480`);
    } finally {
        wrapper.unmount();
        window.matchMedia = media;
    }
});
