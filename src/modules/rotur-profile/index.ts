export const ROTUR_APP_ID = 'app_1938b6a87799f862';
export const PROFILE_EDITOR = 'https://rotur.dev/account/profile?app=mistwarp#apps';

const host = 'https://avatars.rotur.dev';

const media = (prefix: string, username: string, size = 0, radius = 0) => {
    if (username.includes('~')) return '';
    const query = new URLSearchParams({app: ROTUR_APP_ID});
    if (size) query.set('s', String(size));
    if (radius) query.set('radius', String(radius));
    return `${host}/${prefix}${encodeURIComponent(username.toLowerCase())}?${query.toString()}`;
};

export const avatarUrl = (username: string, size = 0, radius = 0): string => media('', username, size, radius);
export const bannerUrl = (username: string): string => media('.banners/', username);
export const overlayUrl = (username: string): string => media('.overlay/', username);

export const scopedMedia = (source: string): string => {
    if (!source.startsWith(`${host}/`)) return source;
    const url = new URL(source);
    url.searchParams.set('app', ROTUR_APP_ID);
    return url.href;
};
