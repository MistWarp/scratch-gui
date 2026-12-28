import {local} from '../../modules/storage';

export const REPO_DIR = '/repo';

const AUTHOR_KEY = 'mw:git-author';

export const getDefaultAuthor = () => {
    try {
        const saved = JSON.parse(local.readString(AUTHOR_KEY) || 'null');
        if (saved && typeof saved.name === 'string' && typeof saved.email === 'string') {
            return saved;
        }
    } catch (e) {
        return {name: 'User', email: 'user@example.com'};
    }
    return {name: 'User', email: 'user@example.com'};
};

export const setDefaultAuthor = author => {
    local.writeJSON(AUTHOR_KEY, author);
};
