const TIERS = ['Free', 'Lite', 'Plus', 'Pro'];

const TIER_COLORS = {
    Free: '#2f6bc4',
    Lite: '#0a7d5c',
    Plus: '#cf2560',
    Pro: '#6a35d9'
};

const tierStyle = tier => ({'--tier': TIER_COLORS[tier] || TIER_COLORS.Free});

export {TIERS, tierStyle};
