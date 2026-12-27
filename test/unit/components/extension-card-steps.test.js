import nearestCard from '../../../src/components/extension-window/card-steps.js';

const card = (left, top) => {
    const element = document.createElement('button');
    element.getBoundingClientRect = () => ({left, top, width: 100, bottom: top + 50});
    return element;
};

test('arrow keys follow what the grid looks like, across short rows', () => {
    const [a, b, c, d, e] = [card(0, 0), card(110, 0), card(220, 0), card(0, 60), card(110, 200)];
    const cards = [a, b, c, d, e];
    expect(nearestCard(cards, a, 'ArrowRight')).toBe(b);
    expect(nearestCard(cards, a, 'ArrowLeft')).toBe(null);
    expect(nearestCard(cards, c, 'ArrowDown')).toBe(d);
    expect(nearestCard(cards, d, 'ArrowDown')).toBe(e);
    expect(nearestCard(cards, e, 'ArrowUp')).toBe(d);
    expect(nearestCard(cards, b, 'ArrowUp')).toBe(null);
});
