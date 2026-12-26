import PropTypes from 'prop-types';
import React from 'react';
import ThemeStill from '../../components/theme-still/theme-still.jsx';

const ThemePreview = ({className, label, theme}) => (theme.previewUrl ? (
    <img alt={label || ''} className={className} src={theme.previewUrl} />
) : <ThemeStill className={className} label={label} theme={theme.theme || theme} />);

ThemePreview.propTypes = {
    className: PropTypes.string,
    label: PropTypes.string,
    theme: PropTypes.object.isRequired
};

export default ThemePreview;
