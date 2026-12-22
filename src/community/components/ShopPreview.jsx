import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {User} from 'lucide-react';

import {avatarUrl} from '../../modules/rotur-profile';
import {stillOf} from '../../modules/rotur-shop';
import useMediaQuery from '../use-media-query.js';
import styles from './ShopPreview.module.css';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const Face = ({username}) => (username ? (
    <img className={styles.face} src={avatarUrl(username, 128, 64)} alt="" loading="lazy" />
) : (
    <span className={classNames(styles.face, styles.sampleFace)}><User aria-hidden="true" /></span>
));

Face.propTypes = {username: PropTypes.string};

const Scene = ({item, live}) => {
    const still = stillOf(item);
    if (live && item.imageUrl) {
        return (
            <video
                className={styles.scene}
                src={item.imageUrl}
                poster={still || null}
                autoPlay
                muted
                loop
                playsInline
                aria-hidden="true"
            />
        );
    }
    return still ? <img className={styles.scene} src={still} alt="" loading="lazy" /> : null;
};

Scene.propTypes = {
    item: PropTypes.object.isRequired,
    live: PropTypes.bool
};

const ShopPreview = ({className, displayName, hidden, item, large, username}) => {
    const reducedMotion = useMediaQuery(REDUCED_MOTION);
    const live = large && !reducedMotion;
    const overlay = live && item.imageUrl ? item.imageUrl : item.thumbUrl || item.imageUrl;
    const stageClass = classNames(styles.stage, {[styles.large]: large}, className);

    if (item.type === 'overlay') {
        return (
            <span className={stageClass} aria-hidden={hidden || null}>
                <span className={styles.worn}>
                    <Face username={username} />
                    {overlay ? <img className={styles.overlay} src={overlay} alt="" loading="lazy" /> : null}
                </span>
            </span>
        );
    }
    if (item.type === 'typing_indicator') {
        return (
            <span className={stageClass} aria-hidden={hidden || null}>
                <span className={styles.typing}>
                    <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
                    <span className={styles.typingText}>
                        <b>{displayName}</b>{` ${item.typingText}`}
                    </span>
                </span>
            </span>
        );
    }
    return (
        <span className={stageClass} aria-hidden={hidden || null}>
            {item.type === 'profile_overlay' ? null : <Scene item={item} live={live} />}
            <span className={styles.card}>
                <Face username={username} />
                <span className={styles.lines} aria-hidden="true"><i /><i /></span>
            </span>
            {item.type === 'profile_overlay' && overlay ? (
                <img className={styles.cardOverlay} src={overlay} alt="" loading="lazy" />
            ) : null}
        </span>
    );
};

ShopPreview.propTypes = {
    className: PropTypes.string,
    displayName: PropTypes.string,
    hidden: PropTypes.bool,
    item: PropTypes.object.isRequired,
    large: PropTypes.bool,
    username: PropTypes.string
};

export default ShopPreview;
