import {createFramedBackpack} from '../../modules/framed-backpack';
import {guestSettings} from '../../modules/locked-editor';

let backpack;

const framedBackpack = () => {
    if (typeof backpack === 'undefined') backpack = guestSettings() ? createFramedBackpack() : null;
    return backpack;
};

export {framedBackpack};
