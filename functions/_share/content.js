import {apiJson, fetchJson} from './project.js';

const smallJpeg = bytes => {
    const view = new DataView(bytes.buffer);
    let i = 2;
    while (i + 9 < bytes.length && bytes[i] === 255) {
        const marker = bytes[i + 1];
        if ([192, 193, 194].includes(marker)) {
            return view.getUint16(i + 5) <= 1024 && view.getUint16(i + 7) <= 1280;
        }
        i += view.getUint16(i + 2) + 2;
    }
    return false;
};

const imageData = async response => {
    const header = response.headers.get('content-type');
    const length = Number(response.headers.get('content-length'));
    if (!response.ok || !['image/jpeg', 'image/png'].includes(header) || !length || length > 600000) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const type = bytes[0] === 255 ? 'image/jpeg' : 'image/png';
    if (type === 'image/png') {
        const view = new DataView(bytes.buffer);
        if (view.getUint32(16) > 1280 || view.getUint32(20) > 1024) return null;
    }
    if (type === 'image/jpeg' && !smallJpeg(bytes)) return null;
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    return `data:${type};base64,${btoa(binary)}`;
};

const read = url => fetch(url, {signal: AbortSignal.timeout(1800), redirect: 'manual'});

const portrait = async username => {
    if (!/^[a-z0-9_-]{1,40}$/i.test(username || '')) return null;
    const response = await read(`https://avatars.rotur.dev/${username.toLowerCase()}?app=mistwarp`);
    const target = response.headers.get('location') || '';
    const avatarUrl = /^https:\/\/cdn\.rotur\.dev\/avatars\/[a-f0-9-]+\/[a-f0-9]+-256\.jpg$/i;
    return imageData(response.status === 302 && avatarUrl.test(target) ? await read(target) : response);
};

const thumbnail = /^https:\/\/api\.mistwarp\.org\/thumbnails\/p[a-z0-9]+\.png(?:\?v=\d+)?$/i;

const covers = async (projects, limit) => {
    if (!Array.isArray(projects)) return [];
    const visible = projects.filter(p => p?.shared === true && p.visibility === 'public' &&
        !p.moderationHidden && typeof p.thumbUrl === 'string' && thumbnail.test(p.thumbUrl));
    const images = await Promise.all(visible.slice(0, limit).map(async project => {
        try {
            const response = await read(project.thumbUrl);
            if (Number(response.headers.get('content-length')) < 2000) return null;
            const image = await imageData(response);
            return image ? {image, title: project.title, owner: project.owner} : null;
        } catch {
            return null;
        }
    }));
    return images.filter(Boolean);
};

export const content = async (path, meta) => {
    if (path === '/' || path === '/explore') {
        const data = await apiJson(path === '/' ? '/projects/featured' : '/explore?sort=trending&limit=6');
        return {covers: await covers(data?.projects, 6)};
    }
    if (path === '/stats') return {stats: await apiJson('/stats?days=30')};
    if (path === '/leaderboard') {
        const data = await fetchJson('https://api.rotur.dev', '/stats/followers?max=3&app=mistwarp');
        const leaders = Array.isArray(data) ? data.slice(0, 3) : [];
        return {leaders: await Promise.all(leaders.map(async user => ({
            username: user.username,
            followers: user.follower_count,
            icon: await portrait(user.username).catch(() => null)
        })))};
    }
    if (path === '/roadmap') return {ideas: (await apiJson('/roadmap'))?.ideas};
    if (path === '/themes') {
        const data = await fetchJson('https://theme.mistwarp.org/api', '/themes?limit=6');
        return {themes: data?.themes};
    }
    const [avatar, projects] = await Promise.all([portrait(meta.avatar).catch(() => null), covers(meta.projects, 3)]);
    return {portrait: avatar, covers: projects};
};
