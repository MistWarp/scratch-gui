import {compile} from './compiler.js';
import {validateProject} from './index.js';

const prepareToOpenProject = () => Promise.allSettled([compile(), validateProject()]);

export {prepareToOpenProject};
