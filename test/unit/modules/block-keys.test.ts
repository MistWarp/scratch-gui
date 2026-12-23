import {expect, test} from '@jest/globals';

import {limitBlockKeys} from '../../../src/modules/blocks-registry';

test('keys only reach the blocks when they are allowed to, except Escape', () => {
    const seen: string[] = [];
    const blocks = {onKeyDown_: (event: KeyboardEvent) => {
        seen.push(event.key);
    }};
    let allowed = false;
    limitBlockKeys(blocks, () => allowed);
    limitBlockKeys(blocks, () => allowed);
    const press = (key: string) => {
        blocks.onKeyDown_(new KeyboardEvent('keydown', {key}));
    };
    press('Delete');
    press('Escape');
    allowed = true;
    press('Delete');
    expect(seen).toEqual(['Escape', 'Delete']);
});
