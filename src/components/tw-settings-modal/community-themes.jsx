import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage, injectIntl, intlShape} from 'react-intl';
import {ArrowLeft, Check, CircleAlert, ExternalLink, Heart, Search} from 'lucide-react';

import {Theme} from '../../lib/themes/index.js';
import {CustomTheme, customThemeManager} from '../../lib/themes/custom-themes.js';
import {likeTheme, likedThemes, listThemes, saveTheme, subscribeIdentity} from '../../lib/themes/community-themes.js';
import Button from '../button/button.jsx';
import ThemeStill from '../theme-still/theme-still.jsx';
import messages from './custom-themes-messages.js';

import styles from './custom-themes.css';

const SORTS = [
    {value: 'likes', message: messages.sortLikes},
    {value: 'newest', message: messages.sortNewest},
    {value: 'downloads', message: messages.sortDownloads}
];

const matches = (theme, query) => {
    const needle = query.trim().toLowerCase();
    return !needle || [theme.name, theme.description, theme.owner]
        .some(value => String(value || '').toLowerCase()
            .includes(needle));
};

const CommunityThemes = ({intl, theme, onBack, onChangeTheme, onOpenThemePage}) => {
    const [themes, setThemes] = React.useState(null);
    const [liked, setLiked] = React.useState(() => new Set());
    const [sort, setSort] = React.useState(SORTS[0].value);
    const [query, setQuery] = React.useState('');
    const [attempt, setAttempt] = React.useState(0);
    const [loadFailed, setLoadFailed] = React.useState(false);
    const [busy, setBusy] = React.useState('');
    const [error, setError] = React.useState('');
    const mounted = React.useRef(true);
    const backRef = React.useRef(null);

    React.useEffect(() => {
        mounted.current = true;
        if (backRef.current) backRef.current.focus();
        return () => {
            mounted.current = false;
        };
    }, []);

    React.useEffect(() => {
        let active = true;
        setThemes(null);
        setLoadFailed(false);
        listThemes(sort)
            .then(found => active && setThemes(found))
            .catch(() => active && setLoadFailed(true));
        return () => {
            active = false;
        };
    }, [attempt, sort]);

    React.useEffect(() => {
        let owner = null;
        let active = true;
        const unsubscribe = subscribeIdentity(({user}) => {
            const next = (user && user.username) || '';
            if (next === owner) return;
            owner = next;
            likedThemes()
                .then(ids => active && owner === next && setLiked(new Set(ids)))
                .catch(() => {});
        });
        return () => {
            active = false;
            unsubscribe();
        };
    }, []);

    const run = React.useCallback(async (event, action) => {
        const listing = themes.find(item => item.id === event.currentTarget.dataset.id);
        if (busy || !listing) return;
        setBusy(listing.id);
        setError('');
        try {
            await action(listing);
        } catch (failure) {
            if (mounted.current) setError(failure.message || intl.formatMessage(messages.errorCommunity));
        } finally {
            if (mounted.current) setBusy('');
        }
    }, [busy, intl, themes]);

    const handleUse = React.useCallback(event => run(event, async listing => {
        const saved = await saveTheme(listing);
        if (mounted.current) onChangeTheme(saved);
    }), [onChangeTheme, run]);

    const handleLike = React.useCallback(event => run(event, async ({id}) => {
        const result = await likeTheme(id);
        if (!mounted.current) return;
        setLiked(current => {
            const next = new Set(current);
            if (result.liked) next.add(id);
            else next.delete(id);
            return next;
        });
        setThemes(current => current && current.map(item => (item.id === id ? {...item, likes: result.likes} : item)));
    }), [run]);

    const handleOpenPage = React.useCallback(event => {
        onOpenThemePage(event.currentTarget.dataset.id);
    }, [onOpenThemePage]);

    const handleQuery = React.useCallback(event => setQuery(event.target.value), []);
    const handleSort = React.useCallback(event => setSort(event.target.value), []);
    const handleRetry = React.useCallback(() => setAttempt(value => value + 1), []);

    const activeId = theme instanceof CustomTheme && customThemeManager.getTheme(theme.uuid) ?
        customThemeManager.getTheme(theme.uuid).sourceId : '';
    const visible = (themes || []).filter(item => matches(item, query));

    return (
        <React.Fragment>
            <div className={styles.communityHead}>
                <div className={styles.editorTitleRow}>
                    <button
                        ref={backRef}
                        type="button"
                        className={styles.iconButton}
                        aria-label={intl.formatMessage(messages.back)}
                        title={intl.formatMessage(messages.back)}
                        onClick={onBack}
                    >
                        <ArrowLeft size={18} />
                    </button>
                    <h3 className={styles.editorTitle}>
                        <FormattedMessage {...messages.communityTitle} />
                    </h3>
                </div>
                <div className={styles.communityFilters}>
                    <label className={styles.search}>
                        <Search
                            aria-hidden="true"
                            size={16}
                        />
                        <input
                            type="search"
                            className={styles.textInput}
                            aria-label={intl.formatMessage(messages.searchThemes)}
                            placeholder={intl.formatMessage(messages.searchThemes)}
                            value={query}
                            onChange={handleQuery}
                        />
                    </label>
                    <select
                        className={classNames(styles.textInput, styles.sort)}
                        aria-label={intl.formatMessage(messages.sortThemes)}
                        value={sort}
                        onChange={handleSort}
                    >
                        {SORTS.map(item => (
                            <option
                                key={item.value}
                                value={item.value}
                            >
                                {intl.formatMessage(item.message)}
                            </option>
                        ))}
                    </select>
                </div>
            </div>
            {error ? (
                <div
                    className={classNames(styles.status, styles.statusError)}
                    role="alert"
                >
                    <CircleAlert size={16} />
                    <span className={styles.statusText}>{error}</span>
                </div>
            ) : null}
            {loadFailed ? (
                <div
                    className={styles.empty}
                    role="alert"
                >
                    <span className={styles.emptyText}>
                        <FormattedMessage {...messages.errorCommunity} />
                    </span>
                    <Button
                        variant="secondary"
                        onClick={handleRetry}
                    >
                        <FormattedMessage {...messages.tryAgain} />
                    </Button>
                </div>
            ) : themes === null || visible.length === 0 ? (
                <div
                    className={styles.empty}
                    role="status"
                >
                    <span className={styles.emptyText}>
                        <FormattedMessage {...(themes === null ? messages.loadingThemes : messages.noThemesFound)} />
                    </span>
                </div>
            ) : (
                <ul
                    className={styles.grid}
                    aria-busy={Boolean(busy)}
                >
                    {visible.map(item => {
                        const active = item.id === activeId;
                        const isLiked = liked.has(item.id);
                        const values = {themeName: item.name};
                        return (
                            <li
                                key={item.id}
                                className={classNames(styles.tile, {
                                    [styles.tileActive]: active,
                                    [styles.tileBusy]: busy === item.id
                                })}
                            >
                                <button
                                    type="button"
                                    className={styles.tilePreviewButton}
                                    data-id={item.id}
                                    aria-pressed={active}
                                    aria-label={intl.formatMessage(messages.useCommunityTheme, values)}
                                    onClick={handleUse}
                                >
                                    <ThemeStill
                                        className={styles.preview}
                                        theme={item.theme}
                                    />
                                    {active ? (
                                        <span className={styles.activeBadge}>
                                            <Check size={12} />
                                            <FormattedMessage {...messages.active} />
                                        </span>
                                    ) : null}
                                </button>
                                <div className={styles.tileActions}>
                                    <button
                                        type="button"
                                        className={styles.iconButton}
                                        data-id={item.id}
                                        aria-label={intl.formatMessage(messages.openThemePage, values)}
                                        title={intl.formatMessage(messages.openThemePage, values)}
                                        onClick={handleOpenPage}
                                    >
                                        <ExternalLink size={16} />
                                    </button>
                                </div>
                                <div className={styles.communityInfo}>
                                    <div className={styles.tileInfo}>
                                        <span
                                            className={styles.tileName}
                                            title={item.name}
                                        >
                                            {item.name}
                                        </span>
                                        <span className={styles.tileMeta}>
                                            <FormattedMessage
                                                {...messages.byAuthor}
                                                values={{author: item.owner}}
                                            />
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        className={classNames(styles.like, {[styles.liked]: isLiked})}
                                        data-id={item.id}
                                        aria-pressed={isLiked}
                                        aria-label={intl.formatMessage(messages.likeTheme, values)}
                                        title={intl.formatMessage(messages.likeTheme, values)}
                                        onClick={handleLike}
                                    >
                                        <Heart
                                            size={14}
                                            fill={isLiked ? 'currentColor' : 'none'}
                                        />
                                        {item.likes || 0}
                                    </button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </React.Fragment>
    );
};

CommunityThemes.propTypes = {
    intl: intlShape.isRequired,
    onBack: PropTypes.func.isRequired,
    onChangeTheme: PropTypes.func.isRequired,
    onOpenThemePage: PropTypes.func.isRequired,
    theme: PropTypes.instanceOf(Theme)
};

export default injectIntl(CommunityThemes);
