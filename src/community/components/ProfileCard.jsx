import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Link} from 'react-router-dom';
import {Calendar, Hash, Lock, MapPin} from 'lucide-react';

import {avatarUrl, overlayUrl, scopedMedia} from '../../modules/rotur-profile';
import {mountProfileCard} from '../../modules/rotur-ui';
import {useCommunityIntl} from '../i18n.jsx';
import rotur from '../rotur';
import {compactCount} from '../format.js';
import ActivityCard from './ActivityCard.jsx';
import ProfileBadges from './ProfileBadges.jsx';
import ProfileConnections from './ProfileConnections.jsx';
import RichText, {splitParts} from './RichText.jsx';
import UserStatus, {userPresence} from './UserStatus.jsx';
import styles from './ProfileCard.module.css';

export const bioPreview = text => {
    const lines = text.split('\n');
    const first = Array.from(lines.slice(0, 3).join('\n'));
    if (first.length <= 220) return first.join('').trimEnd();
    const limit = first.slice(0, 220).join('').length;
    let offset = 0;
    for (const [index, part] of splitParts(text).entries()) {
        if (offset + part.length > limit) {
            return text.slice(0, index % 2 ? offset : limit).trimEnd();
        }
        offset += part.length;
    }
    return text;
};

const string = value => (typeof value === 'string' ? value.trim() : '');
const mediaUrl = value => (/^https:\/\//i.test(string(value)) ? scopedMedia(string(value)) : '');

export const cardOptions = (profile, name, poster = '') => {
    const {restricted} = profile;
    const username = profile.username || name;
    const accent = profile.theme && string(profile.theme.accent);
    const status = profile.status ? userPresence(profile.status) : null;
    return {
        profile: {
            username,
            display_name: string(profile.display_name),
            pronouns: string(profile.pronouns),
            pfp: string(profile.pfp) ? scopedMedia(profile.pfp) : avatarUrl(name, 160, 80),
            banner: restricted ? '' : mediaUrl(profile.banner) || rotur.banner(name),
            background: restricted ? '' : mediaUrl(profile.background) || mediaUrl(profile.profile_video),
            profile_overlay: restricted ? '' : mediaUrl(profile.profile_overlay),
            profile_overlay_thumb: restricted ? '' : mediaUrl(profile.profile_overlay_thumb),
            ...(/^#[0-9a-f]{3,8}$/i.test(accent) ? {theme: {accent}} : {})
        },
        poster: restricted ? '' : poster,
        presence: status ? status.presence : null,
        statusText: status && status.text !== status.presenceLabel ? status.text : '',
        avatarOverlay: overlayUrl(name)
    };
};

const accentOnly = theme => Object.fromEntries(
    Object.entries(theme).filter(([token]) => token.startsWith('--accent') && token !== '--accent-strong')
);

const ProfileCard = ({profile, name, theme, poster, isSelf, year, badges, onBadgesChange, children}) => {
    const {text} = useCommunityIntl();
    const [expanded, setExpanded] = useState(false);
    const [body] = useState(() => document.createElement('div'));
    const host = useRef(null);
    const card = useRef(null);
    const options = useMemo(() => ({...cardOptions(profile, name, poster), body}), [profile, name, poster, body]);

    useLayoutEffect(() => {
        if (card.current) card.current.update(options);
        else card.current = mountProfileCard(host.current, options);
    }, [options]);
    useLayoutEffect(() => () => {
        card.current.unmount();
        card.current = null;
    }, []);

    const bio = string(profile.bio);
    const preview = bioPreview(bio);
    const connections = Array.isArray(profile.connections) ?
        profile.connections.filter(item => item && item.username) : [];
    const activities = profile.status && Array.isArray(profile.status.activities) ? profile.status.activities : [];
    const location = string(profile.location);
    const decorated = Boolean(options.profile.background || options.profile.profile_overlay);
    const following = typeof profile.following === 'number' ?
        <><strong>{profile.following}</strong><span>{text('following')}</span></> : null;

    return (
        <>
            <div
                ref={host}
                className={classNames('rotur-ui', styles.card, {[styles.decorated]: decorated})}
                style={decorated ? accentOnly(theme) : theme}
            />
            {createPortal((
                <div className={styles.body}>
                    {badges.length || isSelf ? (
                        <ProfileBadges badges={badges} editable={isSelf} onChange={onBadgesChange} />
                    ) : null}
                    {children ? <div className={styles.actions}>{children}</div> : null}
                    {profile.restricted ? (
                        <p className={styles.restricted}>
                            <Lock size={15} aria-hidden="true" />
                            {text('This profile is private. Only their friends can see it.')}
                        </p>
                    ) : null}
                    {bio ? (
                        <section>
                            <h2>{text('About me')}</h2>
                            <div className={styles.bio}>
                                <RichText text={expanded ? bio : preview} />
                                {!expanded && bio !== preview ? '…' : null}
                                {bio !== preview ? (
                                    <button
                                        type="button"
                                        aria-expanded={expanded}
                                        onClick={() => setExpanded(!expanded)}
                                    >
                                        {expanded ? text('Show less') : text('Show more')}
                                    </button>
                                ) : null}
                            </div>
                        </section>
                    ) : null}
                    {activities.length ? (
                        <section>
                            <h2>{text('Active now')}</h2>
                            {activities.slice(0, 3).map((activity, index) => (
                                <ActivityCard key={activity.id || index} activity={activity} />
                            ))}
                        </section>
                    ) : null}
                    <section className={styles.facts}>
                        {typeof profile.followers === 'number' ? (
                            <span><strong>{profile.followers}</strong><span>{text('followers')}</span></span>
                        ) : null}
                        {following && isSelf ? (
                            <Link to={`/users/${encodeURIComponent(name)}/following`}>{following}</Link>
                        ) : null}
                        {following && !isSelf ? <span>{following}</span> : null}
                        {typeof profile.aura === 'number' ? (
                            <span title={text('Likes minus dislikes on their Rotur posts')}>
                                <strong>{compactCount(profile.aura)}</strong><span>{text('aura')}</span>
                            </span>
                        ) : null}
                    </section>
                    <section className={classNames(styles.facts, styles.details)}>
                        {profile.status ? <UserStatus status={{presence: profile.status.presence}} /> : null}
                        {location ? <span><MapPin size={14} aria-hidden="true" />{location}</span> : null}
                        {year ? (
                            <span>
                                <Calendar size={14} aria-hidden="true" />
                                {text('Joined {value1}', {value1: year})}
                            </span>
                        ) : null}
                        {typeof profile.index === 'number' ? (
                            <span>
                                <Hash size={14} aria-hidden="true" />
                                {text('Account #{value1}', {value1: profile.index})}
                            </span>
                        ) : null}
                    </section>
                    {connections.length ? (
                        <section>
                            <h2>{text('Connections')}</h2>
                            <ProfileConnections connections={connections} />
                        </section>
                    ) : null}
                </div>
            ), body)}
        </>
    );
};

ProfileCard.propTypes = {
    profile: PropTypes.object.isRequired,
    name: PropTypes.string.isRequired,
    theme: PropTypes.object.isRequired,
    poster: PropTypes.string,
    isSelf: PropTypes.bool.isRequired,
    year: PropTypes.number,
    badges: PropTypes.array.isRequired,
    onBadgesChange: PropTypes.func.isRequired,
    children: PropTypes.node
};

export default ProfileCard;
