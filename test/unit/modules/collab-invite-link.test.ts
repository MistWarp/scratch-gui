import {expect, test} from '@jest/globals';
import {parseInvite} from '../../../src/modules/collab-client';

test.each([
    ['cool-cat-1', 'cool-cat-1', null],
    ['  cool-cat-1\n', 'cool-cat-1', null],
    ['https://mistwarp.org/editor?room=cool-cat-1&invite=abc', 'cool-cat-1', 'abc'],
    ['mistwarp.org/editor?room=cool-cat-1#x', 'cool-cat-1', null],
    ['https://mistwarp.org/editor?other=1', 'https://mistwarp.org/editor?other=1', null],
    ['', '', null]
])('reads %j', (text, roomId, invite) => {
    expect(parseInvite(text)).toEqual({roomId, invite});
});
