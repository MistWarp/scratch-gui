import {filterThemes} from '../../src/community/pages/Themes.jsx';

describe('community themes', () => {
    test('filters themes by search, appearance, and block style', () => {
        const themes = [
            {name: 'Daylight', owner: 'Mist', visual: {gui: 'light', blocks: 'three'}},
            {name: 'After dark', owner: 'Sophie', visual: {gui: 'dark', blocks: 'custom'}}
        ];
        expect(filterThemes(themes, {appearance: 'dark', blocks: 'custom', query: 'sophie'}))
            .toEqual([themes[1]]);
        expect(filterThemes(themes, {appearance: 'light'})).toEqual([themes[0]]);
    });
});
