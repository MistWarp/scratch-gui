import React from 'react';
import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import SpriteFilter from '../../../src/components/sprite-selector/sprite-filter.jsx';

jest.mock('../../../src/containers/sprite-selector-item.jsx', () => props => (
    <button
        aria-pressed={props.selected}
        type="button"
        onClick={() => props.onClick(props.id)}
    >
        {props.asset ? <img
            alt=""
            src={props.asset.assetId}
        /> : null}
        {props.name}
    </button>
));
jest.mock('../../../src/lib/components/sortable-hoc.jsx', () => Component => props => (
    <Component
        {...props}
        hoveredTarget={{}}
        items={[]}
    />
));

const sprites = {
    a: {id: 'a', name: 'Pets//Café', costume: {asset: {assetId: 'image'}}},
    b: {id: 'b', name: 'Cat'},
    c: {id: 'c', name: 'Other//Cat'}
};

const openFilter = () => {
    const select = jest.fn();
    const view = mountWithIntl(<SpriteFilter
        selectedId="b"
        sprites={sprites}
        onSelectSprite={select}
    />);
    view.find('button').simulate('click');
    const type = value => view.find('input').simulate('change', {target: {value}});
    const key = (name, isComposing = false) => view.find('input').simulate('keydown', {
        key: name,
        nativeEvent: {isComposing}
    });
    return {view, select, type, key};
};

test('matches accents and folder names and ignores Enter during composition', () => {
    const {view, select, type, key} = openFilter();
    type(' CAFE ');
    expect(view.find('img').prop('src')).toBe('image');
    key('Enter', true);
    expect(select).not.toHaveBeenCalled();
    key('Enter');
    expect(select).toHaveBeenCalledWith('a');
    type('other');
    expect(view.find('button[aria-pressed]').text()).toBe('Other//Cat');
    view.unmount();
});

test('selects by ID even without a loaded costume and updates when the sprite disappears', () => {
    const {view, select, type} = openFilter();
    type('cat');
    expect(view.find('button[aria-pressed=true]').text()).toBe('Cat');
    view.find('button[aria-pressed]').last()
        .simulate('click');
    expect(select).toHaveBeenCalledWith('c');
    view.setProps({sprites: {a: sprites.a}});
    expect(view.find('[role="status"]').text()).toBe('No matching sprites');
    view.find('button[aria-label="Clear search"]').simulate('click');
    expect(view.find('input').prop('value')).toBe('');
    view.unmount();
});

test('Escape clears before closing and an empty match never changes selection', () => {
    const {view, select, type, key} = openFilter();
    type('missing');
    key('Enter');
    expect(select).not.toHaveBeenCalled();
    key('Escape');
    expect(view.find('input').prop('value')).toBe('');
    key('Escape');
    expect(view.find('input')).toHaveLength(0);
    view.unmount();
});
