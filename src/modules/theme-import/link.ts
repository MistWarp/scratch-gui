export interface ThemeLink {
    address: string;
    host: string;
    themeId: string;
    trusted: boolean;
}

const THEME_SITE = 'https://theme.mistwarp.org';
const THEME_SITES = [THEME_SITE, 'https://warptheme.mistium.com'];
const DOWNLOAD_PATH = '/api/theme/download';
const FILE_PATHS = [DOWNLOAD_PATH, '/api/theme/export'];

const parseAddress = (address: string): URL | null => {
    try {
        return new URL(address);
    } catch {
        return null;
    }
};

export const readThemeLink = (address: string): ThemeLink | null => {
    const url = parseAddress(address.trim());
    if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    if (!THEME_SITES.includes(url.origin)) {
        return {address: url.href, host: url.host, themeId: '', trusted: false};
    }
    const themeId = FILE_PATHS.includes(url.pathname) ? url.searchParams.get('uuid') ?? '' : '';
    const download = new URL(THEME_SITE);
    download.pathname = themeId ? DOWNLOAD_PATH : url.pathname;
    download.search = themeId ?
        new URLSearchParams({uuid: themeId, platform: 'mistwarp', format: 'theme'}).toString() :
        url.search;
    return {address: download.href, host: download.host, themeId, trusted: download.origin === THEME_SITE};
};
