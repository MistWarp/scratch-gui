import PaintEditor, {ScratchPaintReducer} from 'scratch-paint';
import {addReducer} from './added-reducers.js';

addReducer('scratchPaint', ScratchPaintReducer);

export {PaintEditor as default, ScratchPaintReducer};
