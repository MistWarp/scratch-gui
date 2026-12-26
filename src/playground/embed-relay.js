import {installPlayerRelay} from '../modules/player-relay';

const params = new URLSearchParams(location.search);
const fromHash = location.hash.match(/^#(?:mw-)?([A-Za-z0-9]+)/);

installPlayerRelay(window, params.get('platform_project') || params.get('mw') || (fromHash && fromHash[1]) || 'none');
