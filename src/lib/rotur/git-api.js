import Bowser from 'bowser';
import {createDeviceSignIn} from '../../modules/device-sign-in';
import {local} from '../../modules/storage';

const GIT_HOST = 'https://git.rotur.dev';

// The Git endpoints allow exactly Content-Type, Authorization, User-Agent and
// Git-Protocol. isomorphic-git sends Git-Protocol on every request because it
// defaults to protocolVersion 2, so that header has to stay on the allow list
// at git.rotur.dev or the preflight fails and no sync request reaches the page.
const ROTUR_GIT_SYNC_AVAILABLE = true;
// Cloning still defaults to the archive route. The REST API serves a branch as a
// zip archive with CORS open, so a clone downloads the archive and rebuilds a
// local repository from it, which is cheaper than a full clone for most
// projects. The direct route is available for pushing and pulling.
const ROTUR_GIT_DOWNLOAD_AVAILABLE = true;
const API_BASE = `${GIT_HOST}/api/v1`;

const signIn = createDeviceSignIn({
    host: GIT_HOST,
    clientId: 'mistwarp',
    storageKey: 'mw:rotur-git-token',
    store: local
});

const NOT_CONNECTED = 'Connect Rotur Git first, under Connections in Project history.';
const DISCONNECTED = 'Rotur Git ended this connection. Connect it again under Connections in Project history.';

const signedInBrowser = () => {
    const {browser, os} = Bowser.parse(navigator.userAgent);
    const system = os.name || 'unknown system';
    return `${browser.name || 'a browser'} (${system})`;
};

const ownerOf = roturUsername => (roturUsername || '').toLowerCase();
const connectGit = roturUsername => signIn.start({
    deviceName: signedInBrowser(),
    owner: ownerOf(roturUsername)
});
const disconnectGit = () => signIn.signOut();
const keepGitFor = roturUsername => signIn.keepFor(ownerOf(roturUsername));
const onGitConnectionChange = listener => signIn.subscribe(listener);
const getGitUsername = () => {
    const current = signIn.current();
    return current ? current.username : null;
};

const credentials = () => {
    const current = signIn.current();
    return current && {username: current.username, password: current.token};
};

const requireAuth = () => {
    const auth = credentials();
    if (!auth) throw new Error(NOT_CONNECTED);
    return auth;
};

const authHeader = ({username, password}) => `Basic ${btoa(`${username}:${password}`)}`;

const responseError = async response => {
    const data = await response.json().catch(() => null);
    const error = new Error((data && data.message) || `Rotur Git request failed (${response.status})`);
    error.status = response.status;
    return error;
};

const apiFetch = async (path, {method = 'GET', body} = {}) => {
    const auth = requireAuth();
    const headers = {Authorization: authHeader(auth)};
    const init = {method, headers};
    if (body) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
    }
    const response = await fetch(`${API_BASE}${path}`, init);
    if (response.status === 401) {
        signIn.forget();
        throw new Error(DISCONNECTED);
    }
    if (!response.ok) throw await responseError(response);
    if (response.status === 204) {
        return null;
    }
    return response.json();
};

const normalizeRepo = repo => ({
    name: repo.name,
    fullName: repo.full_name,
    owner: repo.owner ? repo.owner.login : null,
    description: repo.description || '',
    isPrivate: Boolean(repo.private),
    defaultBranch: repo.default_branch || 'main',
    htmlUrl: repo.html_url || `${GIT_HOST}/${repo.full_name}`,
    cloneUrl: repo.clone_url || `${GIT_HOST}/${repo.full_name}.git`,
    updatedAt: repo.updated_at || null,
    isEmpty: Boolean(repo.empty)
});

