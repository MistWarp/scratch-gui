import {BarChart3, Coins, Eye, FileText, MessageCircle, UserCog, Users} from 'lucide-react';

export const SECTIONS = [
    {key: 'overview', label: 'Overview', icon: BarChart3},
    {key: 'page', label: 'Details', icon: FileText},
    {key: 'publishing', label: 'Sharing', icon: Eye},
    {key: 'products', label: 'Earnings', icon: Coins},
    {key: 'collaboration', label: 'Team', icon: Users, ownerOnly: true},
    {key: 'activity', label: 'Feedback', icon: MessageCircle},
    {key: 'ownership', label: 'Ownership', icon: UserCog, ownerOnly: true}
];

const SECTION_ALIASES = {
    settings: 'page',
    preview: 'publishing',
    sales: 'products',
    buyers: 'products',
    team: 'collaboration',
    feedback: 'activity'
};

const FOCUS_SECTIONS = {
    bounties: 'collaboration',
    diagnostics: 'activity'
};

const isSection = value => SECTIONS.some(item => item.key === value);

export const normalizeProjectSectionParam = value => {
    if (!value) return '';
    if (FOCUS_SECTIONS[value]) return value;
    const resolved = SECTION_ALIASES[value] || value;
    return isSection(resolved) ? resolved : '';
};

export const projectNavigationState = value => {
    const normalized = normalizeProjectSectionParam(value);
    return {
        section: FOCUS_SECTIONS[normalized] || normalized || 'overview',
        focus: FOCUS_SECTIONS[normalized] ? normalized : ''
    };
};

export const sectionsForRole = role => SECTIONS.filter(item => !item.ownerOnly || role === 'owner');

export const manageProjectPath = (id, section = '') => (
    `/mystuff/project/${id}${section && section !== 'overview' ? `?section=${section}` : ''}`
);
