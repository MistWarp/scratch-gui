import {getActiveWorkspace} from '../modules/blocks-registry';

export const selectCategory = id => {
    const workspace = getActiveWorkspace();
    const toolbox = workspace && workspace.toolbox_;
    if (!toolbox) return;
    const category = toolbox.categoryMenu_.categories_.find(item => item.id_ === id);
    if (!category || category === toolbox.selectedItem_) {
        toolbox.setSelectedCategoryById(id);
        return;
    }
    toolbox.setSelectedItem(category);
    if (category.item_) category.item_.scrollIntoView({block: 'nearest'});
};
