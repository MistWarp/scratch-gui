import loadOnce from './load-once.js';

const rotur = () => import('scratch-vm/src/extensions/rotur/index');
const games = () => import('scratch-vm/src/extensions/mistwarp_games/index');
const from = (load, name) => loadOnce(load, module => module.default[name]);

const extensions = {
    coreExample: loadOnce(() => import('scratch-vm/src/blocks/scratch3_core_example')),
    pen: loadOnce(() => import('scratch-vm/src/extensions/scratch3_pen/index')),
    wedo2: loadOnce(() => import('scratch-vm/src/extensions/scratch3_wedo2/index')),
    music: loadOnce(() => import('scratch-vm/src/extensions/scratch3_music/index')),
    microbit: loadOnce(() => import('scratch-vm/src/extensions/scratch3_microbit/index')),
    text2speech: loadOnce(() => import('scratch-vm/src/extensions/scratch3_text2speech/index')),
    translate: loadOnce(() => import('scratch-vm/src/extensions/scratch3_translate/index')),
    videoSensing: loadOnce(() => import('scratch-vm/src/extensions/scratch3_video_sensing/index')),
    ev3: loadOnce(() => import('scratch-vm/src/extensions/scratch3_ev3/index')),
    makeymakey: loadOnce(() => import('scratch-vm/src/extensions/scratch3_makeymakey/index')),
    boost: loadOnce(() => import('scratch-vm/src/extensions/scratch3_boost/index')),
    gdxfor: loadOnce(() => import('scratch-vm/src/extensions/scratch3_gdx_for/index')),
    patching: loadOnce(() => import('scratch-vm/src/extensions/mistwarp_patching/index')),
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
    tw: loadOnce(() => import('scratch-vm/src/extensions/tw/index'))
};

const validateProject = loadOnce(() => import('scratch-vm/src/serialization/validate-project'));
const sb2 = loadOnce(() => import('scratch-vm/src/serialization/sb2'));
const sb1 = loadOnce(
    () => import('scratch-sb1-converter'),
    module => (module.SB1File ? module : module.default)
);

export {extensions, sb1, sb2, validateProject};
