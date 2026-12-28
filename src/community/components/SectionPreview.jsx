import PropTypes from 'prop-types';
import React, {lazy, Suspense, useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {importWithRetry} from '../../lib/lazy-with-retry.js';
import {useCommunityIntl} from '../i18n.jsx';
import loadSectionPreview from '../section-previews.js';
import Avatar from './Avatar.jsx';
import ProjectThumbnail from './ProjectThumbnail.jsx';
import styles from './SectionPreview.module.css';

const ThemePreview = lazy(() => importWithRetry(() => import('./ThemePreview.jsx'))
    .catch(() => ({default: () => null})));

const Media = ({item}) => (item.project ? (
    <ProjectThumbnail
        className={styles.image}
        fallbackClassName={styles.fallback}
        project={item.project}
    />
) : (
    <Suspense fallback={null}>
        <ThemePreview
            className={styles.image}
            theme={item.theme}
        />
    </Suspense>
));

Media.propTypes = {item: PropTypes.object.isRequired};

const SectionPreview = ({onEmpty, onSelect, section}) => {
    const {text} = useCommunityIntl();
    const [items, setItems] = useState(null);
    useEffect(() => {
        let active = true;
        loadSectionPreview(section)
            .catch(() => [])
            .then(loaded => {
                if (!active) return;
                setItems(loaded);
                if (!loaded.length) onEmpty(section);
            });
        return () => {
            active = false;
        };
    }, [onEmpty, section]);

    if (!items) {
        return (
            <div
                className={styles.preview}
                aria-hidden="true"
            ><span className={styles.skeleton} /></div>
        );
    }
    if (!items.length) return null;

    if (section === 'community') {
        return (
            <div className={styles.preview}>
                <ul className={styles.people}>
                    {items.map(person => (
                        <li key={person.key}>
                            <Link
                                aria-label={person.name}
                                className={styles.person}
                                onClick={onSelect}
                                title={person.name}
                                to={person.to}
                            >
                                <Avatar
                                    size={52}
                                    username={person.name}
                                />
                            </Link>
                        </li>
                    ))}
                </ul>
                <p className={styles.caption}>{text('Creators with the most loved projects')}</p>
            </div>
        );
    }

    const [front, ...behind] = items;
    return (
        <div className={styles.preview}>
            <Link
                className={styles.feature}
                onClick={onSelect}
                to={front.to}
            >
                <span className={section === 'workshop' ? styles.wideStack : styles.stack}>
                    {behind.reverse().map((item, index) => (
                        <span
                            aria-hidden="true"
                            className={behind.length - index === 1 ? styles.second : styles.third}
                            key={item.key}
                        ><Media item={item} /></span>
                    ))}
                    <span className={styles.front}><Media item={front} /></span>
                </span>
                <strong className={styles.name}>{front.name}</strong>
                <span className={styles.caption}>
                    {section === 'projects' ?
                        text('Trending project by {owner}', {owner: front.owner}) :
                        text('Popular theme by {owner}', {owner: front.owner})}
                </span>
            </Link>
        </div>
    );
};

SectionPreview.propTypes = {
    onEmpty: PropTypes.func.isRequired,
    onSelect: PropTypes.func.isRequired,
    section: PropTypes.string.isRequired
};

export default SectionPreview;
