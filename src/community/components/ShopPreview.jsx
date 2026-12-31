import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Pause, Play, User} from 'lucide-react';

import {avatarUrl} from '../../modules/rotur-profile';
import {isVideoType} from '../../modules/rotur-shop';
import {useCommunityIntl} from '../i18n.jsx';
import useMediaQuery from '../use-media-query.js';
import ShopProfileCard from './ShopProfileCard.jsx';
import styles from './ShopPreview.module.css';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const savesData = () => Boolean(typeof navigator !== 'undefined' && navigator.connection &&
    navigator.connection.saveData);

const viewerShape = PropTypes.shape({
    displayName: PropTypes.string,
    profile: PropTypes.object,
    username: PropTypes.string
});

let playing = null;

const LoopVideo = ({item, live}) => {
    const video = useRef(null);
    const [ready, setReady] = useState(false);
    const {imageUrl, posterUrl} = item;
    const mounted = Boolean(imageUrl) && (live || !posterUrl);

    useEffect(() => {
        const element = video.current;
        if (!live || !element) return () => {};
        if (playing && playing !== element) playing.pause();
        playing = element;
        const started = element.play();
        if (started) started.catch(() => null);
        return () => {
            element.pause();
            if (playing === element) playing = null;
            if (posterUrl) setReady(false);
        };
    }, [live, imageUrl, posterUrl]);

    return (
        <>
            {posterUrl ? <img className={styles.media} src={posterUrl} alt="" loading="lazy" /> : null}
            {mounted ? (
                <video
                    ref={video}
                    className={classNames(styles.media, styles.video, {[styles.ready]: ready})}
                    src={imageUrl}
                    muted
                    loop
                    playsInline
                    preload={live ? 'auto' : 'metadata'}
                    aria-hidden="true"
                    tabIndex="-1"
                    onPlaying={() => setReady(true)}
                    onLoadedData={() => !posterUrl && setReady(true)}
                />
            ) : null}
        </>
    );
};

LoopVideo.propTypes = {
    item: PropTypes.object.isRequired,
    live: PropTypes.bool
};

const Face = ({className, username}) => (username ? (
    <img className={classNames(styles.face, className)} src={avatarUrl(username, 256)} alt="" loading="lazy" />
) : (
    <span className={classNames(styles.face, styles.sampleFace, className)}><User aria-hidden="true" /></span>
));

Face.propTypes = {
    className: PropTypes.string,
    username: PropTypes.string
};

const overlayOf = (item, live) => (live ? item.imageUrl || item.thumbUrl : item.thumbUrl || item.imageUrl);

const Worn = ({className, item, live, username}) => {
    const overlay = overlayOf(item, live);
    return (
        <span className={classNames(styles.worn, className)}>
            <Face username={username} />
            {overlay ? <img className={styles.overlay} src={overlay} alt="" loading="lazy" /> : null}
        </span>
    );
};

Worn.propTypes = {
    className: PropTypes.string,
    item: PropTypes.object.isRequired,
    live: PropTypes.bool,
    username: PropTypes.string
};

const Line = ({width}) => <i className={styles.line} style={{width}} />;

Line.propTypes = {width: PropTypes.string.isRequired};

const MiniCard = ({item, live, viewer}) => {
    const above = item.type === 'profile_overlay';
    const overlay = above ? overlayOf(item, live) : '';
    return (
        <span className={styles.miniCard}>
            {above ? null : (
                <span className={styles.miniCardMedia}><LoopVideo item={item} live={live} /></span>
            )}
            <span className={styles.miniCardBody}>
                <Face className={styles.miniCardFace} username={viewer.username} />
                <span className={styles.miniCardName}>{viewer.displayName}</span>
                <Line width="78%" />
                <Line width="56%" />
            </span>
            {overlay ? <img className={styles.media} src={overlay} alt="" loading="lazy" /> : null}
        </span>
    );
};

const MiniPage = ({item, large, live, viewer}) => (
    <span className={classNames(styles.miniPage, {[styles.miniPageLarge]: large})}>
        <LoopVideo item={item} live={live} />
        <span className={styles.miniPageShade} />
        <span className={styles.miniPageBody}>
            <span className={classNames(styles.miniPageBlock, styles.miniPageCard)}>
                <Face className={styles.miniPageFace} username={viewer.username} />
                {large ? <span className={styles.miniPageName}>{viewer.displayName}</span> : null}
                <Line width="70%" />
                <Line width="48%" />
            </span>
            <span className={styles.miniPageMain}>
                <span className={styles.miniPageBlock}><Line width="40%" /><Line width="86%" /></span>
                <span className={styles.miniPageBlock}><Line width="32%" /><Line width="72%" /></span>
            </span>
        </span>
    </span>
);

