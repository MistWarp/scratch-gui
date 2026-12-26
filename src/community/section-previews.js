import api, {projectUrl} from './api';

const FRESH_MS = 5 * 60 * 1000;
const cache = new Map();

const cached = (key, load) => {
    const saved = cache.get(key);
    if (saved && Date.now() - saved.time < FRESH_MS) return saved.promise;
    const promise = load();
    cache.set(key, {promise, time: Date.now()});
    promise.catch(() => {
        if (cache.get(key)?.promise === promise) cache.delete(key);
    });
    return promise;
};

const loadThemes = () => cached('themes', async () => (await api.themes({sort: 'likes'})).themes || []);

const LOADERS = {
    projects: async () => ((await api.explore({sort: 'trending', limit: 3})).projects || []).map(project => ({
        key: project.id, name: project.title, owner: project.owner, project, to: projectUrl(project)
    })),
    community: async () => ((await api.leaderboard('loves')).users || []).slice(0, 6).map(({username}) => ({
        key: username, name: username, to: `/users/${encodeURIComponent(username)}`
    })),
    workshop: async () => (await loadThemes()).slice(0, 3).map(theme => ({
        key: theme.id, name: theme.name, owner: theme.owner, theme, to: `/themes/${encodeURIComponent(theme.id)}`
    }))
};

const loadSectionPreview = section => cached(`preview-${section}`, LOADERS[section]);
const clearSectionPreviews = () => cache.clear();

export {clearSectionPreviews, loadThemes};
export default loadSectionPreview;
