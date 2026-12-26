import {
    Activity, ArrowLeftRight, Bell, Bug, Crown, Database, Eye, FolderOpen, GraduationCap, LifeBuoy, Palette,
    Settings, Shield, ShieldCheck, ShoppingBag, TrendingUp, Wallet
} from 'lucide-react';
import SECTIONS from './site-sections.js';

const SECTION_WORDS = {
    projects: 'explore games trending play',
    challenges: 'jam contest event prompt',
    studios: 'spaces groups',
    collections: 'spaces lists',
    random: 'surprise dice',
    posts: 'claw social feed news updates',
    creators: 'leaderboard top people',
    bounties: 'earn credits',
    roadmap: 'ideas votes changes',
    themes: 'looks colours colors',
    extensions: 'plugins gallery blocks',
    docs: 'help guides tutorials',
    packager: 'export app html'
};

const OTHER_PAGES = [
    {
        key: 'mystuff',
        icon: FolderOpen,
        label: 'My stuff',
        to: '/mystuff',
        words: 'drafts projects',
        account: true
    },
    {
        key: 'notifications',
        icon: Bell,
        label: 'Notifications',
        to: '/notifications',
        words: 'messages',
        account: true
    },
    {key: 'wallet', icon: Wallet, label: 'Wallet', to: '/wallet', words: 'credits purchases', account: true},
    {key: 'shop', icon: ShoppingBag, label: 'Shop', to: '/shop', words: 'buy credits'},
    {key: 'perks', icon: Crown, label: 'Memberships', to: '/perks', words: 'perks upgrade'},
    {key: 'settings', icon: Settings, label: 'Settings', to: '/settings', words: 'preferences options'},
    {
        key: 'appearance',
        icon: Palette,
        label: 'Theme settings',
        to: '/settings',
        words: 'dark light appearance'
    },
    {
        key: 'privacy',
        icon: Eye,
        label: 'Privacy settings',
        to: '/settings?section=privacy',
        words: 'profile comments',
        account: true
    },
    {
        key: 'safety',
        icon: Shield,
        label: 'Safety settings',
        to: '/settings?section=safety',
        words: 'permissions',
        account: true
    },
    {
        key: 'data',
        icon: Database,
        label: 'Your data',
        to: '/settings?section=data',
        words: 'export',
        account: true
    },
    {key: 'stats', icon: TrendingUp, label: 'Stats', to: '/stats', words: 'numbers statistics'},
    {
        key: 'compare',
        icon: ArrowLeftRight,
        label: 'Compare with Scratch',
        to: '/compare',
        words: 'turbowarp difference'
    },
    {key: 'bug', icon: Bug, label: 'Report a bug', to: '/roadmap?new=bug', words: 'feedback problem'},
    {key: 'support', icon: LifeBuoy, label: 'Support', to: '/support', words: 'help contact'},
    {
        key: 'trust',
        icon: ShieldCheck,
        label: 'Trust, privacy, and terms',
        to: '/trust',
        words: 'rules safety'
    },
    {key: 'status', icon: Activity, label: 'Service status', to: '/status', words: 'down outage'},
    {
        key: 'classroom',
        icon: GraduationCap,
        label: 'Classroom for schools',
        to: '/classroom/about',
        words: 'teacher students',
        classroom: true
    }
];

const SITE_PAGES = SECTIONS.flatMap(section => section.pages.map(page => ({
    ...page,
    label: page.key === 'projects' ? section.label : page.label,
    words: SECTION_WORDS[page.key]
}))).concat(OTHER_PAGES);

const MAX_PAGES = 3;
const splitWords = value => String(value || '').toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);

const findPages = (query, {classroom = false, signedIn = false, translate = label => label} = {}) => {
    const wanted = splitWords(query);
    if (!wanted.length) return [];
    const startsIn = words => wanted.every(part => words.some(word => word.startsWith(part)));
    const matches = SITE_PAGES
        .filter(page => (signedIn || !page.account) && (classroom || !page.classroom))
        .map(page => ({...page, name: translate(page.label)}))
        .map(page => {
            const names = splitWords(page.name).concat(splitWords(page.label));
            if (startsIn(names)) return {page, score: 2};
            return {page, score: startsIn(names.concat(splitWords(page.words))) ? 1 : 0};
        })
        .filter(({score}) => score);
    return matches.sort((a, b) => b.score - a.score).slice(0, MAX_PAGES)
        .map(({page}) => page);
};

export {findPages};
export default SITE_PAGES;
