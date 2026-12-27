import {getActiveWorkspace} from '../modules/blocks-registry';

export const selectCategory = id => {
    const workspace = getActiveWorkspace();
    const toolbox = workspace && workspace.toolbox_;
    if (!toolbox) return false;
    const category = toolbox.categoryMenu_.categories_.find(item => item.id_ === id);
    if (!category || category === toolbox.selectedItem_) {
        toolbox.setSelectedCategoryById(id);
        return Boolean(category);
    }
    toolbox.setSelectedItem(category);
    if (category.item_) category.item_.scrollIntoView({block: 'nearest'});
    return true;
};

const selectedCategory = () => {
    const {toolbox_: toolbox} = getActiveWorkspace() || {};
    return toolbox && toolbox.selectedItem_ && toolbox.selectedItem_.id_;
};

export const openCategory = async (id, tries = 50) => {
    for (let left = tries; left > 0; left--) {
        const selected = selectCategory(id);
        await new Promise(resolve => setTimeout(resolve, 200));
        if (selected && selectedCategory() === id) return true;
    }
    return false;
};
