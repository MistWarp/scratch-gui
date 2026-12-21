import React, {useEffect, useState} from 'react';
import PropTypes from 'prop-types';
import {Link} from 'react-router-dom';
import {Calendar, ChevronDown, Link2} from 'lucide-react';

import {scopedMedia} from '../../modules/rotur-profile';
import {useCommunityIntl} from '../i18n.jsx';
import rotur from '../rotur';
import {compactCount} from '../format.js';
import Avatar from './Avatar.jsx';
import ProfileBadges from './ProfileBadges.jsx';
import ProfileConnections from './ProfileConnections.jsx';
import RichText, {splitParts} from './RichText.jsx';
import UserStatus from './UserStatus.jsx';
import styles from './ProfileHeader.module.css';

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

const ProfileHeader = ({profile, name, theme, isSelf, year, badges, onBadgesChange, children}) => {
    const {text} = useCommunityIntl();
    const [expanded, setExpanded] = useState(false);
    const [missingBanner, setMissingBanner] = useState(false);
    const [missingOverlay, setMissingOverlay] = useState(false);
    const username = profile.username || name;
    const title = profile.display_name || username;
    const bio = typeof profile.bio === 'string' ? profile.bio.trim() : '';
    const preview = bioPreview(bio);
    const connections = Array.isArray(profile.connections) ?
        profile.connections.filter(item => item && item.username) : [];
    const banner = !profile.restricted && (typeof profile.banner === 'string' && profile.banner ?
        scopedMedia(profile.banner) : rotur.banner(name));
    const reducedMotion = typeof window !== 'undefined' &&
        Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const rawOverlay = reducedMotion && typeof profile.profile_overlay_thumb === 'string' &&
        profile.profile_overlay_thumb ?
        profile.profile_overlay_thumb :
        (typeof profile.profile_overlay === 'string' && profile.profile_overlay ?
            profile.profile_overlay :
            (typeof profile.profile_overlay_thumb === 'string' ? profile.profile_overlay_thumb : ''));
    const profileOverlay = !profile.restricted && /^https?:\/\//i.test(rawOverlay) ?
        scopedMedia(rawOverlay) : '';

    useEffect(() => {
        setMissingOverlay(false);
    }, [profileOverlay]);
    const picture = typeof profile.pfp === 'string' ? profile.pfp : '';
    const following = typeof profile.following === 'number' ?
        <><strong>{profile.following}</strong><span>{text('following')}</span></> : null;

    return (
        <header className={styles.profile} style={theme}>
            {profile.profile_video ? (
                <video
                    className={styles.video}
                    src={profile.profile_video}
                    autoPlay
                    muted
                    loop
                    playsInline
                    aria-hidden="true"
                />
            ) : null}
            {banner && !missingBanner ? (
                <img
                    className={styles.banner}
                    alt=""
                    src={banner}
                    onLoad={({currentTarget}) => {
                        setMissingBanner(currentTarget.naturalWidth <= 3 && currentTarget.naturalHeight <= 1);
                    }}
                    onError={() => setMissingBanner(true)}
                />
            ) : null}
            <div className={styles.body}>
                <div className={styles.avatar}>
                    <Avatar username={name} src={picture} size={104} />
                </div>
                <div className={styles.identity}>
                    <div className={styles.name}>
                        <h1>{title}</h1>
                        {badges.length || isSelf ? (
                            <ProfileBadges badges={badges} editable={isSelf} onChange={onBadgesChange} />
                        ) : null}
                    </div>
                    <div className={styles.meta}>
                        {profile.display_name && title !== username ? <span>@{username}</span> : null}
                        {profile.pronouns ? <span>{profile.pronouns}</span> : null}
                        <UserStatus status={profile.status} />
                    </div>
                </div>
                <div className={styles.actions}>{children}</div>
                <div className={styles.details}>
                    {bio ? (
                        <div className={styles.bio}>
                            <RichText text={expanded ? bio : preview} />
                            {!expanded && bio !== preview ? '…' : null}
                            {bio !== preview ? (
                                <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                                    {expanded ? text('Show less') : text('Show more')}
                                </button>
                            ) : null}
                        </div>
                    ) : null}
                    <div className={styles.facts}>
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
                        {year ? <span><Calendar size={14} />{text('Joined {value1}', {value1: year})}</span> : null}
                        {typeof profile.index === 'number' ? (
                            <span>{text('Account #{value1}', {value1: profile.index})}</span>
                        ) : null}
                    </div>
                    {connections.length ? (
                        <details className={styles.connections}>
                            <summary>
                                <Link2 size={15} />
                                {text('Connections')}
                                <ChevronDown size={14} />
                            </summary>
                            <ProfileConnections connections={connections} />
                        </details>
                    ) : null}
                </div>
            </div>
            {profileOverlay && !missingOverlay ? (
                <img
                    className={styles.overlay}
                    src={profileOverlay}
                    alt=""
                    aria-hidden="true"
                    decoding="async"
                    onError={() => setMissingOverlay(true)}
                />
            ) : null}
        </header>
    );
};

ProfileHeader.propTypes = {
    profile: PropTypes.object.isRequired,
    name: PropTypes.string.isRequired,
    theme: PropTypes.object.isRequired,
    isSelf: PropTypes.bool.isRequired,
    year: PropTypes.number,
    badges: PropTypes.array.isRequired,
    onBadgesChange: PropTypes.func.isRequired,
    children: PropTypes.node
};

export default ProfileHeader;
