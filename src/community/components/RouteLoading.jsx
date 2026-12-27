import React from 'react';
import {useLocation} from 'react-router-dom';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import CardGridSkeleton from './CardGridSkeleton.jsx';
import SectionHeader from './SectionHeader.jsx';
import {CardRowSkeleton} from './GameCard.jsx';
import ListSkeleton from './ListSkeleton.jsx';
import styles from './RouteLoading.module.css';

const SECTION_LEADS = {
    studios: 'A shared place where curators organise projects and accept submissions.',
    challenges: 'A timed event where people make projects around a prompt.',
    collections: 'A curated project list with submissions closed by default.',
    bounties: 'Funded improvements open across public MistWarp projects.',
    themes: 'Discover community-made looks for MistWarp.',
    extensions: 'New blocks made by the community. Every version is checked before it is published.',
    roadmap: 'Follow work in progress, see what is done, and vote on what comes next.',
    mine: 'Spaces you own, curate, follow, or have been invited to.',
    posts: 'Popular posts from claw, the Rotur social network.'
};

const getSectionPage = (pathname, search) => {
    if (pathname === '/explore') return {active: 'projects', lead: null};
    if (pathname === '/posts') return {active: 'posts', lead: 'posts'};
    if (pathname === '/leaderboard') return {active: 'creators', lead: null};
    if (pathname === '/bounties') return {active: 'bounties', lead: 'bounties'};
    if (pathname === '/roadmap') return {active: 'roadmap', lead: 'roadmap'};
    if (pathname === '/themes') return {active: 'themes', lead: 'themes'};
    if (pathname === '/extensions') return {active: 'extensions', lead: 'extensions'};
    if (pathname === '/spaces') {
        const kind = new URLSearchParams(search).get('kind');
        if (kind === 'challenge') return {active: 'challenges', lead: 'challenges'};
        if (kind === 'collection') return {active: 'collections', lead: 'collections'};
        if (kind === 'mine') return {active: 'studios', lead: 'mine'};
        return {active: 'studios', lead: 'studios'};
    }
    return null;
};

const CARD_SECTIONS = ['studios', 'challenges', 'collections', 'themes', 'extensions'];
const LIST_MEDIA = {bounties: null, roadmap: null};
const sectionSkeleton = (active, label) => {
    if (active === 'projects') return <CardGridSkeleton label={label} />;
    if (CARD_SECTIONS.includes(active)) {
        return (
            <div
                role="status"
                aria-busy="true"
            >
                <span className={styles.srOnly}>{label}</span>
                <CardRowSkeleton count={8} />
            </div>
        );
    }
    return (
        <ListSkeleton
            count={8}
            label={label}
            lines={active === 'posts' || active === 'bounties' ? 3 : 2}
            media={active in LIST_MEDIA ? LIST_MEDIA[active] : 'round'}
        />
    );
};

const RouteLoading = () => {
    const {text: communityText} = useCommunityText();
    const {pathname, search} = useLocation();
    const section = getSectionPage(pathname, search);
    if (!section) {
        return (
            <main
                className={`${styles.page} ${styles.placeholder}`}
                aria-busy="true"
            >
                <span
                    className={styles.srOnly}
                    role="status"
                >{communityText('Loading page…')}</span>
                <span className={styles.heading} aria-hidden="true" />
                <span className={styles.lead} aria-hidden="true" />
                <span className={styles.block} aria-hidden="true" />
            </main>
        );
    }
    return (
        <main className={styles.page}>
            <SectionHeader
                active={section.active}
                lead={section.lead ? communityText(SECTION_LEADS[section.lead]) : null}
            />
            {sectionSkeleton(section.active, communityText('Loading page…'))}
        </main>
    );
};

export {getSectionPage, SECTION_LEADS};
export default RouteLoading;