const getRepo = async (owner, name) => {
    const repo = await apiFetch(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`);
    return normalizeRepo(repo);
};

const getRemoteUrl = (owner, name) => `${GIT_HOST}/${encodeURIComponent(owner)}/${encodeURIComponent(name)}.git`;

const repoPath = (owner, name) => `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

const readRepository = async url => {
    const auth = credentials();
    const response = await fetch(url, {headers: auth ? {Authorization: authHeader(auth)} : {}});
    if (!auth || response.status !== 401) return response;
    signIn.forget();
    return fetch(url);
};

const readFetch = async path => {
    const response = await readRepository(`${API_BASE}${path}`);
    if (!response.ok) throw await responseError(response);
    return response.json();
};

// Git dates look like "2026-09-26T13:12:01+01:00" or "...Z". Converting to the
// minutes-west-of-UTC form git stores, and back again, reproduces the original
// commit object byte for byte, so rebuilt commits keep their real sha.
const timezoneOffsetFromDate = date => {
    const match = /([+-])(\d{2}):(\d{2})$/.exec(String(date));
    if (!match) return 0;
    const minutes = (Number(match[2]) * 60) + Number(match[3]);
    return match[1] === '+' ? -minutes : minutes;
};

const toGitAuthor = (person, date) => ({
    name: (person && person.name) || '',
    email: (person && person.email) || '',
    timestamp: Math.floor(new Date(date).getTime() / 1000),
    timezoneOffset: timezoneOffsetFromDate(date)
});

const getCommit = async (owner, name, sha) => {
    const data = await readFetch(`${repoPath(owner, name)}/git/commits/${sha}`);
    const commit = data.commit || {};
    const author = commit.author || data.author || {};
    const committer = commit.committer || data.committer || {};
    return {
        sha: data.sha || sha,
        parents: (data.parents || []).map(parent => parent.sha || parent),
        message: commit.message || '',
        author: toGitAuthor(author, author.date || commit.author_date),
        committer: toGitAuthor(committer, committer.date || commit.committer_date)
    };
};

const TREE_PAGE_SIZE = 500;

// The tree endpoint is recursive and paginated: keep asking until a page comes
// back short, so a large repository is read in full rather than truncated.
const getTree = async (owner, name, sha) => {
    const entries = [];
    for (let page = 1; page <= 200; page++) {
        const data = await readFetch(
            `${repoPath(owner, name)}/git/trees/${sha}?recursive=true&page=${page}&per_page=${TREE_PAGE_SIZE}`
        );
        const batch = data.tree || [];
        for (const entry of batch) {
            entries.push({
                path: entry.path,
                mode: entry.mode,
                type: entry.type,
                sha: entry.sha,
                size: entry.size
            });
        }
        if (batch.length < TREE_PAGE_SIZE) break;
    }
    return entries;
};

const COMMITS_PAGE_SIZE = 100;

// Commits on one branch, newest first, as the repository page lists them.
const listCommits = async ({owner, name, sha, page = 1, limit = COMMITS_PAGE_SIZE} = {}) => {
    const query = `page=${page}&limit=${limit}${sha ? `&sha=${encodeURIComponent(sha)}` : ''}`;
    const data = await readFetch(`${repoPath(owner, name)}/commits?${query}`);
    return (data || []).map(commit => ({
        sha: commit.sha,
        parents: (commit.parents || []).map(parent => parent.sha || parent),
        message: (commit.commit && commit.commit.message) || ''
    }));
};

const getBlob = async (owner, name, sha) => {
    const data = await readFetch(`${repoPath(owner, name)}/git/blobs/${sha}`);
    return {
        sha: data.sha,
        size: data.size,
        bytes: data.encoding === 'base64' ?
            Uint8Array.from(atob(data.content), c => c.charCodeAt(0)) :
            new TextEncoder().encode(data.content)
    };
};

const listBranches = async (owner, name) => {
    const data = await readFetch(`${repoPath(owner, name)}/branches`);
    return (data || []).map(branch => ({
        name: branch.name,
        sha: branch.commit && branch.commit.id
    })).filter(branch => branch.name && branch.sha);
};

const getArchiveUrl = (owner, name, ref) =>
    `${API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}` +
    `/archive/${encodeURIComponent(ref)}.zip`;

const fetchArchive = async (owner, name, ref) => {
    const response = await readRepository(getArchiveUrl(owner, name, ref));
    if (!response.ok) {
        const error = new Error(`Rotur Git could not serve ${owner}/${name} at ${ref} (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return response.arrayBuffer();
};

// Gitea's archive endpoint needs an explicit ref. Use the repository's default
// branch when signed in, and fall back to the two names new repos use.
const downloadArchive = async (owner, name, ref) => {
    if (ref) {
        return {bytes: await fetchArchive(owner, name, ref), branch: ref};
    }
    try {
        const repo = await getRepo(owner, name);
        const branch = repo.defaultBranch || 'main';
        return {bytes: await fetchArchive(owner, name, branch), branch};
    } catch (e) {
        if (e && e.status && e.status !== 401 && e.status !== 403 && e.status !== 404) {
            throw e;
        }
    }
    for (const branch of ['main', 'master']) {
        try {
            return {bytes: await fetchArchive(owner, name, branch), branch};
        } catch (e) {
            if (!e || e.status !== 404) {
                throw e;
            }
        }
    }
    throw new Error(`Rotur Git has no main or master branch for ${owner}/${name}`);
};

const isRoturGitUrl = url => {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' && parsed.host === new URL(GIT_HOST).host &&
            !parsed.username && !parsed.password;
    } catch (e) {
        return false;
    }
};

// isomorphic-git calls onAuth(url) whenever any server answers 401, so only
// answer for Rotur Git itself. Anything else gets nothing.
const getAuth = async url => {
    if (!isRoturGitUrl(url)) return {cancel: true};
    await apiFetch('/user');
    return requireAuth();
};

const parseRepoUrl = url => {
    if (!url || typeof url !== 'string') {
        return null;
    }
    if (isRoturGitUrl(url)) {
        try {
            const segments = new URL(url).pathname.split('/').filter(Boolean);
            if (segments.length >= 2) {
                const owner = decodeURIComponent(segments[0]);
                const name = decodeURIComponent(segments[1]).replace(/\.git$/i, '');
                if (owner && name) {
                    return {owner, name, fullName: `${owner}/${name}`};
                }
            }
        } catch (e) {
            return null;
        }
        return null;
    }
    const match = url.trim().match(/^([^/\s]+)\/([^/\s]+?)(?:\.git)?$/);
    if (match) {
        return {owner: match[1], name: match[2], fullName: `${match[1]}/${match[2]}`};
    }
    return null;
};

export {
    GIT_HOST,
    ROTUR_GIT_SYNC_AVAILABLE,
    ROTUR_GIT_DOWNLOAD_AVAILABLE,
    getArchiveUrl,
    downloadArchive,
    getRepo,
    getAuth,
    getGitUsername,
    getRemoteUrl,
    getCommit,
    getTree,
    getBlob,
    listBranches,
    listCommits,
    isRoturGitUrl,
    parseRepoUrl,
    connectGit,
    disconnectGit,
    keepGitFor,
    onGitConnectionChange
};
