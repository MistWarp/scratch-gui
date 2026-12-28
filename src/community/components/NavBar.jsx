/* eslint-disable max-len */
import React, {useState, useEffect, useRef} from 'react';
import {Link, useLocation, useNavigate} from 'react-router-dom';
import {
    Search, Compass, Plus, FolderOpen, Bell, LogIn,
    Layers3, House, Crown, BookOpen, GraduationCap, Palette, ArrowUpRight
} from 'lucide-react';
import {useUser} from '../UserContext.jsx';
import api, {editorUrl, projectUrl} from '../api';
import {fetchNotifications} from '../../lib/rotur/client.js';
import logo from '../assets/mistwarp-logo.png';
import Avatar from './Avatar.jsx';
import setFaviconBadge from '../faviconBadge';
import {loadSession} from '../../lib/community/api.js';
import searchPath from '../search-path.js';
import {searchKeyAction} from '../search-keyboard.js';
import {initialsAvatar} from '../classroom.js';
import {useClassroomAvailable} from '../classroom-availability.js';
import {rankSections} from '../search-rank.js';
import ProjectThumbnail from './ProjectThumbnail.jsx';
import Button from './ui/Button.jsx';
import {RoturAccount} from '../../components/menu-bar/mw-rotur-account.jsx';
import {useCommunityIntl} from '../i18n.jsx';
import {loadThemes} from '../section-previews.js';
import {findPages} from '../site-pages.js';
import {currentSection} from '../site-sections.js';
import BrowseSheet from './BrowseSheet.jsx';
import SectionMenus from './SectionMenus.jsx';
import styles from './NavBar.module.css';

const spaceKindLabel = (kind, communityText) => ({
    studio: communityText('Studio'),
    challenge: communityText('Challenge'),
    collection: communityText('Collection')
}[kind] || communityText('Space'));

