import {installFramedDevices} from '../modules/device-access';
import {guestSettings} from '../modules/locked-editor';

const isInMistWarpPlayer = () => window.parent !== window &&
    /\/embed(?:\.html)?$/.test(location.pathname) &&
    new URLSearchParams(location.search).get('mw_bridge') === '1';

let devices;

const framedDevices = () => {
    if (typeof devices === 'undefined') {
        devices = guestSettings() || isInMistWarpPlayer() ? installFramedDevices() : null;
    }
    return devices;
};

export {framedDevices};
