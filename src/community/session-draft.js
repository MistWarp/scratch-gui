import {session} from '../modules/storage';

// Unsent composer text kept for the browser tab, so a reload or a detour does not lose it.
const PREFIX = 'mw-community-draft:';

export const readSessionDraft = key => {
    if (!key) return '';
    return session.readString(PREFIX + key) || '';
};

export const writeSessionDraft = (key, value) => {
    if (!key) return;
    if (value) session.writeString(PREFIX + key, String(value));
    else session.remove(PREFIX + key);
};

const randomNonce = () => {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
};

export const draftNonce = key => {
    const name = `${PREFIX}${key}:nonce`;
    const known = session.readString(name);
    if (known) return known;
    const nonce = randomNonce();
    session.writeString(name, nonce);
    return nonce;
};

export const clearDraftNonce = key => {
    if (key) session.remove(`${PREFIX}${key}:nonce`);
};

export const readThreadDraft = key => {
    if (!key) return null;
    try {
        const saved = JSON.parse(session.readString(`${PREFIX}${key}:thread`) || 'null');
        return saved && Array.isArray(saved.parts) && saved.parts.length ? saved : null;
    } catch (e) {
        return null;
    }
};

export const writeThreadDraft = (key, thread) => {
    if (!key) return;
    if (thread) session.writeString(`${PREFIX}${key}:thread`, JSON.stringify(thread));
    else session.remove(`${PREFIX}${key}:thread`);
};
