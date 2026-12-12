import React from 'react';
import ReactDOM from 'react-dom';
import MobileStageControls from '../components/mobile-stage-controls/mobile-stage-controls.jsx';
import styles from './embed-stage-controls.css';

let controlsOpen = false;
let frameFullscreen = false;
let gamepadKeys = null;
let host = null;

const inOwnFullscreen = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);

const renderStageControls = () => {
    const visible = controlsOpen && gamepadKeys && (inOwnFullscreen() || frameFullscreen);
    if (!visible) {
        if (host) {
            ReactDOM.unmountComponentAtNode(host);
            host.remove();
            host = null;
        }
        return;
    }
    if (!host) {
        host = document.createElement('div');
        host.className = styles.overlay;
        document.body.appendChild(host);
    }
    ReactDOM.render(<MobileStageControls gamepadKeys={gamepadKeys} />, host);
};

const setStageControlsKeys = keys => {
    gamepadKeys = keys;
    renderStageControls();
};

const setStageControlsState = data => {
    controlsOpen = data.open === true;
    frameFullscreen = data.frameFullscreen === true;
    renderStageControls();
};

document.addEventListener('fullscreenchange', renderStageControls);
document.addEventListener('webkitfullscreenchange', renderStageControls);

export {
    setStageControlsKeys,
    setStageControlsState
};
