import PropTypes from 'prop-types';
import React, {useEffect, useState} from 'react';

import useMediaQuery from '../use-media-query.js';
import styles from './ProfileWallpaper.module.css';

const savesData = () => Boolean(navigator.connection && navigator.connection.saveData);

const ProfileWallpaper = ({poster, src}) => {
    const still = useMediaQuery('(prefers-reduced-motion: reduce)') || savesData();
    const [failed, setFailed] = useState(false);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        setFailed(false);
        setReady(false);
    }, [src, poster]);

    const playable = src && !still && !failed;
    if (!playable && !poster) return null;
    return (
        <div className={styles.wallpaper} aria-hidden="true">
            <div className={styles.frame}>
                {poster ? <img src={poster} alt="" /> : null}
                {playable ? (
                    <video
                        key={src}
                        className={ready ? styles.ready : null}
                        src={src}
                        autoPlay
                        muted
                        loop
                        playsInline
                        tabIndex="-1"
                        onPlaying={() => setReady(true)}
                        onError={() => setFailed(true)}
                    />
                ) : null}
            </div>
        </div>
    );
};

ProfileWallpaper.propTypes = {
    poster: PropTypes.string,
    src: PropTypes.string
};

export default ProfileWallpaper;
