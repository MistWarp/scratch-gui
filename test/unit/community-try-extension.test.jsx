import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import TryExtension from '../../src/community/components/extensions/TryExtension.jsx';

const realMatchMedia = window.matchMedia;
const listeners = new Set();
let isNarrow = false;

const resize = (wrapper, next) => {
    act(() => {
        isNarrow = next;
        listeners.forEach(listener => listener());
    });
    wrapper.update();
};
const open = () => mount(
    <TryExtension
        name="Shaders"
        onVersionChange={() => {}}
        version="1"
        versions={[{url: 'https://example.com/shaders.js', version: '1'}]}
    />
);
const frameOf = wrapper => wrapper.getDOMNode().querySelector('iframe');

beforeEach(() => {
    listeners.clear();
    window.matchMedia = () => ({
        get matches () {
            return isNarrow;
        },
        addEventListener: (type, listener) => listeners.add(listener),
        removeEventListener: (type, listener) => listeners.delete(listener)
    });
});
afterEach(() => {
    window.matchMedia = realMatchMedia;
});

test('an open workspace is kept when the window narrows', () => {
    isNarrow = false;
    const wrapper = open();
    const frame = frameOf(wrapper);
    expect(frame).not.toBeNull();
    resize(wrapper, true);
    expect(frameOf(wrapper)).toBe(frame);
    wrapper.unmount();
});

test('a phone waits to be asked, and turning it keeps the workspace', () => {
    isNarrow = true;
    const wrapper = open();
    expect(frameOf(wrapper)).toBeNull();
    resize(wrapper, false);
    const frame = frameOf(wrapper);
    expect(frame).not.toBeNull();
    resize(wrapper, true);
    expect(frameOf(wrapper)).toBe(frame);
    wrapper.unmount();
});
