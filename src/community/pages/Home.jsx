/* eslint-disable max-len */
import React, {useEffect, useState} from 'react';
import api from '../api';
import rotur from '../rotur';
import {fetchFollowingFeed} from '../../lib/rotur/client.js';
import {useUser} from '../UserContext.jsx';
import HomeHero from '../components/HomeHero.jsx';
import HomeGames from '../components/HomeGames.jsx';
import {CreatorsSection, FollowingSection, MistWarpSection, PlayingSection, ProjectsSection, StartersSection} from '../components/HomeSections.jsx';
import loadProjectPreview from '../project-preview.js';
import {track} from '../analytics.js';
import {normalizeFollowingPosts, timestampMs} from '../following-feed.js';
import styles from './Home.module.css';

const GAMES = 9;
const UPDATES = 6;

const newestFirst = (left, right) => timestampMs(right.created || right.timestamp) - timestampMs(left.created || left.timestamp);

export const loadFollowing = (onUpdates = () => {}) => rotur.myFollowing().catch(() => ({following: []})).then(data => {
    const following = data.following || [];
    if (!following.length) return {following, games: [], updates: [], failed: false};
    return Promise.allSettled([api.activity(following), fetchFollowingFeed(40)]).then(([activity, posts]) => {
        const items = activity.status === 'fulfilled' ? activity.value.activity || [] : [];
        const seen = new Set();
        const shared = new Set();
        const shares = items
            .filter(item => item.type === 'share' && item.projectId && !seen.has(item.projectId) && seen.add(item.projectId))
            .sort(newestFirst)
            .slice(0, GAMES);
        const updates = [
            ...items
                .filter(item => item.type !== 'share' || (!shared.has(item.projectId) && Boolean(shared.add(item.projectId))))
                .map(item => ({...item, timelineType: 'project-activity'})),
            ...(posts.status === 'fulfilled' ? normalizeFollowingPosts(posts.value) : [])
        ].sort(newestFirst).slice(0, UPDATES);
        const result = {
            following,
            games: [],
            updates,
            failed: activity.status === 'rejected' && posts.status === 'rejected'
        };
        if (shares.length) onUpdates(result);
        return Promise.all(shares.map(item => loadProjectPreview({id: item.projectId}).catch(() => null)))
            .then(games => ({...result, games: games.filter(Boolean)}));
    });
});

export const useFollowing = viewerName => {
    const [state, setState] = useState(null);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!viewerName) return () => {};
        let active = true;
        setState(null);
        const show = result => active && setState({...result, viewerName});
        loadFollowing(show)
            .then(show)
            .catch(() => active && setState({following: [], games: [], updates: [], failed: true, viewerName}));
        return () => {
            active = false;
        };
    }, [viewerName, attempt]);
    const current = state && state.viewerName === viewerName ? state : null;
    return [current, () => setAttempt(value => value + 1)];
};

const Home = () => {
    const {user, login, loading} = useUser();
    const viewerName = (user && user.username) || '';
    const signedIn = Boolean(!loading && user);
    const signedOut = !loading && !user;
    const [following, retryFollowing] = useFollowing(signedIn ? viewerName : '');
    useEffect(() => {
        track('home_view');
    }, []);
    return (
        <main>
            <HomeHero
                loading={loading}
                login={login}
                username={signedIn ? viewerName : ''}
            />
            <div className={styles.page}>
                <HomeGames followingGames={signedIn && following ? following.games : null} />
                {signedOut ? <PlayingSection /> : null}
            </div>
            <div className={styles.band}>
                <div className={styles.bandInner}>
                    <MistWarpSection
                        key="mistwarp"
                        viewer={signedIn ? user : null}
                    />
                    {signedIn ? (
                        <FollowingSection
                            key="following"
                            state={following}
                            viewerName={viewerName}
                            onRetry={retryFollowing}
                        />
                    ) : null}
                </div>
            </div>
            {signedIn ? (
                <div className={styles.page}>
                    <div className={styles.pair}>
                        <ProjectsSection username={viewerName} />
                        <PlayingSection username={viewerName} />
                    </div>
                </div>
            ) : null}
            {signedOut ? (
                <div className={styles.page}>
                    <StartersSection />
                    <CreatorsSection />
                </div>
            ) : null}
        </main>
    );
};

export default Home;
