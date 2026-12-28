import {isLoggedIn, loadRotur, ensureScopes} from './client.js';
import {PRIVATE_READS, currentScope, invokeProjectMethod} from './project-methods.js';
import {local, session} from '../../modules/storage';

const GRANTS_KEY = 'mw:rotur-grants';

const ASKED_KEY = 'mw:rotur-grants-asked';

const withoutSilentGrants = grants => {
    if (local.readString(ASKED_KEY)) return grants;
    const kept = Object.fromEntries(Object.entries(grants).map(([key, scopes]) => [
        key, Array.isArray(scopes) ? scopes.filter(scope => !PRIVATE_READS.has(scope)) : scopes
    ]));
    if (local.writeJSON(GRANTS_KEY, kept)) local.writeString(ASKED_KEY, '1');
    return kept;
};

// Per-project consent grants: {[projectKey]: string[] scopes}. The key is the
// platform project id when known, else a name-based fallback. Hosts that know
// the project (the community project page) pass meta.projectId themselves, so
// the project cannot pick which grant it reads.
const passingGrants = new Map();
const passingActivityGrants = new Map();

const isPassingProject = key => /^(?:name|id:local):/.test(key);

const readGrants = () => {
    try {
        return withoutSilentGrants(JSON.parse(local.readString(GRANTS_KEY) || '{}') || {});
    } catch (_) {
        return {};
    }
};

const writeGrants = grants => {
    local.writeJSON(GRANTS_KEY, grants);
};

const projectKey = meta => {
    if (meta && meta.projectId) {
        return `id:${meta.projectId}`;
    }
    const stored = session.readString('mw:mistwarp-current-project');
    if (stored) {
        return `id:${stored}`;
    }
    return `name:${(meta && meta.session) || ''}:${(meta && meta.name) || 'untitled'}`;
};

const grantedScopesFor = meta => {
    const key = projectKey(meta);
    const value = isPassingProject(key) ? passingGrants.get(key) : readGrants()[key];
    return Array.isArray(value) ? [...new Set(value.map(currentScope))] : [];
};

const saveGrant = (meta, scopes) => {
    const key = projectKey(meta);
    if (isPassingProject(key)) {
        passingGrants.set(key, [...new Set(scopes)]);
        return;
    }
    const grants = readGrants();
    grants[key] = [...new Set(scopes)];
    writeGrants(grants);
};

// True if every requested scope is already granted for this project.
const hasFullGrant = (meta, scopes) => {
    const granted = new Set(grantedScopesFor(meta));
    return scopes.every(scope => granted.has(scope));
};

// Broaden the session to cover the granted scopes, then persist the grant.
// Only a grant the person actually gave is saved, so unticked scopes are
// asked for again next time.
const commitGrant = async (meta, scopes) => {
    const granted = await ensureScopes(scopes, {prompt: true});
    if (granted) saveGrant(meta, [...new Set([...grantedScopesFor(meta), ...scopes])]);
    return granted;
};

// Per-project decisions on whether a project may show activity on the user's
// Rotur profile: {[projectKey]: boolean}. Global default lives in settings
// (activitySharing: 'ask' | 'all' | 'off').
const ACTIVITY_GRANTS_KEY = 'mw:rotur-activity-grants';

const readActivityGrants = () => {
    try {
        return JSON.parse(local.readString(ACTIVITY_GRANTS_KEY) || '{}') || {};
    } catch (_) {
        return {};
    }
};

const writeActivityGrants = grants => {
    local.writeJSON(ACTIVITY_GRANTS_KEY, grants);
};

// Whether an activity method (socket presence) may run right now, given the
// global mode and any remembered per-project decision. Returns true / false, or
// null when undecided (the caller should ask and then persist a decision).
const activityAllowed = (mode, key) => {
    if (mode === 'off') {
        return false;
    }
    if (mode === 'all') {
        return true;
    }
    const value = isPassingProject(key) ? passingActivityGrants.get(key) : readActivityGrants()[key];
    return typeof value === 'boolean' ? value : null;
};

const rememberActivityDecision = (key, allowed) => {
    if (isPassingProject(key)) {
        passingActivityGrants.set(key, allowed);
        return;
    }
    const grants = readActivityGrants();
    grants[key] = allowed;
    writeActivityGrants(grants);
};

const isActivityMethod = method => (
    method === 'socket.addActivity' ||
    method === 'socket.setStatus' ||
    method === 'socket.removeActivity'
);

// Run an allowlisted Rotur method (see project-methods.js) on the shared
// client. The token lives inside the client and is never returned. Anything
// outside the allowlist, such as "_http.getToken", is rejected.
const forgetProjectGrants = () => {
    passingGrants.clear();
    passingActivityGrants.clear();
    writeGrants({});
    writeActivityGrants({});
};

const callRotur = async (method, args) => {
    if (!isLoggedIn()) {
        throw new Error('Log in to Rotur to use this block');
    }
    const rotur = await loadRotur();
    if (!rotur.loggedIn) {
        throw new Error('Log in to Rotur to use this block');
    }
    return invokeProjectMethod(rotur, method, args || []);
};

export {
    forgetProjectGrants,
    grantedScopesFor,
    hasFullGrant,
    commitGrant,
    callRotur,
    activityAllowed,
    rememberActivityDecision,
    readActivityGrants,
    writeActivityGrants,
    isActivityMethod
};
