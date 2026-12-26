import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useEffect, useState} from 'react';
import {Check, LogIn, Palette, Plus, Trash2, Upload} from 'lucide-react';
import {Link, useSearchParams} from 'react-router-dom';
import api from '../api';
import {customThemeManager} from '../../lib/themes/custom-themes.js';
import {applyTheme, detectTheme, THEME_CHANGE_EVENT} from '../../lib/themes/themePersistance.js';
import Button from './ui/Button.jsx';
import ConfirmModal from './ui/ConfirmModal.jsx';
import EmptyState from './ui/EmptyState.jsx';
import IconButton from './ui/IconButton.jsx';
import QuietLink from './ui/QuietLink.jsx';
import Notice from './ui/Notice.jsx';
import SectionHeading from './ui/SectionHeading.jsx';
import StatusMessage from './ui/StatusMessage.jsx';
import UnderlineTabs from './UnderlineTabs.jsx';
import {tabPanelProps} from './SectionTabs.jsx';
import ThemeCard from './ThemeCard.jsx';
import ThemePreview from './ThemePreview.jsx';
import styles from './MyStuffThemes.module.css';
import {local} from '../../modules/storage';

const activeLocalThemeId = themes => {
    try {
        const current = detectTheme();
        return themes.some(theme => theme.uuid === current?.uuid) ? current.uuid : '';
    } catch (error) {
        return '';
    }
};

const storedCustomThemeId = () => {
    try {
        const stored = JSON.parse(local.readString('tw:theme') || '{}');
        return stored.isCustom ? stored.customThemeUuid || '' : '';
    } catch (error) {
        return '';
    }
};

const withThemeFirst = (themes, uuid) => {
    const first = themes.find(theme => theme.uuid === uuid);
    return first ? [first, ...themes.filter(theme => theme !== first)] : themes;
};

