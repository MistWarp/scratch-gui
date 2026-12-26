import {useCommunityIntl} from '../i18n.jsx';
/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useEffect, useMemo, useReducer, useState} from 'react';
import {Download, FolderOpen, ImageOff, Link2Off, Palette, Plus} from 'lucide-react';
import {Link, useNavigate, useSearchParams} from 'react-router-dom';
import SectionNav from '../components/SectionNav.jsx';
import ThemePreview from '../components/ThemePreview.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Notice from '../components/ui/Notice.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import {useUser} from '../UserContext.jsx';
import {addToLibrary, findInLibrary, libraryPath, openSharedTheme} from '../theme-library.js';
import {customThemeManager} from '../../lib/themes/custom-themes.js';
import {previewTheme} from '../../lib/themes/themePersistance.js';
import {canStudentSessionLoadUrl} from '../../lib/rotur/student-flag.js';
import {downloadTheme, readThemeLink} from '../../modules/theme-import';
import styles from './ThemeImport.module.css';

const RETRYABLE = ['offline', 'unreachable'];

const problemText = (problem, text) => {
    switch (problem) {
    case 'offline': return text('You are offline. Connect to the internet and try again.');
    case 'missing': return text('This theme is no longer there. Its creator may have removed it.');
    case 'too-large': return text('This file is too large to be a theme.');
    case 'not-a-theme': return text('This link leads to a file that is not a MistWarp theme.');
    case 'student': return text('Student accounts cannot open themes from other sites.');
    case 'link': return text('This theme link is broken. Go back and copy the whole address.');
    default: return text('Could not download this theme. The site may be down, or it may not allow MistWarp to open its files.');
    }
};

const leftOutText = ({picture, fonts}, text) => {
    if (picture && fonts) {
        return text('This theme also has a wallpaper and fonts from other sites. They are not shown here, and load after you add the theme.');
    }
    if (picture) return text('This theme also has a wallpaper from another site. It is not shown here, and loads after you add the theme.');
    if (fonts) return text('This theme also has fonts from Google Fonts. They are not shown here, and load after you add the theme.');
    return '';
};

const NotNow = () => {
    const {text} = useCommunityIntl();
    return <Button as={Link} to="/themes">{text('Not now')}</Button>;
};

const SharedThemeView = ({opened, themeId}) => {
    const {text} = useCommunityIntl();
    const {loading} = useUser();
    const navigate = useNavigate();
    const [error, setError] = useState('');
    const [, refresh] = useReducer(count => count + 1, 0);
    const {shared, theme, preview} = opened;
    const leftOut = leftOutText(opened.leftOut, text);
    const found = findInLibrary(theme, themeId);
    const full = customThemeManager.isFull();

    useEffect(() => previewTheme(preview), [preview]);
    useEffect(() => customThemeManager.subscribe(refresh), []);

    const add = () => {
        try {
            navigate(libraryPath(addToLibrary(shared, themeId).uuid));
        } catch (failure) {
            setError(text('Could not save this theme on this device. Your browser storage may be full or turned off.'));
        }
    };

    let notice = null;
    if (found && !found.changed) {
        notice = text('This theme is already in your library as "{name}".', {name: found.saved.name});
    } else if (found) {
        notice = text('Your library has a different version of this theme, "{name}". Adding this one keeps both.', {
            name: found.saved.name
        });
    }
    const canAdd = !full && (!found || found.changed);

    return (
        <div className={styles.layout}>
            <ThemePreview
                className={styles.preview}
                label={text('{value1} theme preview', {value1: shared.name})}
                theme={preview}
            />
            <div className={styles.info}>
                {shared.author ? <p className={styles.author}>{text('by {owner}', {owner: shared.author})}</p> : null}
                {shared.description ? <p className={styles.description}>{shared.description}</p> : null}
                {leftOut && (!found || found.changed) ? <Notice icon={ImageOff}>{leftOut}</Notice> : null}
                {notice ? <Notice>{notice}</Notice> : null}
                {full && (!found || found.changed) ? (
                    <Notice variant="warning">
                        {text('Your library is full. Remove a theme you no longer use, then come back to add this one.')}
                    </Notice>
                ) : null}
                {error ? <Notice variant="error">{error}</Notice> : null}
                <div className={styles.actions}>
                    {canAdd ? (
                        <Button variant="primary" disabled={loading} onClick={add}>
                            <Plus size={16} />{text('Add to library')}
                        </Button>
                    ) : null}
                    {found || full ? (
                        <Button
                            as={Link}
                            variant={canAdd ? 'secondary' : 'primary'}
                            to={libraryPath(found && found.saved.uuid)}
                        >
                            <FolderOpen size={16} />{text('Open library')}
                        </Button>
                    ) : null}
                    <NotNow />
                </div>
                <p className={styles.help}>
                    {text('You are looking at a preview. Your own theme comes back when you leave this page.')}
                </p>
            </div>
        </div>
    );
};

