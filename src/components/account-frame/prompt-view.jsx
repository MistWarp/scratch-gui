import React from 'react';
import ReactDOM from 'react-dom';
import FramePrompt from './frame-prompt.jsx';
import {applyThemeVisuals, detectTheme} from '../../lib/themes/themePersistance.js';

const applyTheme = () => applyThemeVisuals(detectTheme());

const showPrompt = (root, props) => {
    ReactDOM.render(<FramePrompt {...props} />, root);
};

const clearPrompt = root => {
    ReactDOM.unmountComponentAtNode(root);
};

export {applyTheme, clearPrompt, showPrompt};