const MyStuffThemes = ({onSignIn = null, username = ''}) => {
    const {text: communityText} = useCommunityText();
    const [params, setParams] = useSearchParams();
    const view = username && params.get('themeView') === 'published' ? 'published' : 'library';
    const [localThemes, setLocalThemes] = useState(() => customThemeManager.getAllThemes());
    const [published, setPublished] = useState(null);
    const [publishedError, setPublishedError] = useState(false);
    const [applied, setApplied] = useState(() => activeLocalThemeId(customThemeManager.getAllThemes()));
    const [attempt, setAttempt] = useState(0);
    const [removeTheme, setRemoveTheme] = useState(null);
    const [removeError, setRemoveError] = useState('');
    const savedTheme = localThemes.find(theme => theme.uuid === params.get('saved')) || null;
    const views = [
        {key: 'library', label: communityText('Local library')},
        {key: 'published', label: communityText('Published on Scratch Theme')}
    ];

    useEffect(() => {
        const requestedView = params.get('themeView');
        if (requestedView && requestedView !== 'published') {
            const next = new URLSearchParams(params);
            next.delete('themeView');
            setParams(next, {replace: true});
        }
    }, [params, setParams]);

    useEffect(() => {
        const syncThemes = () => {
            const themes = customThemeManager.getAllThemes();
            const missingStoredTheme = storedCustomThemeId() &&
                !themes.some(theme => theme.uuid === storedCustomThemeId());
            if (missingStoredTheme) applyTheme(detectTheme());
            setLocalThemes(themes);
            setApplied(activeLocalThemeId(themes));
        };
        const unsubscribe = customThemeManager.subscribe(syncThemes);
        window.addEventListener(THEME_CHANGE_EVENT, syncThemes);
        return () => {
            unsubscribe();
            window.removeEventListener(THEME_CHANGE_EVENT, syncThemes);
        };
    }, []);

    useEffect(() => {
        if (view !== 'published') return;
        let active = true;
        setPublished(null);
        setPublishedError(false);
        api.themes({owner: username, sort: 'newest'})
            .then(data => {
                if (active) setPublished(data.themes || []);
            })
            .catch(() => {
                if (active) setPublishedError(true);
            });
        return () => {
            active = false;
        };
    }, [attempt, username, view]);

    const applyLocalTheme = theme => {
        applyTheme(theme);
        setApplied(theme.uuid);
    };
    const setView = nextView => {
        const next = new URLSearchParams(params);
        if (nextView === 'published') next.set('themeView', 'published');
        else next.delete('themeView');
        setParams(next);
    };
    const confirmRemove = () => {
        try {
            customThemeManager.removeTheme(removeTheme.uuid);
            setRemoveTheme(null);
            setRemoveError('');
        } catch (error) {
            setRemoveError(error.message || communityText('Could not remove this theme.'));
        }
    };

    let body;
    if (view === 'library') {
        body = localThemes.length ? (
            <div className={styles.grid}>
                {withThemeFirst(localThemes, params.get('saved')).map(theme => {
                    const active = applied === theme.uuid;
                    return (
                        <article
                            className={classNames(styles.card, {[styles.savedCard]: theme === savedTheme})}
                            key={theme.uuid}
                        >
                            <ThemePreview className={styles.preview} theme={theme} />
                            <div className={styles.body}>
                                <div className={styles.text}>
                                    <strong>{theme.name}</strong>
                                    <span>{active ? communityText('In use on this device') :
                                        theme.description || communityText('Saved on this device')}</span>
                                </div>
                                <Button
                                    size="small"
                                    disabled={active}
                                    className={active ? styles.applied : null}
                                    onClick={() => applyLocalTheme(theme)}
                                >
                                    {active ? <Check size={14} /> : null}
                                    {active ? communityText('Applied') : communityText('Apply')}
                                </Button>
                                <IconButton
                                    className={styles.remove}
                                    label={communityText('Remove {value1}', {value1: theme.name})}
                                    onClick={() => {
                                        setRemoveError('');
                                        setRemoveTheme(theme);
                                    }}
                                ><Trash2 size={15} /></IconButton>
                            </div>
                        </article>
                    );
                })}
            </div>
        ) : (
            <EmptyState
                icon={Palette}
                title={communityText('Your library is empty')}
                action={(
                    <React.Fragment>
                        <Button as={Link} variant="primary" to="/settings?section=theme&tab=custom&themeAction=create">
                            <Plus size={15} />
                            {communityText('Create a theme')}
                        </Button>
                        <Button as={Link} to="/themes">{communityText('Browse themes')}</Button>
                    </React.Fragment>
                )}
            >
                {communityText('Save a theme from Scratch Theme or create one in Theme settings.')}
            </EmptyState>
        );
    } else if (publishedError) {
        body = (
            <StatusMessage compact error onRetry={() => setAttempt(value => value + 1)}>
                {communityText('Could not load your published themes.')}
            </StatusMessage>
        );
    } else if (published === null) {
        body = <StatusMessage compact>{communityText('Loading published themes…')}</StatusMessage>;
    } else if (published.length) {
        body = (
            <div className={styles.grid}>
                {published.map(theme => (
                    <ThemeCard key={theme.id} returnLabel={communityText('Your themes')} theme={theme} />
                ))}
            </div>
        );
    } else {
        body = (
            <EmptyState
                icon={Upload}
                title={communityText('You have not published a theme yet')}
                action={(
                    <Button as={Link} variant="primary" to="/themes?tab=publish">
                        <Upload size={15} />
                        {communityText('Publish a theme')}
                    </Button>
                )}
            >
                {communityText('Share your current theme with the Scratch Theme community.')}
            </EmptyState>
        );
    }

    return (
        <section className={styles.panel}>
            <SectionHeading
                title={communityText('Themes')}
                lead={communityText('Your saved themes live here. Discover more on Scratch Theme.')}
                actions={(
                    <React.Fragment>
                        <QuietLink to="/settings?section=theme&tab=custom">{communityText('Edit library')}</QuietLink>
                        <QuietLink to="/themes">{communityText('Browse themes')}</QuietLink>
                    </React.Fragment>
                )}
            />
            {savedTheme && view === 'library' && applied !== savedTheme.uuid ? (
                <Notice variant="success" className={styles.notice}>
                    {communityText('"{name}" is in your library. Choose Apply to use it.', {name: savedTheme.name})}
                </Notice>
            ) : null}
            {username ? (
                <React.Fragment>
                    <UnderlineTabs
                        items={views}
                        value={view}
                        onChange={setView}
                        className={styles.tabs}
                        ariaLabel={communityText('Theme library sections')}
                        idPrefix="my-themes"
                    />
                    <div {...tabPanelProps('my-themes', view)}>{body}</div>
                </React.Fragment>
            ) : (
                <React.Fragment>
                    <Notice
                        className={styles.notice}
                        action={<Button size="small" onClick={onSignIn}>
                            <LogIn size={14} />{communityText('Sign in')}
                        </Button>}
                    >
                        {communityText('These themes are saved on this device. Sign in to keep them on your account.')}
                    </Notice>
                    {body}
                </React.Fragment>
            )}
            {removeTheme ? (
                <ConfirmModal
                    destructive
                    icon={Trash2}
                    title={communityText('Remove saved theme?')}
                    confirmLabel={communityText('Remove theme')}
                    error={removeError}
                    onConfirm={confirmRemove}
                    onCancel={() => setRemoveTheme(null)}
                >
                    {applied === removeTheme.uuid ?
                        communityText('"{value1}" is active. Removing it will switch MistWarp to its fallback theme.', {
                            value1: removeTheme.name
                        }) :
                        communityText('"{value1}" will be removed from this device.', {value1: removeTheme.name})}
                </ConfirmModal>
            ) : null}
        </section>
    );
};

MyStuffThemes.propTypes = {
    onSignIn: PropTypes.func,
    username: PropTypes.string
};

export {activeLocalThemeId, storedCustomThemeId};
export default MyStuffThemes;
