const TIERS = ['Free', 'Lite', 'Plus', 'Pro'];

const TIER_COLORS = {
    Free: ['#1557ff', '#00a2ff'],
    Lite: ['#00805a', '#10c77e'],
    Plus: ['#e0005a', '#ff6a2b'],
    Pro: ['#5b16f5', '#d01cf5']
};

const tierStyle = tier => {
    const [start, end] = TIER_COLORS[tier] || TIER_COLORS.Free;
    return {'--tier': start, '--tier-end': end};
};

export {TIERS, tierStyle};
