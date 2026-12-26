import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import React, {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import api, {projectUrl} from '../api';
import {pouncePostId} from '../claw-links.js';
import loadProjectPreview from '../project-preview.js';
import styles from './RichText.module.css';

const MENTION = /@[A-Za-z0-9_](?:[A-Za-z0-9_.-]{0,18}[A-Za-z0-9_])?(?![A-Za-z0-9_-]|\.+[A-Za-z0-9_-])/;
const FULL_MENTION = new RegExp(`^${MENTION.source}$`);
const MARKDOWN_LINK = /^\[([^\]\n]{1,80})\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)$/;
const TOKEN = new RegExp(
    '\\[[^\\]\\n]{1,80}\\]\\((?:https?:\\/\\/[^\\s)]+|\\/[^\\s)]*)\\)|' +
    `https?:\\/\\/[^\\s]+|${MENTION.source}`,
    'g'
);
const PUBLIC_ROUTES = [
    /^\/$/,
    /^\/explore\/?$/,
    /^\/project\/[A-Za-z0-9]+\/?$/,
    /^\/users\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,19}(?:\/(?:followers|following))?\/?$/,
    /^\/spaces\/?$/,
    /^\/spaces\/[A-Za-z0-9_-]+\/?$/,
    /^\/news(?:\/[A-Za-z0-9_-]+)?\/?$/,
    /^\/posts\/[A-Za-z0-9_-]{1,64}\/?$/,
    /^\/(?:leaderboard|roadmap|trust|support|status|stats)\/?$/
];

const LINK_TEXT_MAX = 32;

export const shortLinkText = (url, max = LINK_TEXT_MAX) => {
    const bare = String(url).replace(/^https?:\/\//i, '')
        .replace(/^www\./i, '')
        .replace(/\/$/, '');
    if (bare.length <= max) return bare;
    const cut = `${bare.slice(0, max - 1)}\u2026`;
    const match = bare.match(/^([^/?#]+)\/([^?#]*)([?#].*)?$/);
    const segments = match ? match[2].split('/').filter(Boolean) : [];
    if (segments.length < 2) return cut;
    const last = segments[segments.length - 1];
    const prefix = `${match[1]}/${segments[0]}/${segments.length > 2 ? '\u2026/' : ''}`;
    const room = max - prefix.length;
    if (room < 5) return cut;
    if (last.length > room || match[3]) return `${prefix}${last.slice(0, Math.min(last.length, room - 1))}\u2026`;
    return `${prefix}${last}`;
};

export const splitParts = text => {
    const parts = [];
    let last = 0;
    let match;
    TOKEN.lastIndex = 0;
    while ((match = TOKEN.exec(text)) !== null) {
        const start = match.index;
        const value = match[0];
        if (value.startsWith('@') && start > 0 && /[A-Za-z0-9_-]/.test(text[start - 1])) {
            continue;
        }
        parts.push(text.slice(last, start));
        parts.push(value);
        last = start + value.length;
    }
    parts.push(text.slice(last));
    return parts;
};

const spaceCache = new Map();

const fetchTitle = id => loadProjectPreview({id}).then(project => (project && project.title) || id);

const ProjectLink = ({id}) => {
    const [title, setTitle] = useState(null);
    useEffect(() => {
        let cancelled = false;
        fetchTitle(id).then(t => !cancelled && setTitle(t));
        return () => {
            cancelled = true;
        };
    }, [id]);
    return <Link className={styles.internalLink} to={projectUrl(id)}>{title || id}</Link>;
};

const fetchSpace = id => {
    if (!spaceCache.has(id)) {
        spaceCache.set(id, api.getSpace(id)
            .then(data => data.space || null)
            .catch(() => null));
    }
    return spaceCache.get(id);
};

const SpaceLink = ({id}) => {
    const [space, setSpace] = useState(null);
    useEffect(() => {
        let cancelled = false;
        fetchSpace(id).then(value => !cancelled && setSpace(value));
        return () => {
            cancelled = true;
        };
    }, [id]);
    return (
        <Link className={styles.internalLink} to={`/spaces/${id}`}>
            {space && space.title ? space.title : id}
        </Link>
    );
};

export const internalMistWarpRoute = destination => {
    const pounceId = pouncePostId(destination);
    if (pounceId) return `/posts/${encodeURIComponent(pounceId)}`;
    try {
        if (destination.startsWith('//')) return null;
        const base = typeof window === 'undefined' ? 'https://mistwarp.org' : window.location.origin;
        const parsed = new URL(destination, base);
        const localHosts = ['mistwarp.org', 'warp.mistium.com'];
        if (typeof window !== 'undefined') localHosts.push(window.location.host);
        if (!localHosts.includes(parsed.host)) return null;
        if (!PUBLIC_ROUTES.some(pattern => pattern.test(parsed.pathname))) return null;
        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch (e) {
        return null;
    }
};

export const markdownLink = value => {
    const match = String(value).match(MARKDOWN_LINK);
    return match ? {label: match[1], destination: match[2]} : null;
};

const InternalLink = ({route, label}) => {
    const {text: communityText} = useCommunityText();
    if (label) return <Link className={styles.internalLink} to={route}>{label}</Link>;
    if (route === '/') return <Link className={styles.internalLink} to="/">{communityText('MistWarp')}</Link>;
    const project = route.match(/^\/project\/([A-Za-z0-9]+)\/?$/);
    if (project) return <ProjectLink id={project[1]} />;
    const space = route.match(/^\/spaces\/([A-Za-z0-9_-]+)\/?$/);
    if (space) return <SpaceLink id={space[1]} />;
    const user = route.match(/^\/users\/([A-Za-z0-9_][A-Za-z0-9_.-]{0,19})\/?$/);
    if (user) return <Link className={styles.mention} to={route}>@{user[1]}</Link>;
    return <Link className={styles.internalLink} to={route}>{route}</Link>;
};

const RichText = ({text}) => splitParts(String(text || ''))
    .map((part, index) => {
        if (FULL_MENTION.test(part)) {
            return (
                <Link
                    key={index}
                    className={styles.mention}
                    to={`/users/${part.slice(1)}`}
                >{part}</Link>
            );
        }
        const markdown = markdownLink(part);
        if (markdown) {
            const route = internalMistWarpRoute(markdown.destination);
            if (route) return <InternalLink key={index} route={route} label={markdown.label} />;
            return (
                <a
                    key={index}
                    className={styles.externalLink}
                    href={markdown.destination}
                    target="_blank"
                    rel="noreferrer"
                >
                    {markdown.label}
                </a>
            );
        }
        if (!/^https?:\/\//.test(part)) {
            return part;
        }
        const trailing = part.match(/[.,!?)]+$/);
        const url = trailing ? part.slice(0, -trailing[0].length) : part;
        const rest = trailing ? trailing[0] : '';
        const route = internalMistWarpRoute(url);
        if (route) {
            return (
                <React.Fragment key={index}>
                    <InternalLink
                        route={route}
                        label={route.startsWith('/posts/') ? shortLinkText(url) : null}
                    />
                    {rest}
                </React.Fragment>
            );
        }
        return (
            <React.Fragment key={index}>
                <a
                    className={styles.externalLink}
                    href={url}
                    title={url}
                    target="_blank"
                    rel="noreferrer"
                >{shortLinkText(url)}</a>
                {rest}
            </React.Fragment>
        );
    });

export default RichText;