MiniCard.propTypes = {
    item: PropTypes.object.isRequired,
    live: PropTypes.bool,
    viewer: viewerShape.isRequired
};

MiniPage.propTypes = {
    ...MiniCard.propTypes,
    large: PropTypes.bool
};

const Nameplate = ({item, live, viewer}) => (
    <span className={styles.nameplate}>
        <img className={styles.plateArt} src={overlayOf(item, live)} alt="" loading="lazy" />
        <Face className={styles.plateFace} username={viewer.username} />
        <span className={styles.plateName}>{viewer.displayName}</span>
    </span>
);

Nameplate.propTypes = MiniCard.propTypes;

const Typing = ({item, large, live, viewer}) => (
    <span className={classNames(styles.typing, {[styles.typingLarge]: large, [styles.typingLive]: live})}>
        <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
        <span className={styles.typingText}>
            <strong>{viewer.displayName}</strong>{` ${item.typingText}`}
        </span>
    </span>
);

Typing.propTypes = MiniPage.propTypes;

export const useLivePreview = () => {
    const still = useMediaQuery(REDUCED_MOTION);
    const [pointed, setPointed] = useState(false);
    const [focused, setFocused] = useState(false);
    const handlers = useMemo(() => ({
        onPointerEnter: event => event.pointerType !== 'touch' && setPointed(true),
        onPointerLeave: () => setPointed(false),
        onFocus: () => setFocused(true),
        onBlur: () => setFocused(false)
    }), []);
    return {live: (pointed || focused) && !still && !savesData(), handlers};
};

const ShopPreview = ({className, item, live, viewer, wide}) => {
    let content = <MiniCard item={item} live={live} viewer={viewer} />;
    if (item.type === 'overlay') {
        content = <Worn className={styles.gridWorn} item={item} live={live} username={viewer.username} />;
    } else if (item.type === 'wallpaper') {
        content = <MiniPage item={item} live={live} viewer={viewer} />;
    } else if (item.type === 'nameplate') {
        content = <Nameplate item={item} live={live} viewer={viewer} />;
    } else if (item.type === 'typing_indicator') {
        content = <Typing item={item} live={live} viewer={viewer} />;
    }
    return (
        <span className={classNames(styles.stage, {[styles.wide]: wide}, className)} aria-hidden="true">
            {content}
        </span>
    );
};

ShopPreview.propTypes = {
    className: PropTypes.string,
    item: PropTypes.object.isRequired,
    live: PropTypes.bool,
    viewer: viewerShape.isRequired,
    wide: PropTypes.bool
};

export const ShopItemStage = ({className, item, viewer}) => {
    const {text} = useCommunityIntl();
    const still = useMediaQuery(REDUCED_MOTION);
    const [moving, setMoving] = useState(!still && !savesData());
    const {id, type} = item;

    useEffect(() => {
        setMoving(!still && !savesData());
    }, [id, still]);

    let content = null;
    if (type === 'overlay') {
        content = (
            <span className={styles.stageWorn}>
                <Worn className={styles.largeWorn} item={item} live={moving} username={viewer.username} />
                <span className={styles.stageName}>
                    <strong>{viewer.displayName}</strong>
                    {viewer.username ? <span>{`@${viewer.username}`}</span> : null}
                </span>
            </span>
        );
    } else if (type === 'wallpaper') {
        content = <MiniPage item={item} large live={moving} viewer={viewer} />;
    } else if (type === 'nameplate') {
        content = <Nameplate item={item} live={moving} viewer={viewer} />;
    } else if (type === 'typing_indicator') {
        content = <Typing item={item} large live={moving} viewer={viewer} />;
    } else {
        content = <ShopProfileCard item={item} paused={!moving} viewer={viewer} />;
    }

    const canPause = Boolean(item.imageUrl) &&
        (isVideoType(type) ||
            (type === 'nameplate' && item.animated && Boolean(item.thumbUrl)) ||
            ((type === 'profile_overlay' || type === 'overlay') && Boolean(item.thumbUrl)));
    const label = moving ? text('Pause preview') : text('Play preview');
    return (
        <div className={classNames(styles.itemStage, className)}>
            <div
                className={styles.itemPreview}
                role="img"
                aria-label={text('Preview of {value1}', {value1: item.name})}
            >
                {content}
            </div>
            {canPause ? (
                <button
                    type="button"
                    className={styles.toggle}
                    onClick={() => setMoving(value => !value)}
                    aria-label={label}
                    title={label}
                >
                    {moving ? <Pause size={15} /> : <Play size={15} />}
                </button>
            ) : null}
        </div>
    );
};

ShopItemStage.propTypes = {
    className: PropTypes.string,
    item: PropTypes.object.isRequired,
    viewer: viewerShape.isRequired
};

export default ShopPreview;
