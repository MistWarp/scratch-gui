import React from 'react';
import {mount} from 'enzyme';
import {showMenu, hideMenu} from 'react-contextmenu/modules/actions';
import {
    BorderedMenuItem,
    ContextMenu,
    DangerousMenuItem,
    MenuItem
} from '../../../src/components/context-menu/context-menu.jsx';

test('arrow keys and Enter reach styled asset commands in order', () => {
    const action = jest.fn();
    const other = jest.fn();
    const host = document.body.appendChild(document.createElement('div'));
    const menu = mount(
        <ContextMenu id="assets">
            <MenuItem
                icon="duplicate"
                onClick={other}
            >Duplicate</MenuItem>
            {null}
            <BorderedMenuItem
                icon="moveToTop"
                onClick={action}
            >Move to top</BorderedMenuItem>
            <DangerousMenuItem
                icon="delete"
                onClick={other}
            >Delete</DangerousMenuItem>
        </ContextMenu>,
        {attachTo: host}
    );
    try {
        showMenu({id: 'assets', position: {x: 10, y: 10}});
        for (const keyCode of [40, 40, 13]) {
            document.dispatchEvent(new KeyboardEvent('keydown', {bubbles: true, keyCode}));
        }
        expect(action).toHaveBeenCalledTimes(1);
        expect(other).not.toHaveBeenCalled();
    } finally {
        hideMenu();
        menu.unmount();
        host.remove();
    }
});
