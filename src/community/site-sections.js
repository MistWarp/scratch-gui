import {
    BookOpen, Bookmark, Clapperboard, Coins, Compass, Dice5, Gamepad2, Hammer, MessageCircle,
    Map as MapIcon, Newspaper, Package, Palette, Puzzle, Star, Trophy, Users
} from 'lucide-react';

const SECTIONS = [
    {
        key: 'projects',
        icon: Gamepad2,
        label: 'Projects',
        to: '/explore',
        pages: [
            {
                key: 'projects',
                icon: Compass,
                label: 'Browse',
                hint: 'Games, art and tools people have shared.',
                to: '/explore'
            },
            {
                key: 'challenges',
                icon: Trophy,
                label: 'Challenges',
                hint: 'Make something around a theme.',
                to: '/spaces?kind=challenge'
            },
            {
                key: 'studios',
                icon: Clapperboard,
                label: 'Studios',
                hint: 'Projects gathered by their curators.',
                to: '/spaces?kind=studio'
            },
            {
                key: 'collections',
                icon: Bookmark,
                label: 'Collections',
                hint: 'Lists of favourites from other people.',
                to: '/spaces?kind=collection'
            },
            {
                key: 'random',
                icon: Dice5,
                label: 'Random',
                hint: 'Roll the dice and play whatever comes up.',
                to: '/random'
            }
        ]
    },
    {
        key: 'community',
        icon: Users,
        label: 'Community',
        to: '/posts',
        pages: [
            {
                key: 'posts',
                icon: MessageCircle,
                label: 'Posts',
                hint: 'What people are talking about.',
                to: '/posts'
            },
            {
                key: 'creators',
                icon: Star,
                label: 'Creators',
                hint: 'The most followed and loved people.',
                to: '/leaderboard?board=loves'
            },
            {
                key: 'bounties',
                icon: Coins,
                label: 'Bounties',
                hint: 'Earn credits by improving projects.',
                to: '/bounties'
            },
            {
                key: 'roadmap',
                icon: MapIcon,
                label: 'Roadmap',
                hint: 'Suggest ideas and vote on what is next.',
                to: '/roadmap'
            }
        ]
    },
    {
        key: 'workshop',
        icon: Hammer,
        label: 'Workshop',
        to: '/themes',
        pages: [
            {
                key: 'themes',
                icon: Palette,
                label: 'Themes',
                hint: 'Give the editor and site a new look.',
                to: '/themes'
            },
            {
                key: 'extensions',
                icon: Puzzle,
                label: 'Extensions',
                hint: 'Add new kinds of blocks.',
                to: '/extensions'
            },
            {
                key: 'docs',
                icon: BookOpen,
                label: 'Documentation',
                hint: 'Guides for blocks, the editor and more.',
                href: '/docs/'
            },
            {
                key: 'packager',
                icon: Package,
                label: 'Packager',
                hint: 'Turn a project into an app or web page, or get one back.',
                href: '/package/'
            }
        ]
    }
];

const SPACE_PAGES = {challenge: 'challenges', collection: 'collections'};

const PAGE_PATHS = {
    '/explore': 'projects',
    '/random': 'random',
    '/posts': 'posts',
    '/leaderboard': 'creators',
    '/bounties': 'bounties',
    '/roadmap': 'roadmap',
    '/themes': 'themes',
    '/extensions': 'extensions'
};

const sectionOfPage = page => SECTIONS.find(section => section.pages.some(entry => entry.key === page)) || null;

const currentPage = (pathname, search = '') => {
    if (pathname === '/spaces') return SPACE_PAGES[new URLSearchParams(search).get('kind')] || 'studios';
    return PAGE_PATHS[pathname] || null;
};

const currentSection = (pathname, search = '') => {
    const page = currentPage(pathname, search);
    if (page) return sectionOfPage(page).key;
    const root = `/${pathname.split('/')[1]}`;
    if (['/p', '/project', '/spaces'].includes(root)) return 'projects';
    return PAGE_PATHS[root] ? sectionOfPage(PAGE_PATHS[root]).key : null;
};

const menuSections = SECTIONS.map(section => (section.key === 'community' ? {
    ...section,
    pages: [...section.pages, {
        key: 'updates',
        icon: Newspaper,
        label: 'What’s new',
        hint: 'Read release notes and check for updates.'
    }]
} : section));

export {menuSections, currentPage, currentSection, sectionOfPage};
export default SECTIONS;
