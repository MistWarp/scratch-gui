import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import React from 'react';
import {Link} from 'react-router-dom';
import {editorUrl} from '../api';
import {useUser} from '../UserContext.jsx';
import {useClassroomAvailable} from '../classroom-availability.js';
import {DISCORD_INVITE} from '../../lib/originchats/links.js';
import {BUILD_ID, BUILD_TIME, shortId} from '../../lib/build-version.js';
import SECTIONS from '../site-sections.js';
import logo from '../assets/mistwarp-logo.png';
import SectionLink from './SectionLink.jsx';
import styles from './Footer.module.css';

const commitUrl = BUILD_ID && BUILD_ID !== 'dev' ?
    `https://github.com/MistWarp/scratch-gui/commit/${BUILD_ID}` : null;

const Footer = () => {
    const {text: communityText} = useCommunityText();
    const {user} = useUser();
    const {available: classroomAvailable} = useClassroomAvailable();
    if (user && user.isStudent) {
        return (<footer className={styles.footer}>
            <div className={styles.inner}>
                <div className={styles.brand}>
                    <img
                        className={styles.logo}
                        src={logo}
                        alt=""
                    />
                    <div>
                        <span className={styles.wordmark}>{communityText('MistWarp Classroom')}</span>
                        <p className={styles.tagline}>{communityText('Build projects with your class.')}</p>
                    </div>
                </div>
                <div className={styles.columns}>
                    <div className={styles.column}>
                        <span className={styles.columnTitle}>{communityText('Help and safety')}</span>
                        <Link to="/classroom/privacy">{communityText('Student data')}</Link>
                        <Link to="/trust">{communityText('Trust, privacy, and terms')}</Link>
                    </div>
                </div>
            </div>
            <div className={styles.legal}>{communityText(
                // eslint-disable-next-line max-len
                'MistWarp is a mod of TurboWarp and Scratch. Not affiliated with Scratch or the Scratch Foundation.'
            )}</div>
        </footer>);
    }
    return (<footer className={styles.footer}>
        <div className={styles.inner}>
            <div className={styles.brand}>
                <img
                    className={styles.logo}
                    src={logo}
                    alt=""
                />
                <div>
                    <span className={styles.wordmark}>{communityText('MistWarp')}</span>
                    <p className={styles.tagline}>{communityText('Build, share, and remix projects together.')}</p>
                </div>
            </div>

            <div className={styles.columns}>
                {SECTIONS.map(section => (
                    <div
                        className={styles.column}
                        key={section.key}
                    >
                        <span className={styles.columnTitle}>{communityText(section.label)}</span>
                        {section.pages.map(page => (
                            <SectionLink
                                key={page.key}
                                page={page}
                            >{communityText(page.label)}</SectionLink>
                        ))}
                    </div>
                ))}
                <div className={styles.column}>
                    <span className={styles.columnTitle}>{communityText('MistWarp')}</span>
                    <a href={editorUrl()}>{communityText('Editor')}</a>
                    <Link to="/mystuff">{communityText('My stuff')}</Link>
                    <Link to="/perks">{communityText('Memberships')}</Link>
                    <Link to="/shop">{communityText('Shop')}</Link>
                    {classroomAvailable ? (
                        <Link to="/classroom/about">{communityText('Classroom for schools')}</Link>
                    ) : null}
                    <Link to="/stats">{communityText('Stats')}</Link>
                    <Link to="/compare">{communityText('Compare with Scratch')}</Link>
                    <a
                        href="https://github.com/mistwarp"
                        target="_blank"
                        rel="noreferrer"
                    >{communityText('GitHub')}</a>
                    <a
                        href="https://rotur.dev"
                        target="_blank"
                        rel="noreferrer"
                    >{communityText('Rotur')}</a>
                    <a href="/credits">{communityText('Credits')}</a>
                </div>
                <div className={styles.column}>
                    <span className={styles.columnTitle}>{communityText('Help and safety')}</span>
                    <Link to="/support">{communityText('Support')}</Link>
                    <Link to="/roadmap?new=bug">{communityText('Report a bug')}</Link>
                    <a href={editorUrl({chat: true})}>{communityText('Chat')}</a>
                    <a
                        href={DISCORD_INVITE}
                        target="_blank"
                        rel="noreferrer"
                    >{communityText('Discord')}</a>
                    <Link to="/trust">{communityText('Trust, privacy, and terms')}</Link>
                    {classroomAvailable ? (
                        <>
                            <Link to="/classroom/privacy">{communityText('Student data in Classroom')}</Link>
                            <Link to="/classroom/terms">{communityText('Classroom terms')}</Link>
                        </>
                    ) : null}
                    <Link to="/status">{communityText('Service status')}</Link>
                </div>
            </div>
        </div>
        <div className={styles.legal}>{communityText(
            // eslint-disable-next-line max-len
            'MistWarp is a mod of TurboWarp and Scratch. Not affiliated with Scratch or the Scratch Foundation.'
        )}<span
            className={styles.version}
            title={BUILD_TIME ? communityText('Deployed {value1}', {value1: BUILD_TIME}) : BUILD_ID}
        >
            {communityText('Version')}{' '}
            {commitUrl ? (
                <a
                    href={commitUrl}
                    target="_blank"
                    rel="noreferrer"
                >
                    {shortId(BUILD_ID)}
                </a>
            ) : shortId(BUILD_ID)}
        </span>
        </div>
    </footer>);
};

export default Footer;