// A combobox: focus stays in the input and the arrow keys move the highlighted option
// (aria-activedescendant), so every quick result is reachable from the keyboard.
const SearchBox = ({className, containerRef, inputRef, query, onQuery, onFocus, onOpen, onClose, onSubmit, open, pages, projects, people, spaces, themes, searching, searchReady, searchFailed, onPage, onProject, onProfile, onSpace, onTheme, onSeeAll, placeholderLabel, searchLabel, suggestionId}) => {
    const {text: communityText} = useCommunityIntl();
    const [activeKey, setActiveKey] = useState(null);
    const sections = rankSections([
        {
            key: 'pages',
            label: 'Go to',
            match: pages.map(page => page.name),
            items: pages.map(page => ({
                key: `page-${page.key}`,
                onSelect: () => onPage(page),
                content: (
                    <>
                        <span className={styles.suggestionIcon}><page.icon size={18} /></span>
                        <span>{page.name}</span>
                        {page.external ? <ArrowUpRight className={styles.suggestionMeta} size={16} /> : null}
                    </>
                )
            }))
        },
        {
            key: 'projects',
            label: 'Projects',
            match: projects.map(project => project.title),
            items: projects.map(project => ({
                key: `project-${project.id}`,
                onSelect: () => onProject(project),
                content: (
                    <>
                        <ProjectThumbnail project={project} className={styles.suggestionThumb} fallbackClassName={styles.suggestionThumbFallback} />
                        <span>{project.title}</span>
                        <span className={styles.suggestionMeta}>{communityText('by {user}', {user: project.owner})}</span>
                    </>
                )
            }))
        },
        {
            key: 'people',
            label: 'People',
            match: people.map(person => person.username),
            items: people.map(person => ({
                key: `person-${person.username}`,
                onSelect: () => onProfile(person.username),
                content: (
                    <>
                        <Avatar username={person.username} size={26} />
                        <span>{person.username}</span>
                        <span className={styles.suggestionMeta}>{typeof person.followers === 'number' && <>{person.followers}{communityText(' followers, ')}</>}{person.projects}{communityText(' projects')}</span>
                    </>
                )
            }))
        },
        {
            key: 'spaces',
            label: 'Spaces',
            match: spaces.map(space => space.title),
            items: spaces.map(space => ({
                key: `space-${space._id}`,
                onSelect: () => onSpace(space._id),
                content: (
                    <>
                        <span className={styles.suggestionIcon}><Layers3 size={18} /></span>
                        <span>{space.title}</span>
                        <span className={styles.suggestionMeta}>{spaceKindLabel(space.kind, communityText)}{communityText(' by ')}{space.owner}</span>
                    </>
                )
            }))
        },
        {
            key: 'themes',
            label: 'Themes',
            match: themes.map(theme => theme.name),
            items: themes.map(theme => ({
                key: `theme-${theme.id}`,
                onSelect: () => onTheme(theme.id),
                content: (
                    <>
                        <span className={styles.suggestionIcon}><Palette size={18} /></span>
                        <span>{theme.name}</span>
                        <span className={styles.suggestionMeta}>{communityText('by {user}', {user: theme.owner})}</span>
                    </>
                )
            }))
        }
    ].filter(section => section.items.length), query);
    const options = sections.reduce((all, section) => all.concat(section.items), []);
    if (sections.length) {
        options.push({
            key: 'all',
            className: styles.suggestionAll,
            onSelect: onSeeAll,
            content: communityText('See all results for "{value1}"', {value1: query.trim()})
        });
    }
    const listOpen = Boolean(open && query.trim().length >= 2 && (sections.length || searching || searchReady));
    const hasOptions = listOpen && options.length > 0;
    const optionId = option => `${suggestionId}-${option.key}`;
    const activeIndex = options.findIndex(option => option.key === activeKey);
    const activeId = hasOptions && options[activeIndex] ? optionId(options[activeIndex]) : null;

    useEffect(() => {
        setActiveKey(null);
    }, [query, open]);

    useEffect(() => {
        const option = activeId && document.getElementById(activeId);
        if (option && option.scrollIntoView) option.scrollIntoView({block: 'nearest'});
    }, [activeId]);

    const handleKeyDown = event => {
        const action = searchKeyAction(event.key, activeIndex, options.length, hasOptions);
        if (!action) return;
        event.preventDefault();
        if (action.type === 'close') {
            setActiveKey(null);
            onClose();
        } else if (action.type === 'open') {
            onOpen();
        } else if (action.type === 'select') {
            options[action.index].onSelect();
        } else {
            setActiveKey(options[action.index].key);
        }
    };

    const renderOption = option => {
        const index = options.indexOf(option);
        return (
            <div
                key={option.key}
                id={optionId(option)}
                role="option"
                aria-selected={index === activeIndex}
                className={`${styles.suggestion} ${option.className || ''} ${index === activeIndex ? styles.suggestionActive : ''}`}
                // Keep focus in the input so the combobox stays in charge of the keyboard.
                onMouseDown={event => event.preventDefault()}
                onMouseMove={() => {
                    if (index !== activeIndex) setActiveKey(option.key);
                }}
                onClick={() => option.onSelect()}
            >
                {option.content}
            </div>
        );
    };

    return (<form
        className={`${styles.search} ${className}`}
        role="search"
        onSubmit={onSubmit}
        ref={containerRef}
    >
        <Search size={17} className={styles.searchIcon} />
        <input
            ref={inputRef}
            className={styles.searchInput}
            placeholder={placeholderLabel || searchLabel}
            aria-label={searchLabel}
            role="combobox"
            aria-expanded={hasOptions}
            aria-controls={hasOptions ? suggestionId : null}
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            autoComplete="off"
            value={query}
            onChange={event => onQuery(event.target.value)}
            onFocus={onFocus}
            onKeyDown={handleKeyDown}
        />
        {listOpen ? (
            <div className={styles.suggestions}>
                {searching ? <p className={styles.suggestionStatus}>{communityText('Searching…')}</p> : null}
                {!searching && searchFailed ? <p className={styles.suggestionStatus}>{communityText('Could not load quick results. Press Enter to search.')}</p> : null}
                {!searching && !searchFailed && searchReady && !sections.length ? <p className={styles.suggestionStatus}>{communityText('No quick matches. Press Enter to search everything.')}</p> : null}
                {hasOptions ? (
                    <div id={suggestionId} role="listbox" aria-label={searchLabel}>
                        {sections.map(section => (
                            <div
                                key={section.key}
                                className={styles.suggestionGroup}
                                role="group"
                                aria-labelledby={`${suggestionId}-group-${section.key}`}
                            >
                                <p className={styles.suggestionGroupLabel} id={`${suggestionId}-group-${section.key}`} role="presentation">{communityText(section.label)}</p>
                                {section.items.map(renderOption)}
                            </div>
                        ))}
                        {renderOption(options[options.length - 1])}
                    </div>
                ) : null}
            </div>
        ) : null}
    </form>);
};

