import {BitmapAdapter as V2BitmapAdapter} from '@turbowarp/scratch-svg-renderer';
import Renderer from 'scratch-render';

import VideoProvider from './video/video-provider';

const createStageRenderer = ({customStageSize: {height, width}, onHighQualityPenChanged, vm}) => {
    const renderer = new Renderer(document.createElement('canvas'), -width / 2, width / 2, -height / 2, height / 2);
    vm.setStageSize(width, height);
    vm.attachRenderer(renderer);

    // Only attach a video provider once because it is stateful
    vm.setVideoProvider(new VideoProvider());

    // Calling draw a single time before any project is loaded just makes
    // the canvas white instead of solid black–needed because it is not
    // possible to use CSS to style the canvas to have a different
    // default color
    renderer.draw();

    // tw: handle changes to high quality pen
    renderer.on('UseHighQualityRenderChanged', onHighQualityPenChanged);
};

const prepareStageRenderer = ({customStageSize, onHighQualityPenChanged, vm}) => {
    if (!vm.renderer) createStageRenderer({customStageSize, onHighQualityPenChanged, vm});
    vm.attachV2BitmapAdapter(new V2BitmapAdapter());
    return vm.renderer;
};

export {prepareStageRenderer};
