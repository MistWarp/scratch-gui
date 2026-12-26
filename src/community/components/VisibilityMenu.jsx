import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import React from 'react';
import {Globe, Link as LinkIcon, Lock} from 'lucide-react';
import SelectMenu from '../../components/dropdown/select-menu.jsx';

const VisibilityMenu = ({value, onChange, disabled = false, className = ''}) => {
    const {text: communityText} = useCommunityText();
    return (
        <SelectMenu
            ariaLabel={communityText('Project visibility')}
            className={className}
            disabled={disabled}
            options={[
                {value: 'public', label: communityText('Shared'), icon: Globe},
                {value: 'unlisted', label: communityText('Unlisted'), icon: LinkIcon},
                {value: 'private', label: communityText('Unshared'), icon: Lock}
            ]}
            value={value}
            onChange={onChange}
        />
    );
};

export default VisibilityMenu;