SharedThemeView.propTypes = {
    opened: PropTypes.shape({
        leftOut: PropTypes.object.isRequired,
        preview: PropTypes.object.isRequired,
        shared: PropTypes.object.isRequired,
        theme: PropTypes.object.isRequired
    }).isRequired,
    themeId: PropTypes.string.isRequired
};

const ThemeLinkView = ({address}) => {
    const {text} = useCommunityIntl();
    const link = useMemo(() => readThemeLink(address), [address]);
    const blocked = !link || !canStudentSessionLoadUrl(link.address);
    const [allowed, setAllowed] = useState(Boolean(link && link.trusted));
    const [attempt, setAttempt] = useState(0);
    const [opened, setOpened] = useState(null);
    const [failure, setFailure] = useState('');
    const problem = blocked ? (link ? 'student' : 'link') : failure;

    useEffect(() => {
        if (blocked || !allowed) return;
        const leaving = new AbortController();
        setFailure('');
        downloadTheme(link.address, leaving.signal)
            .then(file => {
                if (leaving.signal.aborted) return;
                const next = openSharedTheme(file);
                if (next) setOpened(next);
                else setFailure('not-a-theme');
            })
            .catch(error => {
                if (!leaving.signal.aborted) setFailure(error.problem || 'unreachable');
            });
        return () => leaving.abort();
    }, [allowed, attempt, blocked, link]);

    let body;
    if (problem) {
        body = (
            <EmptyState
                icon={Link2Off}
                title={text('Could not open this theme')}
                action={(
                    <React.Fragment>
                        {RETRYABLE.includes(problem) ? (
                            <Button variant="primary" onClick={() => setAttempt(count => count + 1)}>
                                {text('Try again')}
                            </Button>
                        ) : null}
                        <Button as={Link} to="/themes">{text('Browse themes')}</Button>
                    </React.Fragment>
                )}
            >
                {problemText(problem, text)}
            </EmptyState>
        );
    } else if (!allowed) {
        body = (
            <EmptyState
                icon={Download}
                title={text('Download a theme from {host}?', {host: link.host})}
                action={(
                    <React.Fragment>
                        <Button variant="primary" onClick={() => setAllowed(true)}>
                            <Download size={16} />{text('Download theme')}
                        </Button>
                        <NotNow />
                    </React.Fragment>
                )}
            >
                {text('This link leads to a site that is not part of MistWarp. Only continue if you trust it.')}
            </EmptyState>
        );
    } else if (opened) {
        body = <SharedThemeView opened={opened} themeId={link.themeId} />;
    } else {
        body = <StatusMessage>{text('Loading theme…')}</StatusMessage>;
    }

    return (
        <main className={styles.page}>
            <SectionNav active="themes" />
            <PageHeader compact icon={Palette} title={opened ? opened.shared.name : text('Add a theme')} />
            {body}
        </main>
    );
};

ThemeLinkView.propTypes = {
    address: PropTypes.string.isRequired
};

const ThemeImport = () => {
    const [params] = useSearchParams();
    const address = params.get('theme') || '';
    return <ThemeLinkView key={address} address={address} />;
};

export default ThemeImport;
