import PropTypes from 'prop-types';
import React, {useEffect, useLayoutEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {Plus} from 'lucide-react';
import api, {editorUrl, projectUrl} from '../api';
import {track} from '../analytics.js';
import {useCommunityIntl} from '../i18n.jsx';
import {smallThumbnail} from '../sized-thumbnail.js';
import {getLastEditedProject} from '../../lib/mw/recent-projects';
import Button from './ui/Button.jsx';
import {DeviceBackup} from './HomeWorkspace.jsx';
import styles from './HomeHero.module.css';

const WALL_ANGLE = 5 * Math.PI / 180;
const WALL_GAP = 12;
const WALL_SPEED = 45;
const TILE_RATIO = 4 / 3;
const MIN_TILE = 48;
const WALL_PROJECTS = 24;

const wallLayout = (width, height) => {
    const sin = Math.sin(WALL_ANGLE);
    const cos = Math.cos(WALL_ANGLE);
    const band = Math.ceil((height * cos) + (width * sin)) + WALL_GAP;
    const length = Math.ceil((width * cos) + (height * sin));
    const target = width < 520 || height < 260 ? 96 : 130;
    const rows = Math.max(2, Math.round(band / (target + WALL_GAP)));
    const tile = Math.max(MIN_TILE, Math.floor((band - ((rows + 1) * WALL_GAP)) / rows));
    return {band, length, rows, tile};
};

const wallRows = (projects, rows, perRow) => Array.from({length: rows}, (_, row) => {
    const own = projects.filter((project, index) => index % rows === row);
    const source = own.length ? own : projects;
    const filled = [];
    while (filled.length < perRow) filled.push(...source);
    return filled;
});

const useWallLayout = element => {
    const [layout, setLayout] = useState(null);
    useLayoutEffect(() => {
        if (!element) return;
        const measure = () => {
            const {width, height} = element.getBoundingClientRect();
            if (!width || !height) return;
            const next = wallLayout(width, height);
            setLayout(previous => (
                previous && previous.band === next.band && previous.length === next.length &&
                    previous.rows === next.rows && previous.tile === next.tile ? previous : next
            ));
        };
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, [element]);
    return layout;
};

const WallRow = ({projects, tile}) => {
    const span = projects.length * (Math.round(tile * TILE_RATIO) + WALL_GAP);
    return (
        <div
            className={styles.wallRow}
            style={{animationDuration: `${Math.round(span / WALL_SPEED)}s`}}
        >
            {[...projects, ...projects].map((project, index) => (
                <Link
                    key={index}
                    to={projectUrl(project)}
                    className={styles.wallTile}
                    tabIndex={-1}
                >
                    <img
                        src={smallThumbnail(project.thumbUrl)}
                        alt=""
                        decoding="async"
                    />
                </Link>
            ))}
        </div>
    );
};

WallRow.propTypes = {
    projects: PropTypes.arrayOf(PropTypes.object).isRequired,
    tile: PropTypes.number.isRequired
};

const wallProjects = projects => {
    const seen = new Set();
    return projects.filter(project => {
        const {thumbUrl, projectShadowBanned, ownerShadowBanned, ownerBanned} = project;
        if (!thumbUrl || projectShadowBanned || ownerShadowBanned || ownerBanned) return false;
        if (seen.has(project.id)) return false;
        seen.add(project.id);
        return true;
    });
};

const useWallProjects = () => {
    const [projects, setProjects] = useState(null);
    useEffect(() => {
        let active = true;
        api.explore({sort: 'loved', limit: WALL_PROJECTS})
            .then(data => active && setProjects(wallProjects(data.projects || [])))
            .catch(() => active && setProjects([]));
        return () => {
            active = false;
        };
    }, []);
    return projects;
};

const SignedOutCopy = ({login}) => {
    const {text} = useCommunityIntl();
    return (
        <>
            <h1>{text('Scratch Supercharged')}</h1>
            <p>{text('MistWarp is a free block-based editor for making projects and sharing them with everyone.')}</p>
            <div className={styles.actions}>
                <Button
                    as="a"
                    variant="primary"
                    className={styles.main}
                    href={editorUrl()}
                    onClick={() => track('start_creating', {variant: 'home'})}
                >
                    <Plus
                        size={16}
                        aria-hidden="true"
                    />
                    {text('Start creating')}
                </Button>
                <Button className={styles.other} onClick={login}>{text('Sign in')}</Button>
            </div>
            <DeviceBackup className={styles.backup} />
        </>
    );
};

SignedOutCopy.propTypes = {
    login: PropTypes.func
};

const SignedInCopy = ({username}) => {
    const {text} = useCommunityIntl();
    const last = getLastEditedProject(username);
    return (
        <>
            <h1>{text('Welcome back, {username}', {username})}</h1>
            <div className={styles.actions}>
                <Button
                    as="a"
                    variant="primary"
                    className={styles.main}
                    href={editorUrl()}
                    onClick={() => track('start_creating', {variant: 'home'})}
                >
                    <Plus
                        size={16}
                        aria-hidden="true"
                    />
                    {text('New project')}
                </Button>
                {last ? (
                    <Button
                        as="a"
                        className={styles.other}
                        href={editorUrl({platformProject: last.id})}
                    >
                        {text('Continue editing')}
                    </Button>
                ) : (
                    <Button
                        as={Link}
                        className={styles.other}
                        to="/mystuff"
                    >
                        {text('My stuff')}
                    </Button>
                )}
            </div>
        </>
    );
};

SignedInCopy.propTypes = {
    username: PropTypes.string.isRequired
};

const HomeHero = ({loading, login, username}) => {
    const projects = useWallProjects();
    const [wall, setWall] = useState(null);
    const layout = useWallLayout(wall);
    const hasWall = !projects || projects.length > 0;
    const perRow = layout ? Math.ceil(layout.length / (Math.round(layout.tile * TILE_RATIO) + WALL_GAP)) + 1 : 0;
    return (
        <section className={styles.hero}>
            <div className={styles.inner}>
                <div className={styles.copy}>
                    {loading ? null : username ? <SignedInCopy username={username} /> : <SignedOutCopy login={login} />}
                </div>
            </div>
            {hasWall ? (
                <div
                    ref={setWall}
                    className={styles.wallArea}
                    aria-hidden="true"
                >
                    {layout && projects ? (
                        <div
                            className={styles.wall}
                            style={{
                                '--wall-band': `${layout.band}px`,
                                '--wall-length': `${layout.length}px`,
                                '--wall-tile': `${layout.tile}px`,
                                '--wall-gap': `${WALL_GAP}px`
                            }}
                        >
                            {wallRows(projects, layout.rows, perRow).map((row, index) => (
                                <WallRow
                                    key={index}
                                    projects={row}
                                    tile={layout.tile}
                                />
                            ))}
                        </div>
                    ) : null}
                </div>
            ) : null}
        </section>
    );
};

HomeHero.propTypes = {
    loading: PropTypes.bool,
    login: PropTypes.func,
    username: PropTypes.string
};

export default HomeHero;
