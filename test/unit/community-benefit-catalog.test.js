import {iconSource, mistwarpGroups} from '../../src/community/components/perks/useBenefitCatalog.js';

const tiers = ['Free', 'Lite', 'Plus', 'Pro'];

test('uses new MistWarp groups, cards and tier values without a local mapping', () => {
    const perk = {id: 'new', label: 'New perk', values: [false, false, '5 s', '15 s'], card: 'Up to {value}'};
    const groups = [{id: 'custom', title: 'New group', perks: [perk]}];
    const apps = [{id: 'other'}, {id: 'mistwarp', groups}];
    expect(mistwarpGroups({tiers, apps})).toEqual(groups);
    expect(mistwarpGroups({tiers: tiers.slice().reverse(), apps})).toBeNull();
    perk.values.pop();
    expect(mistwarpGroups({tiers, apps})).toBeNull();
});

test('only renders HTTPS and encoded SVG image sources', () => {
    expect(iconSource('https://rotur.dev/icon.png')).toBe('https://rotur.dev/icon.png');
    expect(iconSource('<svg viewBox="0 0 24 24"></svg>')).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
    expect(iconSource('javascript:alert(1)')).toBeNull();
});
