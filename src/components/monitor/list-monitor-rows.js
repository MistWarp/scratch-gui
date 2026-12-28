import {laterComponent} from '../../lib/lazy-with-retry.js';

export default laterComponent(() => import('./list-monitor-scroller.jsx'));
