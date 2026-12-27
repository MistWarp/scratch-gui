import React from 'react';
import {mount} from 'enzyme';

import {BackpackItem} from '../../../src/containers/backpack-item.jsx';
import DragConstants from '../../../src/lib/constants/drag-constants';

const dragTypeOf = props => {
    const onDrag = jest.fn();
    const item = mount(
        <BackpackItem
            item={{id: '1', name: 'Robot', type: 'sprite', thumbnailUrl: ''}}
            onClick={jest.fn()}
            onDrag={onDrag}
            {...props}
        />,
        {disableLifecycleMethods: true}
    );
    item.instance().handleDrag({x: 1, y: 2});
    return onDrag.mock.calls[0][0].dragType;
};

jest.mock('../../../src/components/backpack/backpack-item.jsx', () => () => null);

describe('items dragged from the backpack', () => {
    test('go into the open project', () => {
        expect(dragTypeOf({})).toBe(DragConstants.BACKPACK_SPRITE);
    });

    test('over a locked project match nothing the editor outside accepts', () => {
        expect(dragTypeOf({isForFrame: true})).toBe('FRAMED_BACKPACK');
    });
});
