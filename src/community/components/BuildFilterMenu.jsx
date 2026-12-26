import React from 'react';
import PropTypes from 'prop-types';
import {useCommunityIntl} from '../i18n.jsx';
import SelectMenu from '../../components/dropdown/select-menu.jsx';

export const useBuildFilterOptions = () => {
    const {text} = useCommunityIntl();
    return [
        {value: '', label: text('Anything')},
        {value: 'blocks', label: text('Blocks')},
        {value: 'code', label: text('Code tools')},
        {value: 'javascript', label: text('JavaScript')}
    ];
};

const BuildFilterMenu = ({align, onChange, value}) => {
    const {text} = useCommunityIntl();
    return (
        <SelectMenu
            align={align}
            ariaLabel={text('Built with')}
            value={value}
            onChange={onChange}
            options={useBuildFilterOptions().map(option => (
                option.value ? option : {...option, label: text('Built with anything')}
            ))}
        />
    );
};

BuildFilterMenu.propTypes = {
    align: PropTypes.oneOf(['left', 'right']),
    onChange: PropTypes.func.isRequired,
    value: PropTypes.string.isRequired
};

export default BuildFilterMenu;
