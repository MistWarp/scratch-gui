import {openCategory} from '../../../src/lib/extension-blocks.js';
import {getActiveWorkspace} from '../../../src/modules/blocks-registry';

jest.mock('../../../src/modules/blocks-registry', () => ({getActiveWorkspace: jest.fn()}));

test('waits for the category to exist, and opens it again when an update undoes that', async () => {
    const category = {id_: 'clock', item_: {scrollIntoView: jest.fn()}};
    const toolbox = {
        categoryMenu_: {categories_: []},
        setSelectedCategoryById: jest.fn(),
        setSelectedItem: jest.fn(item => {
            if (toolbox.setSelectedItem.mock.calls.length > 1) toolbox.selectedItem_ = item;
        })
    };
    getActiveWorkspace.mockReturnValueOnce(null).mockReturnValue({toolbox_: toolbox});
    setTimeout(() => toolbox.categoryMenu_.categories_.push(category), 250);
    expect(await openCategory('clock')).toBe(true);
    expect(toolbox.setSelectedItem).toHaveBeenCalledTimes(2);
    expect(toolbox.selectedItem_).toBe(category);
    expect(category.item_.scrollIntoView).toHaveBeenCalled();
});

test('gives up on a category that never comes', async () => {
    getActiveWorkspace.mockReturnValue(null);
    expect(await openCategory('clock', 2)).toBe(false);
});
