import React, {useEffect, useState} from 'react';
import {Layers3, Users} from 'lucide-react';
import {useCommunityIntl} from '../i18n.jsx';
import {useUser} from '../UserContext.jsx';
import {recentPlays} from '../recent-plays.js';
import api from '../api';
import ChallengeCalendar from './ChallengeCalendar.jsx';
import {CardRow} from './GameCard.jsx';
import SpaceCard from './SpaceCard.jsx';
import SectionHeading from './ui/SectionHeading.jsx';
import StatusMessage from './ui/StatusMessage.jsx';
import styles from './HomeGames.module.css';

export const studioSuggestions = (spaces, mine, plays) => {
    const known = new Set(mine.map(item => item._id));
    const owners = new Set(plays.map(item => item.owner.toLowerCase()));
    const weight = space => Number(owners.has(space.owner.toLowerCase()));
    return spaces.filter(item => !known.has(item._id))
        .sort((a, b) => weight(b) - weight(a)).slice(0, 4);
};

const HomeStudios = () => {
    const {text} = useCommunityIntl();
    const {user} = useUser();
    const username = user?.username;
    const [state, setState] = useState(null);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let active = true;
        setState(null);
        Promise.all([api.spaces({kind: 'studio'}), username ? api.mySpaces() : {}]).then(([all, own]) => {
            if (!active) return;
            const mine = (own.spaces || []).filter(space => space.kind === 'studio' &&
                (space.joined || space.following || space.studioStaff));
            setState({username, mine, picks: studioSuggestions(all.spaces || [], mine, recentPlays())});
        }).catch(() => {
            if (active) setState({username, error: true});
        });
        return () => {
            active = false;
        };
    }, [username, attempt]);
    const row = items => (
        <CardRow>{items.slice(0, 4).map(item => (
            <SpaceCard key={item._id} space={item} to={`/spaces/${item._id}`} />
        ))}</CardRow>
    );
    return (
        <div className={styles.studios}>
            <ChallengeCalendar />
            {!state || state.username !== username ? <StatusMessage compact>{text('Loading studios…')}</StatusMessage> :
                state.error ? (
                    <StatusMessage error onRetry={() => setAttempt(attempt + 1)}>
                        {text('Could not load studios.')}
                    </StatusMessage>
                ) : (
                    <>
                        {state.mine.length ? (
                            <section>
                                <SectionHeading icon={Users} title={text('Your studios')} link="/spaces?kind=mine" />
                                {row(state.mine)}
                            </section>
                        ) : null}
                        {state.picks.length ? (
                            <section>
                                <SectionHeading
                                    icon={Layers3}
                                    title={text('Discover studios')}
                                    link="/spaces?kind=studio"
                                />
                                {row(state.picks)}
                            </section>
                        ) : null}
                    </>
                )}
        </div>
    );
};

export default HomeStudios;
