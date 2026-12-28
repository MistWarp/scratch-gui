export const STATIC_META = {
    '/': {
        title: 'MistWarp',
        description:
            'MistWarp is a powerful Scratch mod. Create, share, and explore projects on the MistWarp community.'
    },
    '/explore': {
        title: 'Explore - MistWarp',
        description: 'Explore community projects shared on MistWarp.'
    },
    '/bounties': {
        title: 'Project bounties - MistWarp',
        description: 'Earn credits by completing bounties on MistWarp community projects.'
    },
    '/themes': {
        title: 'Themes - MistWarp',
        description: 'Browse community-made editor themes for MistWarp.'
    },
    '/themes/import': {
        title: 'Add a theme - MistWarp',
        description: 'Look at a theme and add it to your MistWarp library.',
        noindex: true
    },
    '/extensions': {
        title: 'Extensions - MistWarp',
        description: 'Find, vote on and publish extensions that add new blocks to MistWarp.'
    },
    '/posts': {
        title: 'Posts - MistWarp',
        description: 'Popular posts from claw, the Rotur social network, on MistWarp.'
    },
    '/news': {
        title: 'News - MistWarp',
        description: 'Archived updates and announcements from the MistWarp team.',
        noindex: true
    },
    '/stats': {
        title: 'MistWarp stats - MistWarp',
        description: 'Public statistics about the MistWarp community.'
    },
    '/leaderboard': {
        title: 'Leaderboard - MistWarp',
        description: 'Top creators and projects on MistWarp.'
    },
    '/spaces': {
        title: 'Spaces - MistWarp',
        description: 'Browse studios, collections, and community challenges on MistWarp.'
    },
    '/compare': {
        title: 'MistWarp compared with Scratch and TurboWarp - MistWarp',
        description: 'What MistWarp adds on top of Scratch and TurboWarp: ' +
            'a built-in community, version history, faster projects, and more blocks.'
    },
    '/roadmap': {
        title: 'Roadmap - MistWarp',
        description: 'Suggest, discuss, and vote on ideas for MistWarp.'
    },
    '/trust': {
        title: 'Trust and safety - MistWarp',
        description: 'How MistWarp keeps the community safe.'
    },
    '/support': {
        title: 'Support - MistWarp',
        description: 'Get help with MistWarp.'
    },
    '/status': {
        title: 'Service status - MistWarp',
        description: 'Current status of MistWarp services.'
    },
    '/perks': {
        title: 'Membership perks - MistWarp',
        description: 'MistWarp membership plans and perks.'
    },
    '/shop': {
        title: 'Shop - MistWarp',
        description: 'Avatar overlays, backgrounds and more for your Rotur profile, from the Rotur shop.'
    },
    '/search': {
        title: 'Search - MistWarp',
        description: 'Search projects, people, and spaces on MistWarp.'
    },
    '/random': {
        title: 'Random project - MistWarp',
        description: 'Play a random project from the MistWarp community.',
        noindex: true
    },
    '/mystuff': {
        title: 'My Stuff - MistWarp',
        description: 'Your MistWarp projects and library.',
        noindex: true
    },
    '/settings': {
        title: 'Settings - MistWarp',
        description: 'Your MistWarp account settings.',
        noindex: true
    },
    '/wallet': {
        title: 'Wallet - MistWarp',
        description: 'Your Rotur credits and MistWarp purchases.',
        noindex: true
    },
    '/purchases': {
        title: 'Purchases - MistWarp',
        description: 'What you have bought on MistWarp.',
        noindex: true
    },
    '/notifications': {
        title: 'Notifications - MistWarp',
        description: 'Your MistWarp notifications.',
        noindex: true
    },
    '/admin': {
        title: 'Admin - MistWarp',
        description: 'MistWarp administration.',
        noindex: true
    },
    '/classroom': {
        title: 'Classroom - MistWarp', description: 'Classes, assignments and student projects.', noindex: true
    },
    '/classroom/about': {title: 'MistWarp Classroom', description: 'Teach creative coding with blocks.'},
    '/classroom/join': {title: 'Join a class - MistWarp', description: 'Join your MistWarp classroom.', noindex: true},
    '/classroom/claim': {
        title: 'Move classroom projects - MistWarp',
        description: 'Transfer classroom projects to a personal Rotur account.',
        noindex: true
    },
    '/classroom/school': {title: 'School - MistWarp', description: 'Manage your school and classes.', noindex: true},
    '/classroom/privacy': {title: 'Classroom privacy - MistWarp', description: 'How MistWarp protects student data.'},
    '/classroom/terms': {title: 'Classroom terms - MistWarp', description: 'Terms for schools and teachers.'},
    '/classroom/dpa': {title: 'Data processing agreement - MistWarp', description: 'Data processing for schools.'},
    '/classroom/subprocessors': {
        title: 'Subprocessors - MistWarp', description: 'Services used by MistWarp Classroom.'
    },
    '/roadmap/changes': {title: 'Recent changes - MistWarp', description: 'Updates to the MistWarp roadmap.'}
};

export const standalone = {
    editor: ['Editor', 'Build games, animations and stories with blocks.'],
    player: ['Player', 'Play Scratch projects in your browser.'],
    fullscreen: ['Fullscreen player', 'Play a project in fullscreen.'],
    embed: ['Embedded project', 'Play a MistWarp project.'],
    addons: ['Addon settings', 'Customize the MistWarp editor.'],
    credits: ['Credits', 'Meet the people behind MistWarp.'],
    privacy: ['Privacy policy', 'How MistWarp handles your data.'],
    package: ['Packager', 'Turn a project into a website or desktop app.'],
    unpackage: ['Unpackager', 'Recover the project inside a packaged app.'],
    docs: ['Documentation', 'Guides and reference for MistWarp.']
};

export const fileName = path => path.slice(1).replace(/\//g, '-') || 'home';

export const staticPath = path => {
    if (STATIC_META[path]) return path;
    if (path.startsWith('/classroom/')) {
        const section = path.split('/').slice(0, 3)
            .join('/');
        return ['/classroom/join', '/classroom/claim'].includes(section) ? section : '/classroom';
    }
    if (path.startsWith('/mystuff/')) return '/mystuff';
    if (path === '/news/manage') return '/news';
    if (/^\/spaces\/[^/]+\/manage$/.test(path)) return '/spaces';
    return null;
};

const livePages = new Set(['/', '/explore', '/stats', '/leaderboard', '/roadmap', '/themes']);

export const cardPath = path => {
    if (livePages.has(path)) return `/card.png?path=${encodeURIComponent(path)}`;
    if (/^\/themes\/[^/]+$/.test(path) && path !== '/themes/import') {
        return `https://theme.mistwarp.org/pictures/${path.slice(8)}/editor.png`;
    }
    if (/^\/users\/[^/]*(?:~|%7e)/i.test(path)) return '/og/classroom.png';
    const fixed = staticPath(path);
    if (fixed) return `/og/${fileName(fixed)}.png`;
    if (/^\/(extensions|news|posts|spaces|users|roadmap|bounties|project|p)\//.test(path)) {
        return `/card.png?path=${encodeURIComponent(path)}`;
    }
    return '/og/home.png';
};