const MOBILE_NAV_QUERY = '(max-width: 760px)';
const HIDE_NAV_AFTER = 120;
const SCROLL_SLOP = 6;

const NavBar = () => {
    const {text: communityText} = useCommunityIntl();
    const {user, loading, loginOrThrow, logout} = useUser();
    const {t} = useCommunityIntl();
    const [signingIn, setSigningIn] = useState(false);
    const [query, setQuery] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [projectSuggestions, setProjectSuggestions] = useState([]);
    const [spaceSuggestions, setSpaceSuggestions] = useState([]);
    const [themeSuggestions, setThemeSuggestions] = useState([]);
    const [suggestionsOpen, setSuggestionsOpen] = useState(false);
    const [suggestionsSearching, setSuggestionsSearching] = useState(false);
    const [suggestionsReady, setSuggestionsReady] = useState(false);
    const [suggestionsFailed, setSuggestionsFailed] = useState(false);
    const [accountOpen, setAccountOpen] = useState(false);
    const [unread, setUnread] = useState(0);
    const [openReports, setOpenReports] = useState(0);
    const [openErrors, setOpenErrors] = useState(0);
    const [scrolledAway, setScrolledAway] = useState(false);
    const suggestionsOpenRef = useRef(false);
    const headerRef = useRef(null);
    const navigate = useNavigate();
    const location = useLocation();
    const [browsing, setBrowsing] = useState(false);
    const browseActive = browsing || Boolean(currentSection(location.pathname, location.search));
    const desktopSearchRef = useRef(null);
    const mobileSearchRef = useRef(null);
    const desktopSearchInputRef = useRef(null);
    const mobileSearchInputRef = useRef(null);
    const loginInFlight = useRef(false);
    // The query the results page was opened with: shown in the box, but not looked up again.
    const seededQuery = useRef('');
    const releaseLogin = () => {
        loginInFlight.current = false;
    };
    const isStudent = Boolean(user && user.isStudent);
    const username = (user && user.username) || '';
    const isAdmin = Boolean(user && user.isAdmin);
    const session = username ? loadSession() : null;
    const {available: classroomAvailable} = useClassroomAvailable();
    const classroomItems = user && classroomAvailable ? [{
        key: 'classroom',
        icon: isStudent ? <BookOpen /> : <GraduationCap />,
        label: isStudent ? communityText('My class') : communityText('Classroom'),
        path: '/classroom'
    }] : [];

    useEffect(() => {
        const seeded = location.pathname === '/search' ?
            (new URLSearchParams(location.search).get('q') || '').trim() : '';
        seededQuery.current = seeded;
        setQuery(seeded);
        setSuggestions([]);
        setProjectSuggestions([]);
        setSpaceSuggestions([]);
        setThemeSuggestions([]);
        setSuggestionsOpen(false);
        setSuggestionsSearching(false);
        setSuggestionsReady(false);
        setSuggestionsFailed(false);
    }, [location.pathname, location.search]);

    useEffect(() => {
        const focusSearch = event => {
            const target = event.target;
            const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
            if ((event.key === '/' && !typing) || (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey))) {
                event.preventDefault();
                // Focus whichever search box the stylesheet is showing at this width.
                const input = [desktopSearchInputRef.current, mobileSearchInputRef.current]
                    .find(element => element && element.offsetParent !== null) || desktopSearchInputRef.current;
                input?.focus();
                setSuggestionsOpen(true);
            }
        };
        window.addEventListener('keydown', focusSearch);
        return () => window.removeEventListener('keydown', focusSearch);
    }, []);

    useEffect(() => {
        if (!username || isStudent) {
            setUnread(0);
            setOpenReports(0);
            setOpenErrors(0);
            return;
        }
        let stale = false;
        const refresh = () => {
            if (document.hidden) return;
            fetchNotifications()
                .then(items => {
                    if (!stale) setUnread(items.filter(n => !n.read).length);
                })
                .catch(() => {});
            if (isAdmin) {
                api.admin.reports()
                    .then(data => {
                        if (!stale) setOpenReports((data.reports || []).filter(r => !r.resolved).length);
                    })
                    .catch(() => {});
                api.admin.siteErrors('open')
                    .then(data => {
                        if (!stale) setOpenErrors(Number(data.openCount || 0));
                    })
                    .catch(() => {});
            }
        };
        refresh();
        const timer = setInterval(refresh, 300000);
        const onPush = () => {
            setUnread(u => (u > 0 ? u + 1 : 1));
        };
        const onRead = () => setUnread(0);
        const onRemoved = event => {
            if (event.detail && event.detail.read) {
                return;
            }
            setUnread(u => (u > 0 ? u - 1 : 0));
        };
        window.addEventListener('mw:notifications-read', onRead);
        window.addEventListener('mw:notifications-push', onPush);
        window.addEventListener('mw:notifications-removed', onRemoved);
        window.addEventListener('mw:reports-updated', refresh);
        window.addEventListener('mw:errors-updated', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            stale = true;
            clearInterval(timer);
            window.removeEventListener('mw:notifications-read', onRead);
            window.removeEventListener('mw:notifications-push', onPush);
            window.removeEventListener('mw:notifications-removed', onRemoved);
            window.removeEventListener('mw:reports-updated', refresh);
            window.removeEventListener('mw:errors-updated', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [username, isStudent, isAdmin, session]);

    useEffect(() => {
        setFaviconBadge(unread > 0);
    }, [unread]);

    useEffect(() => {
        const q = query.trim();
        if (q.length < 2 || q === seededQuery.current) {
            setSuggestions([]);
            setProjectSuggestions([]);
            setSpaceSuggestions([]);
            setThemeSuggestions([]);
            setSuggestionsSearching(false);
            setSuggestionsReady(false);
            setSuggestionsFailed(false);
            return;
        }
        let stale = false;
        setSuggestions([]);
        setProjectSuggestions([]);
        setSpaceSuggestions([]);
        setThemeSuggestions([]);
        setSuggestionsSearching(true);
        setSuggestionsReady(false);
        setSuggestionsFailed(false);
        const timer = setTimeout(() => {
            Promise.allSettled([
                api.searchUsers(q, {limit: 5}),
                api.explore({q, sort: 'relevance', limit: 5}),
                api.spaces({q, limit: 4}),
                loadThemes()
            ]).then(results => {
                if (stale) return;
                const [userResult, projectResult, spaceResult, themeResult] = results;
                const u = userResult.status === 'fulfilled' ? userResult.value : {users: []};
                const p = projectResult.status === 'fulfilled' ? projectResult.value : {projects: []};
                const s = spaceResult.status === 'fulfilled' ? spaceResult.value : {spaces: []};
                setSuggestions(u.users || []);
                setProjectSuggestions(p.projects || []);
                setSpaceSuggestions((s.spaces || []).slice(0, 4));
                const themes = themeResult.status === 'fulfilled' ? themeResult.value : [];
                setThemeSuggestions(themes
                    .filter(theme => String(theme.name).toLowerCase().includes(q.toLowerCase()))
                    .slice(0, 3));
                setSuggestionsFailed(results.slice(0, 3).every(result => result.status === 'rejected'));
                setSuggestionsSearching(false);
                setSuggestionsReady(true);
            }).catch(() => {
                if (stale) return;
                setSuggestions([]);
                setProjectSuggestions([]);
                setSpaceSuggestions([]);
                setThemeSuggestions([]);
                setSuggestionsFailed(true);
                setSuggestionsSearching(false);
                setSuggestionsReady(true);
            });
        }, 200);
        return () => {
            stale = true;
            clearTimeout(timer);
        };
    }, [query]);

    useEffect(() => {
        const close = event => {
            const outsideDesktop = desktopSearchRef.current && !desktopSearchRef.current.contains(event.target);
            const outsideMobile = mobileSearchRef.current && !mobileSearchRef.current.contains(event.target);
            if (outsideDesktop && outsideMobile) {
                setSuggestionsOpen(false);
            }
        };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, []);

    const runSearch = () => {
        setSuggestionsOpen(false);
        navigate(searchPath(query));
    };

    const submitSearch = event => {
        event.preventDefault();
        runSearch();
    };

    const doLogin = async () => {
        if (loginInFlight.current) return;
        loginInFlight.current = true;
        setSigningIn(true);
        try {
            await loginOrThrow();
        } catch (e) {
            // The standing banner reports sign-in and ban errors.
        } finally {
            releaseLogin();
            setSigningIn(false);
        }
    };

    const goToProfile = name => {
        setSuggestionsOpen(false);
        setQuery('');
        navigate(`/users/${name}`);
    };

    const goToProject = project => {
        setSuggestionsOpen(false);
        setQuery('');
        navigate(projectUrl(project));
    };

    const goToSpace = id => {
        setSuggestionsOpen(false);
        setQuery('');
        navigate(`/spaces/${id}`);
    };

    const goToTheme = id => {
        setSuggestionsOpen(false);
        setQuery('');
        navigate(`/themes/${encodeURIComponent(id)}`);
    };

    const goToPage = page => {
        setSuggestionsOpen(false);
        setQuery('');
        if (page.to) navigate(page.to);
        else if (page.external) window.open(page.href, '_blank', 'noopener');
        else window.location.assign(page.href);
    };

    const pageSuggestions = findPages(query.trim().length < 2 ? '' : query, {
        classroom: classroomAvailable,
        signedIn: Boolean(user),
        translate: communityText
    });

    const updateQuery = value => {
        seededQuery.current = '';
        setQuery(value);
        setSuggestionsOpen(true);
    };

    useEffect(() => {
        if (typeof window.matchMedia !== 'function') return;
        const phone = window.matchMedia(MOBILE_NAV_QUERY);
        let lastY = window.scrollY;
        let frame = null;
        const update = () => {
            frame = null;
            const y = Math.max(0, window.scrollY);
            const delta = y - lastY;
            const active = document.activeElement;
            const focused = Boolean(headerRef.current && active && headerRef.current.contains(active) &&
                active.matches('input, textarea, [contenteditable="true"]'));
            if (!phone.matches || y < HIDE_NAV_AFTER || suggestionsOpenRef.current || focused) {
                setScrolledAway(false);
            } else if (Math.abs(delta) > SCROLL_SLOP) {
                setScrolledAway(delta > 0);
            } else {
                return;
            }
            lastY = y;
        };
        const onScroll = () => {
            if (!frame) frame = requestAnimationFrame(update);
        };
        window.addEventListener('scroll', onScroll, {passive: true});
        if (phone.addEventListener) phone.addEventListener('change', onScroll);
        else if (phone.addListener) phone.addListener(onScroll);
        return () => {
            window.removeEventListener('scroll', onScroll);
            if (phone.removeEventListener) phone.removeEventListener('change', onScroll);
            else if (phone.removeListener) phone.removeListener(onScroll);
            if (frame) cancelAnimationFrame(frame);
        };
    }, []);

    useEffect(() => {
        suggestionsOpenRef.current = suggestionsOpen;
        if (suggestionsOpen) setScrolledAway(false);
    }, [suggestionsOpen]);

    useEffect(() => {
        setScrolledAway(false);
    }, [location.pathname]);

    useEffect(() => {
        setBrowsing(false);
    }, [location.pathname, location.search]);

    const closeBrowse = () => setBrowsing(false);

    const mobileItemClass = path => `${styles.mobileDockItem} ${
        location.pathname === path || (path !== '/' && location.pathname.startsWith(`${path}/`)) ? styles.mobileDockItemActive : ''
    }`;

    return (
        <header
            className={styles.bar}
            data-scrolled-away={scrolledAway ? 'true' : null}
            ref={headerRef}
        >
            <div className={styles.inner}>
                <div className={styles.start}>
                    <Link
                        to={isStudent ? '/classroom' : '/'}
                        className={styles.brand}
                        aria-label={communityText('MistWarp')}
                    >
                        <img
                            className={styles.logo}
                            src={logo}
                            alt=""
                        />
                        <span className={styles.brandText}>
                            <span className={styles.wordmark}>{communityText('MistWarp')}</span>
                        </span>
                    </Link>

                    {isStudent ? (
                        <nav className={styles.links} aria-label={t('nav.main')}>
                            <a href={editorUrl()} className={styles.link}>
                                <Plus size={18} aria-hidden="true" />
                                {communityText('New project')}
                            </a>
                            <Link to="/classroom" className={styles.link}>
                                <BookOpen size={18} aria-hidden="true" />
                                {communityText('My class')}
                            </Link>
                        </nav>
                    ) : (
                        <div className={styles.links}><SectionMenus ariaLabel={t('nav.main')} /></div>
                    )}
                </div>

                {isStudent ? null : <SearchBox
                    className={styles.desktopSearch}
                    containerRef={desktopSearchRef}
                    inputRef={desktopSearchInputRef}
                    query={query}
                    onQuery={updateQuery}
                    onFocus={() => setSuggestionsOpen(true)}
                    onOpen={() => setSuggestionsOpen(true)}
                    onClose={() => setSuggestionsOpen(false)}
                    onSubmit={submitSearch}
                    open={suggestionsOpen}
                    pages={pageSuggestions}
                    projects={projectSuggestions}
                    people={suggestions}
                    spaces={spaceSuggestions}
                    themes={themeSuggestions}
                    searching={suggestionsSearching}
                    searchReady={suggestionsReady}
                    searchFailed={suggestionsFailed}
                    onPage={goToPage}
                    onProject={goToProject}
                    onProfile={goToProfile}
                    onSpace={goToSpace}
                    onTheme={goToTheme}
                    onSeeAll={runSearch}
                    searchLabel={t('nav.search')}
                    suggestionId="mw-search-suggestions-desktop"
                />}

                <div className={styles.account}>
                    {isStudent ? null : (
                        <a href={editorUrl()} className={styles.create} aria-label={t('nav.create')}>
                            <Plus size={18} aria-hidden="true" />
                            <span>{t('nav.create')}</span>
                        </a>
                    )}
                    {isStudent ? null : (
                        <Link
                            to="/perks"
                            className={styles.iconLink}
                            title={communityText('Memberships')}
                            aria-label={communityText('Memberships')}
                        >
                            <Crown size={18} aria-hidden="true" />
                        </Link>
                    )}
                    {user ? (
                        <>
                            {isStudent ? null : (
                                <Link
                                    to="/notifications"
                                    className={styles.iconLink}
                                    title={communityText('Notifications')}
                                    aria-label={unread > 0 ? communityText('Notifications ({value1} unread)', {value1: unread}) : communityText('Notifications')}
                                >
                                    <Bell size={18} aria-hidden="true" />
                                    {unread > 0 ? (
                                        <span className={styles.bellBadge}>{unread > 9 ? '9+' : unread}</span>
                                    ) : null}
                                </Link>
                            )}
                            {isStudent ? null : (
                                <Link
                                    to="/mystuff"
                                    className={styles.iconLink}
                                    title={communityText('My stuff')}
                                    aria-label={communityText('My stuff')}
                                >
                                    <FolderOpen size={18} aria-hidden="true" />
                                </Link>
                            )}
                            <RoturAccount
                                username={user.username}
                                displayName={isStudent ? user.displayName : null}
                                avatarSrc={isStudent ? initialsAvatar(user.displayName || user.username) : null}
                                studentMode={isStudent}
                                extraItems={isStudent ? [] : classroomItems}
                                isAdmin={user.isAdmin}
                                openReports={openReports}
                                openErrors={openErrors}
                                menuOpen={accountOpen}
                                showEditorItems={false}
                                onOpenMenu={() => setAccountOpen(true)}
                                onCloseMenu={() => setAccountOpen(false)}
                                onOpenLogin={doLogin}
                                onLogout={logout}
                            />
                        </>
                    ) : loading ? null : (
                        <Button
                            className={styles.signIn}
                            onClick={doLogin}
                            busy={signingIn}
                            busyLabel={communityText('Signing in…')}
                            title={signingIn ? communityText('Signing in') : communityText('Sign in')}
                        >
                            {communityText('Sign in')}
                        </Button>
                    )}
                </div>
            </div>
            {isStudent ? null : <SearchBox
                className={`${styles.mobileSearch} ${user ? styles.mobileSearchLoggedIn : ''}`}
                containerRef={mobileSearchRef}
                inputRef={mobileSearchInputRef}
                query={query}
                onQuery={updateQuery}
                onFocus={() => setSuggestionsOpen(true)}
                onOpen={() => setSuggestionsOpen(true)}
                onClose={() => setSuggestionsOpen(false)}
                onSubmit={submitSearch}
                open={suggestionsOpen}
                pages={pageSuggestions}
                projects={projectSuggestions}
                people={suggestions}
                spaces={spaceSuggestions}
                themes={themeSuggestions}
                searching={suggestionsSearching}
                searchReady={suggestionsReady}
                searchFailed={suggestionsFailed}
                onPage={goToPage}
                onProject={goToProject}
                onProfile={goToProfile}
                onSpace={goToSpace}
                onTheme={goToTheme}
                onSeeAll={runSearch}
                placeholderLabel={communityText('Search')}
                searchLabel={t('nav.search')}
                suggestionId="mw-search-suggestions-mobile"
            />}
            <nav className={styles.mobileDock} aria-label={communityText('Mobile navigation')}>
                {isStudent ? null : <Link to="/" className={mobileItemClass('/')} aria-current={location.pathname === '/' ? 'page' : null} aria-label={communityText('Home')}>
                    <House size={22} aria-hidden="true" />
                    <span className={styles.mobileDockLabel}>{communityText('Home')}</span>
                </Link>}
                {isStudent ? null : (
                    <button
                        type="button"
                        className={`${styles.mobileDockItem} ${browseActive ? styles.mobileDockItemActive : ''}`}
                        onClick={event => {
                            event.currentTarget.focus();
                            setBrowsing(true);
                        }}
                        aria-expanded={browsing}
                        aria-haspopup="dialog"
                        aria-label={communityText('Browse')}
                    >
                        <Compass size={22} aria-hidden="true" />
                        <span className={styles.mobileDockLabel}>{communityText('Browse')}</span>
                    </button>
                )}
                <a href={editorUrl()} className={`${styles.mobileDockItem} ${styles.mobileCreate}`} aria-label={isStudent ? communityText('New project') : communityText('Create')}>
                    <span className={styles.mobileCreateIcon}><Plus size={22} aria-hidden="true" /></span>
                    <span className={styles.mobileDockLabel}>{isStudent ? communityText('New project') : communityText('Create')}</span>
                </a>
                {isStudent ? null : (
                    <Link
                        to="/notifications"
                        className={`${mobileItemClass('/notifications')} ${styles.mobileNotification}`}
                        aria-current={location.pathname.startsWith('/notifications') ? 'page' : null}
                        aria-label={unread > 0 ? communityText('Notifications ({value1} unread)', {value1: unread}) : communityText('Notifications')}
                    >
                        <Bell size={22} aria-hidden="true" />
                        {unread > 0 ? (
                            <span className={styles.mobileNotificationBadge} aria-hidden="true">{unread > 9 ? '9+' : unread}</span>
                        ) : null}
                        <span className={styles.mobileDockLabel}>{communityText('Notifications')}</span>
                    </Link>
                )}
                {isStudent ? (
                    <Link to="/classroom" className={mobileItemClass('/classroom')} aria-current={location.pathname.startsWith('/classroom') ? 'page' : null} aria-label={communityText('My class')}>
                        <BookOpen size={22} aria-hidden="true" />
                        <span className={styles.mobileDockLabel}>{communityText('My class')}</span>
                    </Link>
                ) : user ? (
                    <Link to="/mystuff" className={mobileItemClass('/mystuff')} aria-current={location.pathname.startsWith('/mystuff') ? 'page' : null} aria-label={communityText('My stuff')}>
                        <FolderOpen size={22} aria-hidden="true" />
                        <span className={styles.mobileDockLabel}>{communityText('My stuff')}</span>
                    </Link>
                ) : (
                    <button type="button" className={styles.mobileDockItem} onClick={doLogin} disabled={signingIn} aria-busy={signingIn} aria-label={communityText('Sign in')}>
                        <LogIn size={22} aria-hidden="true" />
                        <span className={styles.mobileDockLabel}>{communityText('Sign in')}</span>
                    </button>
                )}
            </nav>
            {browsing ? <BrowseSheet onClose={closeBrowse} /> : null}
        </header>
    );
};

export default NavBar;
