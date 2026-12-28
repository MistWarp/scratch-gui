import {useEffect, useState} from 'react';
import {TIERS} from './tiers.js';

const catalogUrl = 'https://api.rotur.dev/v3/membership/benefits';

const iconSource = icon => {
    if (icon?.startsWith('<svg ')) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(icon)}`;
    return icon?.startsWith('https://') ? icon : null;
};

const mistwarpGroups = catalog => {
    if (catalog.tiers.join() !== TIERS.join()) return null;
    const app = catalog.apps.find(item => item.id === 'mistwarp');
    if (!app?.groups?.length) return null;
    for (const group of app.groups) {
        if (!group.perks?.length || !group.title || !group.id) return null;
        for (const perk of group.perks) {
            if (!perk.id || !perk.label || !Array.isArray(perk.values) || perk.values.length !== TIERS.length ||
                !perk.values.every(value => typeof value === 'boolean' || typeof value === 'string')) return null;
        }
    }
    return app.groups;
};

const useBenefitCatalog = () => {
    const [groups, setGroups] = useState(null);
    useEffect(() => {
        const controller = new AbortController();
        fetch(catalogUrl, {credentials: 'omit', signal: controller.signal})
            .then(response => (response.ok ? response.json() : null))
            .then(data => setGroups(data && mistwarpGroups(data)))
            .catch(() => {});
        return () => controller.abort();
    }, []);
    return groups;
};

export {iconSource, mistwarpGroups};
export default useBenefitCatalog;
