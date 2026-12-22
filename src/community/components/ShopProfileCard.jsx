import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useEffect, useMemo, useRef, useState} from 'react';

import {avatarUrl, bannerUrl, scopedMedia} from '../../modules/rotur-profile';
import {useCommunityIntl} from '../i18n.jsx';
import StatusMessage from './ui/StatusMessage.jsx';
import styles from './ShopProfileCard.module.css';

const ShopProfileCard = ({item, paused, viewer}) => {
    const {text} = useCommunityIntl();
    const host = useRef(null);
    const mounted = useRef(null);
    const [state, setState] = useState('loading');
    const [attempt, setAttempt] = useState(0);
    const {displayName, profile, username} = viewer;
    const sampleBio = text('This is where your bio goes.');

    const preview = useMemo(() => {
        const {imageUrl, posterUrl, thumbUrl, type} = item;
        const background = type === 'background';
        const overlay = type === 'profile_overlay';
        const banner = profile && typeof profile.banner === 'string' ? profile.banner : '';
        return {
            profile: username ? {
                username,
                display_name: displayName,
                pfp: avatarUrl(username, 256),
                bio: profile ? profile.bio : '',
                pronouns: profile ? profile.pronouns : '',
                created: profile ? profile.created : 0,
                theme: profile ? profile.theme : null,
                badges: profile && Array.isArray(profile.badges) ? profile.badges : [],
                banner: banner ? scopedMedia(banner) : bannerUrl(username)
            } : {username: displayName, bio: sampleBio},
            background: background ? imageUrl : '',
            poster: background ? posterUrl : '',
            profileOverlay: overlay ? imageUrl : '',
            profileOverlayStill: overlay ? thumbUrl : '',
            paused,
            sample: !username
        };
    }, [displayName, item, paused, profile, sampleBio, username]);
    const latest = useRef(preview);
    latest.current = preview;

    useEffect(() => {
        let stale = false;
        setState('loading');
        import('../../modules/rotur-ui').then(({mountCardPreview}) => {
            if (stale) return;
            mounted.current = mountCardPreview(host.current, latest.current);
            setState('ready');
        }, () => !stale && setState('failed'));
        return () => {
            stale = true;
            if (mounted.current) mounted.current.unmount();
            mounted.current = null;
        };
    }, [attempt]);

    useEffect(() => {
        if (mounted.current) mounted.current.update(preview);
    }, [preview]);

    return (
        <div className={styles.frame}>
            {state === 'loading' ? <StatusMessage /> : null}
            {state === 'failed' ? (
                <StatusMessage error onRetry={() => setAttempt(value => value + 1)}>
                    {text('Could not load this preview.')}
                </StatusMessage>
            ) : null}
            <div ref={host} className={classNames('rotur-ui', styles.card)} inert="" />
        </div>
    );
};

ShopProfileCard.propTypes = {
    item: PropTypes.object.isRequired,
    paused: PropTypes.bool,
    viewer: PropTypes.shape({
        displayName: PropTypes.string,
        profile: PropTypes.object,
        username: PropTypes.string
    }).isRequired
};

export default ShopProfileCard;
