import React from 'react';
import PropTypes from 'prop-types';
import {useCommunityIntl} from '../i18n.jsx';
import SelectMenu from '../../components/dropdown/select-menu.jsx';

export const useAiFilterOptions = () => {
    const {text} = useCommunityIntl();
    return [
        {value: '', label: text('Show all')},
        {value: 'hide-generated', label: text('Hide AI-made')},
        {value: 'hide-ai', label: text('Hide all AI')},
        {value: 'declared-none', label: text('Only "no AI"')}
    ];
};

const AiFilterMenu = ({align, onChange, value}) => {
    const {text} = useCommunityIntl();
    return (
        <SelectMenu
            align={align}
            ariaLabel={text('AI use')}
            value={value}
            onChange={onChange}
            options={useAiFilterOptions().map(option => (
                option.value ? option : {...option, label: text('AI: show all')}
            ))}
        />
    );
};

AiFilterMenu.propTypes = {
    align: PropTypes.oneOf(['left', 'right']),
    onChange: PropTypes.func.isRequired,
    value: PropTypes.string.isRequired
};

export default AiFilterMenu;
