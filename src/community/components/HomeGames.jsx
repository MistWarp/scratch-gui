import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useEffect, useMemo, useState} from 'react';
import {passesAiFilter, readAiFilter} from '../../modules/ai-disclosure';
import {passesBuildFilter, readBuildFilter} from '../../modules/build-kind';
import api from '../api';
import {useCommunityIntl} from '../i18n.jsx';
import useProjectExposure from '../use-project-exposure.js';
import GameCard, {CardSkeleton} from './GameCard.jsx';
import HomeStudios from './HomeStudios.jsx';
import UnderlineTabs from './UnderlineTabs.jsx';
import {tabPanelProps} from './SectionTabs.jsx';
import QuietLink from './ui/QuietLink.jsx';
import SectionHeading from './ui/SectionHeading.jsx';
import StatusMessage from './ui/StatusMessage.jsx';
import styles from './HomeGames.module.css';

const COUNT = 9;
const SMALL_COUNT = 5;

const loadFeatured = async () => {
    const pick = await api.featuredProject().catch(() => null);
    const filter = readAiFilter();
    const built = readBuildFilter();
    const featured = ((pick && (pick.projects || (pick.project ? [pick.project] : []))) || [])
        .filter(game => passesAiFilter(game, filter) && passesBuildFilter(game, built));
    if (featured.length >= COUNT) return featured.slice(0, COUNT);
    const trending = await api.explore({sort: 'trending', limit: COUNT * 2}).catch(error => {
        if (featured.length) return {};
        throw error;
    });
    const picked = new Set(featured.map(game => game.id));
    return [...featured, ...(trending.projects || []).filter(game => !picked.has(game.id))].slice(0, COUNT);
};

const LOADERS = {
    featured: loadFeatured,
    trending: () => api.explore({sort: 'trending', limit: COUNT}).then(data => data.projects || []),
    recent: () => api.explore({sort: 'recent', limit: COUNT}).then(data => data.projects || [])
};

const LINKS = {
    featured: '/explore',
    trending: '/explore',
    recent: '/explore?sort=recent'
};

const fitGrid = games => {
    if (games.length >= COUNT) return games.slice(0, COUNT);
    if (games.length >= SMALL_COUNT) return games.slice(0, SMALL_COUNT);
    return games;
};

const Bento = ({games}) => (
    <>
        {games.map((game, index) => (
            <GameCard
                key={game.id}
                className={index === 0 && games.length >= SMALL_COUNT ? `${styles.card} ${styles.lead}` : styles.card}
                style={{'--delay': `${index * 30}ms`}}
                project={game}
            />
        ))}
    </>
);

Bento.propTypes = {
    games: PropTypes.arrayOf(PropTypes.object).isRequired
};

const HomeGames = ({followingGames}) => {
    const {text} = useCommunityIntl();
    const [tab, setTab] = useState('featured');
    const [lists, setLists] = useState({});
    const [attempt, setAttempt] = useState(0);
    const hasFollowing = Boolean(followingGames && followingGames.length);
    const current = tab === 'following' && !hasFollowing ? 'featured' : tab;
    useEffect(() => {
        if (!hasFollowing && tab === 'following') setTab('featured');
    }, [hasFollowing, tab]);
    useEffect(() => {
        if (current === 'community' || current === 'following' || Array.isArray(lists[current])) return () => {};
        let active = true;
        setLists(value => ({...value, [current]: null}));
        LOADERS[current]()
            .then(games => active && setLists(value => ({...value, [current]: games})))
            .catch(() => active && setLists(value => ({...value, [current]: false})));
        return () => {
            active = false;
        };
    }, [current, attempt]);
    const loaded = current === 'community' ? null : current === 'following' ? followingGames : lists[current];
    const games = useMemo(() => (Array.isArray(loaded) ? fitGrid(loaded) : loaded), [loaded]);
    const exposure = useProjectExposure(['community', 'following'].includes(current) ? '' : current, games || null);
    const tabs = [
        {key: 'featured', label: text('Featured')},
        {key: 'trending', label: text('Trending')},
        {key: 'recent', label: text('New')},
        {key: 'community', label: text('Studios & events')},
        ...(hasFollowing ? [{key: 'following', label: text('Following')}] : [])
    ];
    return (
        <section
            className={styles.section}
            aria-labelledby="home-games-heading"
        >
            <SectionHeading
                id="home-games-heading"
                title={current === 'community' ? text('Studios & events') : text('Projects')}
                actions={current === 'community' ? (
                    <QuietLink to="/spaces?kind=studio">{text('All studios')}</QuietLink>
                ) : LINKS[current] ? (
                    <QuietLink to={LINKS[current]}>{text('Browse all projects')}</QuietLink>
                ) : null}
            />
            <UnderlineTabs
                className={styles.tabs}
                items={tabs}
                value={current}
                onChange={setTab}
                ariaLabel="Projects"
                idPrefix="home-games"
            />
            <div
                {...tabPanelProps('home-games', current)}
                aria-busy={current !== 'community' && !games}
            >
                {games === false ? (
                    <StatusMessage
                        className={styles.status}
                        compact
                        error
                        onRetry={() => {
                            setLists(value => ({...value, [current]: null}));
                            setAttempt(value => value + 1);
                        }}
                    >{text("Couldn't load projects.")}</StatusMessage>
                ) : null}
                {games && !games.length ? (
                    <p className={styles.empty}>{text('No projects have been shared yet.')}</p>
                ) : null}
                {current === 'community' ? <HomeStudios /> : games === false || (games && !games.length) ? null : (
                    <div
                        {...exposure}
                        key={current}
                        className={classNames(styles.bento, games && games.length === SMALL_COUNT && styles.small)}
                    >
                        {games ? <Bento games={games} /> : Array.from({length: COUNT}, (_, index) => (
                            <div
                                key={index}
                                className={index === 0 ? `${styles.lead} ${styles.leadSkeleton}` : null}
                            >
                                <CardSkeleton />
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
};

HomeGames.propTypes = {
    followingGames: PropTypes.arrayOf(PropTypes.object)
};

export default HomeGames;
