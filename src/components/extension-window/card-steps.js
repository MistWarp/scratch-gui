const center = box => box.left + (box.width / 2);

const nearestCard = (cards, from, key) => {
    const index = cards.indexOf(from);
    const start = from.getBoundingClientRect();
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
        const isBackwards = (key === 'ArrowLeft') !== (getComputedStyle(from).direction === 'rtl');
        return cards[index + (isBackwards ? -1 : 1)] || null;
    }
    const isUp = key === 'ArrowUp';
    let best = null;
    for (const card of isUp ? cards.slice(0, index).reverse() : cards.slice(index + 1)) {
        const box = card.getBoundingClientRect();
        if (isUp ? box.bottom > start.top : box.top < start.bottom) continue;
        if (best && Math.abs(box.top - best.top) > 1) break;
        const distance = Math.abs(center(box) - center(start));
        if (!best || distance < best.distance) best = {card, distance, top: box.top};
    }
    return best && best.card;
};

export default nearestCard;
