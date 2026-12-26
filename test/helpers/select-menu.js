import SelectMenu from '../../src/components/dropdown/select-menu.jsx';

const findSelect = (wrapper, ariaLabel) => {
    const menus = wrapper.find(SelectMenu);
    return ariaLabel ? menus.filterWhere(menu => menu.prop('ariaLabel') === ariaLabel) : menus;
};

const optionValues = (wrapper, ariaLabel) => findSelect(wrapper, ariaLabel).prop('options')
    .map(option => option.value);

const chooseOption = (wrapper, value, ariaLabel) => {
    const index = optionValues(wrapper, ariaLabel).indexOf(value);
    findSelect(wrapper, ariaLabel).find('button[role="combobox"]')
        .simulate('click');
    wrapper.update();
    findSelect(wrapper, ariaLabel).find('button[role="option"]')
        .at(index)
        .simulate('click');
    wrapper.update();
};

export {chooseOption, findSelect, optionValues};
