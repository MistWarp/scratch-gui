import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage} from 'react-intl';
import {BooleanSetting} from './setting.jsx';

const EditorToggle = ({toggle, label, help, children}) => {
    const [enabled, setEnabled] = React.useState(toggle.get);
    React.useEffect(() => toggle.subscribe(setEnabled), [toggle]);
    const change = React.useCallback(event => toggle.set(event.target.checked), [toggle]);
    return (
        <>
            <BooleanSetting
                value={enabled}
                onChange={change}
                label={<FormattedMessage {...label} />}
                help={<FormattedMessage {...help} />}
            />
            {enabled && children}
        </>
    );
};

EditorToggle.propTypes = {
    children: PropTypes.node,
    toggle: PropTypes.object.isRequired,
    label: PropTypes.object.isRequired,
    help: PropTypes.object.isRequired
};

export default EditorToggle;
