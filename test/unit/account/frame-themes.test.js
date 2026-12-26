import {createFrameThemes} from '../../../src/lib/account/frame-themes.js';

const setup = ({signedIn = true} = {}) => {
    const api = {
        likedThemes: jest.fn(async () => ['one']),
        likeTheme: jest.fn(async () => ({ok: true, liked: true, likes: 3})),
        createTheme: jest.fn(async () => ({theme: {id: 'new'}}))
    };
    return {api, themes: createFrameThemes({api, signedIn: () => signedIn, now: () => 1000})};
};

test('shares and likes as the signed-in account', async () => {
    const {api, themes} = setup();
    await expect(themes.liked()).resolves.toEqual(['one']);
    await expect(themes.like({id: 'theme-1'})).resolves.toEqual({liked: true, likes: 3});
    const theme = {gui: 'dark'};
    await expect(themes.share({name: 'Mine', description: '', theme, extra: 1})).resolves.toEqual({theme: {id: 'new'}});
    expect(api.createTheme).toHaveBeenCalledWith({name: 'Mine', description: '', theme});
});

test('refuses anything that is not a theme', async () => {
    const {api, themes} = setup();
    await expect(themes.like({id: '../user'})).rejects.toThrow('Unknown theme');
    for (const args of [
        {name: 1, description: '', theme: {}},
        {name: 'a'.repeat(101), description: '', theme: {}},
        {name: 'Mine', description: '', theme: null},
        {name: 'Mine', description: '', theme: {wallpaper: 'a'.repeat(20000)}}
    ]) {
        await expect(themes.share(args)).rejects.toThrow('cannot be shared');
    }
    expect(api.likeTheme).not.toHaveBeenCalled();
    expect(api.createTheme).not.toHaveBeenCalled();
});

test('needs an account, and slows down floods', async () => {
    const out = setup({signedIn: false});
    await expect(out.themes.share({name: 'Mine', description: '', theme: {}})).rejects.toMatchObject({code: 'signed_out'});
    const {api, themes} = setup();
    for (let i = 0; i < 10; i++) await themes.share({name: 'Mine', description: '', theme: {}});
    await expect(themes.share({name: 'Mine', description: '', theme: {}})).rejects.toMatchObject({code: 'rate_limited'});
    expect(api.createTheme).toHaveBeenCalledTimes(10);
});
