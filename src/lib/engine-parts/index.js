import {laterPart} from '../lazy-with-retry.js';

const rotur = () => import('scratch-vm/src/extensions/rotur/index');
const games = () => import('scratch-vm/src/extensions/mistwarp_games/index');
const from = (load, name) => laterPart(load, module => module.default[name]);

const extensions = {
    coreExample: laterPart(() => import('scratch-vm/src/blocks/scratch3_core_example')),
    pen: laterPart(() => import('scratch-vm/src/extensions/scratch3_pen/index')),
    wedo2: laterPart(() => import('scratch-vm/src/extensions/scratch3_wedo2/index')),
    music: laterPart(() => import('scratch-vm/src/extensions/scratch3_music/index')),
    microbit: laterPart(() => import('scratch-vm/src/extensions/scratch3_microbit/index')),
    text2speech: laterPart(() => import('scratch-vm/src/extensions/scratch3_text2speech/index')),
    translate: laterPart(() => import('scratch-vm/src/extensions/scratch3_translate/index')),
    videoSensing: laterPart(() => import('scratch-vm/src/extensions/scratch3_video_sensing/index')),
    ev3: laterPart(() => import('scratch-vm/src/extensions/scratch3_ev3/index')),
    makeymakey: laterPart(() => import('scratch-vm/src/extensions/scratch3_makeymakey/index')),
    boost: laterPart(() => import('scratch-vm/src/extensions/scratch3_boost/index')),
    gdxfor: laterPart(() => import('scratch-vm/src/extensions/scratch3_gdx_for/index')),
    patching: laterPart(() => import('scratch-vm/src/extensions/mistwarp_patching/index')),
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
    tw: laterPart(() => import('scratch-vm/src/extensions/tw/index'))
};

const validateProject = laterPart(() => import('scratch-vm/src/serialization/validate-project'));
const sb2 = laterPart(() => import('scratch-vm/src/serialization/sb2'));
const sb1 = laterPart(
    () => import('scratch-sb1-converter'),
    module => (module.SB1File ? module : module.default)
);

export {extensions, sb1, sb2, validateProject};
