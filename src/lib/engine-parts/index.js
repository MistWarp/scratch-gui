import {laterPart, onDemandPart} from '../lazy-with-retry.js';

const rotur = () => import('scratch-vm/src/extensions/rotur/index');
const games = () => import('scratch-vm/src/extensions/mistwarp_games/index');
const from = (load, name) => onDemandPart(load, module => module.default[name]);

const extensions = {
    coreExample: onDemandPart(() => import('scratch-vm/src/blocks/scratch3_core_example')),
    pen: onDemandPart(() => import('scratch-vm/src/extensions/scratch3_pen/index')),
    wedo2: onDemandPart(() => import('scratch-vm/src/extensions/scratch3_wedo2/index')),
    music: onDemandPart(() => import('scratch-vm/src/extensions/scratch3_music/index')),
    microbit: onDemandPart(() => import('scratch-vm/src/extensions/scratch3_microbit/index')),
    text2speech: onDemandPart(() => import('scratch-vm/src/extensions/scratch3_text2speech/index')),
    translate: onDemandPart(() => import('scratch-vm/src/extensions/scratch3_translate/index')),
    videoSensing: onDemandPart(() => import('scratch-vm/src/extensions/scratch3_video_sensing/index')),
    ev3: onDemandPart(() => import('scratch-vm/src/extensions/scratch3_ev3/index')),
    makeymakey: onDemandPart(() => import('scratch-vm/src/extensions/scratch3_makeymakey/index')),
    boost: onDemandPart(() => import('scratch-vm/src/extensions/scratch3_boost/index')),
    gdxfor: onDemandPart(() => import('scratch-vm/src/extensions/scratch3_gdx_for/index')),
    patching: onDemandPart(() => import('scratch-vm/src/extensions/mistwarp_patching/index')),
    rotur: from(rotur, 'RoturAccount'),
    roturEconomy: from(rotur, 'RoturEconomy'),
    roturKeys: from(rotur, 'RoturKeys'),
    roturStatus: from(rotur, 'RoturStatus'),
    roturSocial: from(rotur, 'RoturSocial'),
    roturShop: from(rotur, 'RoturShop'),
    roturGroups: from(rotur, 'RoturGroups'),
    roturFiles: from(rotur, 'RoturFiles'),
    mistwarpPlayers: from(games, 'MistWarpPlayers'),
    mistwarpMultiplayer: from(games, 'MistWarpMultiplayer'),
    mistwarpData: from(games, 'MistWarpData'),
    mistwarpMarketplace: from(games, 'MistWarpMarketplace'),
    mistwarpInventory: from(games, 'MistWarpInventory'),
    tw: onDemandPart(() => import('scratch-vm/src/extensions/tw/index'))
};

const validateProject = laterPart(() => import('scratch-vm/src/serialization/validate-project'));
const sb2 = laterPart(() => import('scratch-vm/src/serialization/sb2'));
const sb1 = laterPart(
    () => import('scratch-sb1-converter'),
    module => (module.SB1File ? module : module.default)
);

export {extensions, sb1, sb2, validateProject};
