const THEME_ID = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_NAME = 100;
const MAX_DESCRIPTION = 500;
const MAX_THEME_JSON = 20000;
const RATE_WINDOW = 60;
const RATE_LIMITS = {
    liked: 20,
    like: 60,
    share: 10
};

const createFrameThemes = ({api, signedIn, now = () => Date.now() / 1000}) => {
    const recent = {liked: [], like: [], share: []};

    const allow = action => {
        if (!signedIn()) {
            throw Object.assign(new Error('Sign in with Rotur to share and like themes.'), {code: 'signed_out'});
        }
        const at = now();
        const calls = recent[action].filter(time => at - time < RATE_WINDOW);
        recent[action] = calls;
        if (calls.length >= RATE_LIMITS[action]) {
            throw Object.assign(new Error('Too many theme requests. Wait a minute and try again.'),
                {code: 'rate_limited'});
        }
        calls.push(at);
    };

    return {
        liked: () => {
            allow('liked');
            return api.likedThemes();
        },
        like: async ({id}) => {
            if (typeof id !== 'string' || !THEME_ID.test(id)) throw new Error('Unknown theme');
            allow('like');
            const {liked, likes} = await api.likeTheme(id);
            return {liked, likes};
        },
        share: async ({name, description, theme}) => {
            const valid = typeof name === 'string' && name.length <= MAX_NAME &&
                typeof description === 'string' && description.length <= MAX_DESCRIPTION &&
                theme && typeof theme === 'object' && JSON.stringify(theme).length <= MAX_THEME_JSON;
            if (!valid) throw new Error('That theme cannot be shared');
            allow('share');
            const {theme: created} = await api.createTheme({name, description, theme});
            return {theme: {id: created.id}};
        }
    };
};

export {createFrameThemes};
