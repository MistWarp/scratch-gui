const MAX_SOURCE_BYTES = 1024 * 1024;

const firstValue = (source, key) => {
    const direct = source.match(new RegExp(`\\b${key}:\\s*(['"])([^'"\\n]{1,60})\\1`));
    return direct ? direct[2] : '';
};

const describeSource = source => ({
    blockId: firstValue(source, 'id').replace(/[^A-Za-z0-9]/g, ''),
    name: firstValue(source, 'name')
});

const nextVersion = version => {
    const parts = String(version || '').split('.');
    const last = Number(parts[parts.length - 1]);
    if (!version || !Number.isInteger(last)) return '1.0';
    return [...parts.slice(0, -1), last + 1].join('.');
};

const splitTags = value => value.split(',').map(tag => tag.trim())
    .filter(Boolean)
    .slice(0, 5);

export {MAX_SOURCE_BYTES, describeSource, nextVersion, splitTags};
