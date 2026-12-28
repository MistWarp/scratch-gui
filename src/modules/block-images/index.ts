import type * as Renderer from './render';

export {installImageMenu} from './menu';
export const loadBlockImages = (): Promise<typeof Renderer> => import('./render');
