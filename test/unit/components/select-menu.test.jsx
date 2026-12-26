import React from 'react';
import {mount} from 'enzyme';
import {act} from 'react-dom/test-utils';

import SelectMenu from '../../../src/components/dropdown/select-menu.jsx';
import placeSurface from '../../../src/components/dropdown/surface-position.js';

const options = [
    {value: 'red', label: 'Red'},
    {value: 'green', label: 'Green'},
    {value: 'grey', label: 'Grey', disabled: true},
    {value: 'gold', label: 'Gold', group: 'Metals'},
    {value: 'silver', label: 'Silver', group: 'Metals'}
];
const focusedText = () => document.activeElement.textContent;

describe('SelectMenu', () => {
    let host;
    let onChange;
    let wrapper;

    const render = props => {
        wrapper = mount(
            <SelectMenu
                ariaLabel="Colour"
                options={options}
                value="green"
                onChange={onChange}
                {...props}
            />,
            {attachTo: host}
        );
    };
    const trigger = () => wrapper.find('button[role="combobox"]');
    const list = () => wrapper.find('div[role="listbox"]');
    const press = key => {
        list().simulate('keydown', {key});
        wrapper.update();
    };
    const open = () => {
        trigger().simulate('click');
        wrapper.update();
    };

    beforeEach(() => {
        host = document.createElement('div');
        document.body.appendChild(host);
        onChange = jest.fn();
    });
    afterEach(() => {
        wrapper.unmount();
        host.remove();
    });

    test('opens on the chosen option, outside the containers that could clip it', () => {
        render();
        expect(trigger().text()).toBe('Green');
        open();
        expect(trigger().prop('aria-expanded')).toBe(true);
        expect(host.contains(list().getDOMNode())).toBe(false);
        expect(focusedText()).toBe('Green');
        expect(wrapper.find('button[aria-selected=true]')).toHaveLength(1);
    });

    test('reports a new choice once, closes and gives focus back', () => {
        render();
        open();
        wrapper.find('button[role="option"]').at(0)
            .simulate('click');
        wrapper.update();
        expect(onChange.mock.calls).toEqual([['red']]);
        expect(list().exists()).toBe(false);
        expect(document.activeElement).toBe(trigger().getDOMNode());
    });

    test('choosing the current option again changes nothing', () => {
        render();
        open();
        wrapper.find('button[role="option"]').at(1)
            .simulate('click');
        wrapper.update();
        expect(onChange).not.toHaveBeenCalled();
        expect(list().exists()).toBe(false);
    });

    test('opens with an arrow key and finds options by typing', () => {
        render({value: 'red'});
        trigger().simulate('keydown', {key: 'ArrowDown'});
        wrapper.update();
        expect(focusedText()).toBe('Red');
        press('g');
        expect(focusedText()).toBe('Green');
        press('g');
        expect(focusedText()).toBe('Gold');
        press('End');
        expect(focusedText()).toBe('Silver');
        press('ArrowDown');
        expect(focusedText()).toBe('Red');
    });

    test('Escape closes only the list', () => {
        const behind = jest.fn();
        document.addEventListener('keydown', behind);
        render();
        open();
        act(() => {
            document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true, cancelable: true, key: 'Escape'
            }));
        });
        wrapper.update();
        document.removeEventListener('keydown', behind);
        expect(list().exists()).toBe(false);
        expect(behind).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(trigger().getDOMNode());
    });

    test('Tab returns to the button so focus moves on from there', () => {
        render();
        open();
        press('Tab');
        expect(list().exists()).toBe(false);
        expect(document.activeElement).toBe(trigger().getDOMNode());
    });

    test('a press outside closes it', () => {
        render();
        open();
        act(() => {
            document.body.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
        });
        wrapper.update();
        expect(list().exists()).toBe(false);
    });

    test('a press on its own label closes it instead of opening it again', () => {
        const label = document.createElement('label');
        label.htmlFor = 'colour';
        document.body.appendChild(label);
        render({id: 'colour'});
        open();
        act(() => {
            label.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
            label.click();
        });
        wrapper.update();
        label.remove();
        expect(list().exists()).toBe(false);
    });

    test('names a group once above its options', () => {
        render();
        open();
        expect(list().text()
            .match(/Metals/g)).toHaveLength(1);
    });

    test('has nothing to open without options', () => {
        render({options: []});
        expect(trigger().prop('disabled')).toBe(true);
    });
});

describe('dropdown position', () => {
    const view = {height: 600, width: 800};
    const place = (anchor, size, align = 'left') => placeSurface({anchor, align, view, ...size});

    test('opens below, lined up with the chosen side', () => {
        const anchor = {bottom: 140, left: 300, right: 400, top: 100};
        expect(place(anchor, {height: 200, width: 150})).toEqual({left: 300, maxHeight: null, top: 146});
        expect(place(anchor, {height: 200, width: 150}, 'right').left).toBe(250);
    });

    test('flips above when there is more room there', () => {
        const anchor = {bottom: 560, left: 300, right: 400, top: 520};
        expect(place(anchor, {height: 200, width: 150}).top).toBe(314);
    });

    test('stays on screen and scrolls when it cannot fit', () => {
        const anchor = {bottom: 140, left: 760, right: 790, top: 100};
        expect(place(anchor, {height: 900, width: 200})).toEqual({left: 592, maxHeight: 446, top: 146});
    });
});
