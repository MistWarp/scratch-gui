import scratchThemeApi, {shareableTheme} from '../scratch-theme-api.js';
import {isSplitEditor} from '../account/origins.js';
import * as accountBridge from '../account/bridge.js';
import {getState, login, subscribe} from '../rotur/identity.js';
import {customThemeManager} from './custom-themes.js';

const signedIn = () => Boolean(getState().user);

const ensureSignedIn = async () => {
    if (!signedIn()) await login();
};

const asAccount = (action, args, direct) => (isSplitEditor() ?
    accountBridge.call('themes', {action, ...args}) :
    direct());

const likedThemes = () => (signedIn() ?
    asAccount('liked', {}, () => scratchThemeApi.likedThemes()) :
    Promise.resolve([]));

const likeTheme = async id => {
    await ensureSignedIn();
    return asAccount('like', {id}, () => scratchThemeApi.likeTheme(id));
};

const savedTheme = id => customThemeManager.getAllThemes().find(theme => theme.sourceId === id) || null;

const saveTheme = async listing => {
    const saved = savedTheme(listing.id);
    if (saved) return saved;
    const {theme} = await scratchThemeApi.downloadTheme(listing.id);
    return customThemeManager.addFromExportData(theme, {
        name: listing.name,
        description: listing.description,
        author: listing.owner,
        sourceId: listing.id
    });
};

const shareTheme = async customTheme => {
    await ensureSignedIn();
    const {theme, wallpaperLeftOut} = shareableTheme(customTheme.export());
    const listing = {name: customTheme.name, description: customTheme.description || '', theme};
    const created = await asAccount('share', listing, () => scratchThemeApi.createTheme(listing));
    customThemeManager.updateTheme(customTheme.uuid, {sourceId: created.theme.id});
    return {id: created.theme.id, wallpaperLeftOut};
};

const followIdentity = handler => {
    const unsubscribe = subscribe(handler);
    handler(getState());
    return unsubscribe;
};

const listThemes = sort => scratchThemeApi.themes({sort}).then(({themes}) => themes);

export {
    followIdentity,
    likeTheme,
    likedThemes,
    listThemes,
    saveTheme,
    savedTheme,
    shareTheme,
    signedIn
};
