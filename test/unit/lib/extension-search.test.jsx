import React from 'react';
import {FormattedMessage, IntlProvider} from 'react-intl';
import extensions from '../../../src/lib/libraries/extensions/index.jsx';
import {matchesExtensionQuery, messageText, rankExtension} from '../../../src/lib/libraries/extension-search.js';

const {intl} = new IntlProvider({locale: 'en', messages: {}}, {}).getChildContext();
const byId = id => extensions.find(item => item.extensionId === id);
const search = query => extensions
    .filter(item => matchesExtensionQuery(item, query, intl))
    .map(item => item.extensionId);

describe('extension library search', () => {
    test('reads built-in names written as FormattedMessage elements', () => {
        expect(messageText(byId('pen').name, intl)).toBe('Pen');
        expect(messageText(<FormattedMessage
            defaultMessage="{name} Blocks"
            id="test.blocks"
            values={{name: 'MistWarp'}}
        />, intl)).toBe('MistWarp Blocks');
    });

    test('finds built-in extensions by name, description, tag, and id', () => {
        expect(search('pen')).toContain('pen');
        expect(search('draw with')).toContain('pen');
        expect(search('videosensing')).toContain('videoSensing');
        expect(search('rotur')).toContain('roturEconomy');
    });

    test('matches every word of the query at the start of a word', () => {
        expect(search('pen music')).toEqual([]);
        expect(search('pen')).not.toContain('mistwarpMarketplace');
        expect(search('micro:bit')).toContain('microbit');
    });

    test('ranks an exact name over a part of one, and names over descriptions', () => {
        const rank = (query, item) => rankExtension({extensionId: 'x', description: '', ...item}, query, intl);
        const ranks = [
            rank('sound', {name: 'Sound'}),
            rank('sound', {name: 'SoundUtils'}),
            rank('sound', {name: 'Better Sound'}),
            rank('db', {name: 'IndexedDB'}),
            rank('sound', {name: 'Mixer', keywords: ['sound']}),
            rank('sound', {name: 'Mixer', description: 'Changes the sound'})
        ];
        expect(ranks).toEqual([0, 1, 2, 3, 4, 5]);
        expect(rank('indexed db', {name: 'IndexedDB'})).toBe(0);
        expect(rank('sound', {name: 'Pen'})).toBe(-1);
    });
});
