import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {Suspense, useCallback, useEffect, useMemo, useState} from 'react';
import {defineMessages, injectIntl, intlShape} from 'react-intl';
import {Check, Copy, Download, GitBranch, GitCommitHorizontal, RotateCcw, Search, X} from 'lucide-react';

import copyText from '../../lib/utils/copy-text.js';
import {filterCommits, layoutTimeline} from '../../modules/project-history';

import styles from './history-view.css';

const HistoryDiffPanel = React.lazy(() => import('./history-diff-panel.jsx'));

const messages = defineMessages({
    search: {
        id: 'mw.git.historyView.search',
        defaultMessage: 'Search commits, authors or IDs',
        description: 'Search the loaded project history'
    },
    find: {
        id: 'mw.git.historyView.find',
        defaultMessage: 'Search',
        description: 'Short search placeholder for the timeline'
    },
    filter: {
        id: 'mw.git.historyView.filter',
        defaultMessage: 'Filter commits by branch',
        description: 'Filter commits without switching the project branch'
    },
    allBranches: {
        id: 'mw.git.historyView.allBranches',
        defaultMessage: 'All branches',
        description: 'Show commits from every branch'
    },
    clear: {
        id: 'mw.git.historyView.clear',
        defaultMessage: 'Clear search',
        description: 'Clear commit search'
    },
    none: {
        id: 'mw.git.historyView.none',
        defaultMessage: 'No matching commits in the loaded history.',
        description: 'Shown when no loaded commit matches the filters'
    },
    commitMessage: {
        id: 'mw.git.historyView.commitMessage',
        defaultMessage: 'Commit message',
        description: 'Short commit message in the project history window'
    },
    commitSave: {
        id: 'mw.git.historyView.commitSave',
        defaultMessage: 'Commit and save',
        description: 'Commit the current changes and save them to MistWarp'
    },
    commitLocal: {
        id: 'mw.git.historyView.commitLocal',
        defaultMessage: 'Commit locally',
        description: 'Add a commit to the local project'
    },
    copy: {
        id: 'mw.git.historyView.copy',
        defaultMessage: 'Copy full commit ID',
        description: 'Copy the full Git commit hash'
    },
    copied: {
        id: 'mw.git.historyView.copied',
        defaultMessage: 'Copied',
        description: 'The full Git commit hash was copied'
    },
    initialComparison: {
        id: 'mw.git.historyView.initialComparison',
        defaultMessage: 'Empty project',
        description: 'Default comparison for the first commit in a project'
    },
    heading: {
        id: 'mw.git.historyView.heading',
        defaultMessage: 'Project history',
        description: 'Heading of the commit list in the project history window'
    },
    uncommitted: {
        id: 'mw.git.historyView.uncommitted',
        defaultMessage: 'Uncommitted changes',
        description: 'Entry at the top of the project history for edits that are not committed yet'
    },
    uncommittedMeta: {
        id: 'mw.git.historyView.uncommittedMeta',
        defaultMessage: '{count, plural, one {# file changed} other {# files changed}} since the last commit',
        description: 'Details under the uncommitted changes entry in the project history'
    },
    untitled: {
        id: 'mw.git.historyView.untitled',
        defaultMessage: 'Untitled commit',
        description: 'Shown for a commit without a message in the project history'
    },
    loadMore: {
        id: 'mw.git.historyView.loadMore',
        defaultMessage: 'Load older commits',
        description: 'Button at the bottom of the project history that loads more commits'
    },
    empty: {
        id: 'mw.git.historyView.empty',
        defaultMessage: 'No commits yet.',
        description: 'Shown when the project history has no commits'
    },
    pick: {
        id: 'mw.git.historyView.pick',
        defaultMessage: 'Choose a commit to see what changed.',
        description: 'Shown in the project history detail pane when nothing is selected'
    },
    loading: {
        id: 'mw.git.historyView.loading',
        defaultMessage: 'Loading changes…',
        description: 'Shown while the changes of a commit are loading in the project history'
    },
    failed: {
        id: 'mw.git.historyView.failed',
        defaultMessage: 'Could not load the changes for this commit.',
        description: 'Shown when the changes of a commit could not be loaded in the project history'
    },
    compareWith: {
        id: 'mw.git.historyView.compareWith',
        defaultMessage: 'Compare with',
        description: 'Label of the menu that picks which commit the selected commit is compared against'
    },
    previousCommit: {
        id: 'mw.git.historyView.previousCommit',
        defaultMessage: 'Previous commit',
        description: 'Compare menu option that compares a commit with the commit before it'
    },
    firstCommit: {
        id: 'mw.git.historyView.firstCommit',
        defaultMessage: 'This is the first commit, so everything in it is new.',
        description: 'Shown above the changes of the first commit in the project history'
    },
    restore: {
        id: 'mw.git.historyView.restore',
        defaultMessage: 'Restore this commit',
        description: 'Button that replaces the editor project with the selected commit'
    },
    download: {
        id: 'mw.git.historyView.download',
        defaultMessage: 'Download as .sb3',
        description: 'Button that downloads the selected commit as a Scratch project file'
    },
    byline: {
        id: 'mw.git.historyView.byline',
        defaultMessage: '{author}, {time}',
        description: 'Author and time of a commit in the project history, for example "mist, 3 hours ago"'
    }
});

const ROW_HEIGHT = 62;
const LANE_COLORS = ['#8b5cf6', '#06b6d4', '#f97316', '#22c55e', '#ec4899', '#eab308', '#3b82f6'];
const RELATIVE_UNITS = [
    ['year', 365 * 24 * 3600],
    ['month', 30 * 24 * 3600],
    ['week', 7 * 24 * 3600],
    ['day', 24 * 3600],
    ['hour', 3600],
    ['minute', 60],
    ['second', 1]
];

const firstLine = text => String(text || '').split('\n')[0].trim();

const restOfMessage = text => String(text || '').split('\n')
    .slice(1)
    .join('\n')
    .trim();

const relativeTime = (locale, timestamp) => {
    if (!timestamp) return '';
    const seconds = Math.round(timestamp - (Date.now() / 1000));
    const [unit, size] = RELATIVE_UNITS.find(([, length]) => Math.abs(seconds) >= length) || ['second', 1];
    try {
        return new Intl.RelativeTimeFormat(locale, {numeric: 'auto'}).format(Math.round(seconds / size), unit);
    } catch (e) {
        return new Date(timestamp * 1000).toLocaleString();
    }
};

const absoluteTime = (locale, timestamp) => {
    if (!timestamp) return '';
    try {
        return new Date(timestamp * 1000).toLocaleString(locale);
    } catch (e) {
        return new Date(timestamp * 1000).toISOString();
    }
};

const authorOf = commit => (commit && commit.author && commit.author.name) || '';
const timestampOf = commit => (commit && commit.author && commit.author.timestamp) || 0;

const bylineOf = (t, locale, commit) => {
    const time = relativeTime(locale, timestampOf(commit));
    const author = authorOf(commit);
    return author ? t(messages.byline, {author, time}) : time;
};

const laneWidth = layout => Math.min(14, 56 / Math.max(1, layout.laneCount - 1));
const graphWidth = layout => 36 + (laneWidth(layout) * Math.max(0, layout.laneCount - 1));

const Lanes = ({layout, headOid, top, branchColors}) => {
    if (!layout.rows.length) return null;
    const point = node => ({
        x: 19 + (node.lane * laneWidth(layout)),
        y: top + (node.row * ROW_HEIGHT) + (ROW_HEIGHT / 2)
    });
    const color = node => branchColors[node.branch] || LANE_COLORS[node.lane % LANE_COLORS.length];
    const height = top + (layout.rows.length * ROW_HEIGHT);
    const tip = layout.rows.find(row => row.oid === headOid);
    return (
        <svg
            aria-hidden="true"
            className={styles.lanes}
            height={height}
            width={graphWidth(layout)}
        >
            {top > 0 && tip && (
                <g
                    fill="none"
                    stroke={color(tip)}
                    strokeWidth="2"
                >
                    <path
                        d={`M 19 ${(top / 2) + 6} V ${point(tip).y}`}
                        strokeDasharray="4 4"
                    />
                    <circle
                        cx={19}
                        cy={top / 2}
                        r={5}
                    />
                </g>
            )}
            {layout.edges.map((edge, index) => {
                const from = point(edge.from);
                const to = point(edge.to);
                const middle = (from.y + to.y) / 2;
                return (
                    <path
                        d={`M ${from.x} ${from.y} C ${from.x} ${middle}, ${to.x} ${middle}, ${to.x} ${to.y}`}
                        fill="none"
                        key={`${edge.from.oid}-${edge.to.oid}-${index}`}
                        stroke={color(edge.from.lane >= edge.to.lane ? edge.from : edge.to)}
                        strokeWidth="2"
                    />
                );
            })}
            {layout.rows.map(node => {
                const p = point(node);
                const head = node.oid === headOid;
                return (
                    <circle
                        className={head ? styles.headNode : null}
                        cx={p.x}
                        cy={p.y}
                        fill={color(node)}
                        key={node.oid}
                        r={head ? 5.5 : 4}
                    />
                );
            })}
        </svg>
    );
};

Lanes.propTypes = {
    branchColors: PropTypes.object.isRequired,
    headOid: PropTypes.string,
    layout: PropTypes.object.isRequired,
    top: PropTypes.number.isRequired
};

const HistoryView = props => {
    const {
        branchColors,
        busy,
        changeCount,
        cloudCommit,
        commitMessage,
        currentBranch,
        detail,
        graph,
        hasMore,
        intl,
        selection
    } = props;
    const locale = intl.locale;
    const t = (descriptor, values) => intl.formatMessage(descriptor, values);
    const [search, setSearch] = useState('');
    const [branch, setBranch] = useState('');
    const [copied, setCopied] = useState(null);
    const [copyFailed, setCopyFailed] = useState(null);
    const logs = graph?.branchLogs || [];
    const branches = graph?.branches || [];
    const branchFilter = branches.includes(branch) ? branch : '';
    const nodes = graph?.nodes || [];
    const filtered = useMemo(() => filterCommits(nodes, logs, branchFilter, search),
        [nodes, logs, branchFilter, search]);
    const layout = useMemo(() => layoutTimeline(filtered, logs, branchFilter || currentBranch),
        [logs, filtered, currentBranch, branchFilter]);
    useEffect(() => {
        if (!copied) return () => {};
        const timer = setTimeout(() => setCopied(null), 1600);
        return () => clearTimeout(timer);
    }, [copied]);
    const handleCopy = useCallback(event => {
        const oid = event.currentTarget.dataset.oid;
        copyText(oid).then(() => {
            setCopyFailed(null);
            setCopied(oid);
        }, () => setCopyFailed(oid));
    }, []);
    const changeFilter = useCallback(event => setBranch(event.target.value), []);
    const changeSearch = useCallback(event => setSearch(event.target.value), []);
    const clearSearch = useCallback(() => setSearch(''), []);
    const handleSearchKey = useCallback(event => {
        if (event.key === 'Escape' && search) {
            event.stopPropagation();
            clearSearch();
        }
        if (event.key === 'Enter' && filtered.length) props.onSelectCommit(filtered[0].oid);
    }, [search, clearSearch, filtered, props.onSelectCommit]);
    const submitCommit = useCallback(event => {
        event.preventDefault();
        if (!busy && currentBranch && commitMessage.trim()) props.onCommit();
    }, [busy, currentBranch, commitMessage, props.onCommit]);
    const handleCommitKey = useCallback(event => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing) submitCommit(event);
    }, [submitCommit]);
    const headOid = logs.find(entry => entry.branch === currentBranch)?.oids?.[0];
    const viewingCurrent = (!branchFilter || branchFilter === currentBranch) && !search.trim();
    const showWorktree = changeCount > 0 && viewingCurrent;
    const top = showWorktree ? ROW_HEIGHT : 0;
    const selectedIndex = selection && selection.kind === 'commit' ?
        nodes.findIndex(node => node.oid === selection.oid) : -1;
    const selectedNode = selectedIndex === -1 ? null : nodes[selectedIndex];
    const compareNodes = selectedNode ? nodes.filter(node => node.oid !== selectedNode.oid) : [];

    const renderDetailBody = () => {
        if (!selection) return <p className={styles.placeholder}>{t(messages.pick)}</p>;
        if (!detail || detail.status === 'loading') {
            return <p className={styles.placeholder}>{t(messages.loading)}</p>;
        }
        if (detail.status === 'error') {
            return (
                <p className={classNames(styles.placeholder, styles.errorText)}>
                    {t(messages.failed)}
                    {detail.error ? <span className={styles.errorDetail}>{detail.error}</span> : null}
                </p>
            );
        }
        return (
            <React.Fragment>
                {selection.kind === 'commit' && !detail.data.base ? (
                    <p className={styles.note}>{t(messages.firstCommit)}</p>
                ) : null}
                <Suspense fallback={<p className={styles.placeholder}>{t(messages.loading)}</p>}>
                    <HistoryDiffPanel
                        assets={detail.data.assets}
                        diff={detail.data.diff}
                        fileTexts={detail.data.fileTexts}
                        locale={locale}
                    />
                </Suspense>
            </React.Fragment>
        );
    };

    const renderDetailHeader = () => {
        if (!selectedNode) return null;
        const commit = selectedNode.commit || {};
        const body = restOfMessage(commit.message);
        return (
            <header className={styles.detailHeader}>
                <div className={styles.detailTitleRow}>
                    <GitCommitHorizontal
                        aria-hidden="true"
                        className={styles.detailIcon}
                        size={18}
                    />
                    <h3 className={styles.detailTitle}>{firstLine(commit.message) || t(messages.untitled)}</h3>
                    <div className={styles.detailActions}>
                        <button
                            className={styles.actionButton}
                            data-oid={selectedNode.oid}
                            disabled={busy}
                            type="button"
                            onClick={props.onRestoreCommit}
                        >
                            <RotateCcw
                                aria-hidden="true"
                                size={15}
                            />
                            {t(messages.restore)}
                        </button>
                        <button
                            aria-label={t(messages.download)}
                            className={styles.iconButton}
                            data-oid={selectedNode.oid}
                            disabled={busy}
                            title={t(messages.download)}
                            type="button"
                            onClick={props.onDownloadCommit}
                        >
                            <Download
                                aria-hidden="true"
                                size={15}
                            />
                        </button>
                    </div>
                </div>
                {body ? <p className={styles.detailBody}>{body}</p> : null}
                <div className={styles.detailMeta}>
                    <span title={absoluteTime(locale, timestampOf(commit))}>
                        {bylineOf(t, locale, commit)}
                    </span>
                    <button
                        aria-label={t(copied === selectedNode.oid ? messages.copied : messages.copy)}
                        className={styles.copyHash}
                        data-oid={selectedNode.oid}
                        title={selectedNode.oid}
                        type="button"
                        onClick={handleCopy}
                    >
                        <code>{selectedNode.oid.slice(0, 7)}</code>
                        {copied === selectedNode.oid ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                    {copyFailed === selectedNode.oid ? (
                        <code className={styles.fullHash}>{selectedNode.oid}</code>
                    ) : null}
                    {compareNodes.length ? (
                        <label className={styles.compare}>
                            <span>{t(messages.compareWith)}</span>
                            <select
                                className={styles.compareSelect}
                                value={selection.base || ''}
                                onChange={props.onChangeBase}
                            >
                                <option value="">
                                    {t(selectedNode.parents?.length ?
                                        messages.previousCommit : messages.initialComparison)}
                                </option>
                                {compareNodes.map(node => (
                                    <option
                                        key={node.oid}
                                        value={node.oid}
                                    >
                                        {`${node.oid.slice(0, 7)} ${firstLine(node.commit && node.commit.message) ||
                                            t(messages.untitled)}`}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ) : null}
                </div>
            </header>
        );
    };

    return (
        <div className={styles.history}>
            <section
                aria-label={t(messages.heading)}
                className={styles.listPane}
            >
                <div className={styles.filters}>
                    <div className={styles.searchBox}>
                        <Search
                            aria-hidden="true"
                            size={16}
                        />
                        <input
                            aria-label={t(messages.search)}
                            className={styles.searchInput}
                            placeholder={t(messages.find)}
                            title={t(messages.search)}
                            type="text"
                            value={search}
                            onChange={changeSearch}
                            onKeyDown={handleSearchKey}
                        />
                        {search && (
                            <button
                                aria-label={t(messages.clear)}
                                className={styles.iconButton}
                                type="button"
                                onClick={clearSearch}
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>
                    {branches.length > 1 && (
                        <label className={styles.filterBranch}>
                            <GitBranch
                                aria-hidden="true"
                                size={15}
                            />
                            <select
                                aria-label={t(messages.filter)}
                                className={styles.filterSelect}
                                value={branchFilter}
                                onChange={changeFilter}
                            >
                                <option value="">{t(messages.allBranches)}</option>
                                {branches.map(name => (<option
                                    key={name}
                                    value={name}
                                >{name}</option>))}
                            </select>
                        </label>
                    )}
                </div>
                <div className={styles.listScroll}>
                    {filtered.length || showWorktree ? (
                        <div
                            className={styles.rows}
                            style={{'--lanes': `${graphWidth(layout)}px`}}
                        >
                            <Lanes
                                branchColors={branchColors}
                                headOid={headOid}
                                layout={layout}
                                top={top}
                            />
                            <ol className={styles.rowList}>
                                {showWorktree ? (
                                    <li style={{height: ROW_HEIGHT}}>
                                        <button
                                            aria-pressed={selection && selection.kind === 'worktree'}
                                            disabled={busy}
                                            className={classNames(styles.row, styles.worktreeRow, {
                                                [styles.rowSelected]: selection && selection.kind === 'worktree'
                                            })}
                                            type="button"
                                            onClick={props.onSelectWorktree}
                                        >
                                            <span className={styles.rowTitle}>{t(messages.uncommitted)}</span>
                                            <span className={styles.rowMeta}>
                                                {t(messages.uncommittedMeta, {count: changeCount})}
                                            </span>
                                        </button>
                                    </li>
                                ) : null}
                                {filtered.map(node => {
                                    const commit = node.commit || {};
                                    const selected = selection && selection.kind === 'commit' &&
                                        selection.oid === node.oid;
                                    const tips = logs.filter(entry => entry.oids?.[0] === node.oid)
                                        .map(entry => entry.branch);
                                    const tip = tips.includes(currentBranch) ? currentBranch : tips[0];
                                    const subject = firstLine(commit.message) || t(messages.untitled);
                                    return (
                                        <li
                                            key={node.oid}
                                            style={{height: ROW_HEIGHT}}
                                        >
                                            <button
                                                aria-pressed={Boolean(selected)}
                                                className={classNames(styles.row, {[styles.rowSelected]: selected})}
                                                data-oid={node.oid}
                                                type="button"
                                                onClick={props.onSelectCommit}
                                            >
                                                <span className={styles.rowTitle}>
                                                    <span
                                                        className={styles.rowMessage}
                                                        title={subject}
                                                    >
                                                        {subject}
                                                    </span>
                                                    <code className={styles.shortHash}>{node.oid.slice(0, 7)}</code>
                                                </span>
                                                <span className={styles.byline}>
                                                    {tip && (
                                                        <span
                                                            className={styles.branchChip}
                                                            style={{'--branch': branchColors[tip] || '#8b5cf6'}}
                                                            title={tips.join(', ')}
                                                        >
                                                            {tip}
                                                            {tips.length > 1 ? ` +${tips.length - 1}` : ''}
                                                        </span>
                                                    )}
                                                    <span
                                                        className={styles.rowMeta}
                                                        title={absoluteTime(locale, timestampOf(commit))}
                                                    >
                                                        {bylineOf(t, locale, commit)}
                                                    </span>
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ol>
                        </div>
                    ) : (
                        <p
                            className={styles.placeholder}
                            role="status"
                        >
                            {t(nodes.length ? messages.none : messages.empty)}
                        </p>
                    )}
                    {hasMore ? (
                        <button
                            className={styles.loadMore}
                            disabled={busy}
                            type="button"
                            onClick={props.onLoadMore}
                        >
                            {t(messages.loadMore)}
                        </button>
                    ) : null}
                </div>
            </section>
            <section className={styles.detailPane}>
                {renderDetailHeader()}
                <div
                    className={styles.detailScroll}
                    key={selection?.oid || 'worktree'}
                >
                    {renderDetailBody()}
                </div>
                {selection?.kind === 'worktree' && (
                    <form
                        className={styles.commitForm}
                        onSubmit={submitCommit}
                    >
                        <input
                            aria-label={t(messages.commitMessage)}
                            className={styles.commitInput}
                            disabled={busy}
                            maxLength={120}
                            placeholder={t(messages.commitMessage)}
                            type="text"
                            value={commitMessage}
                            onChange={props.onChangeCommitMessage}
                            onKeyDown={handleCommitKey}
                        />
                        <button
                            className={styles.commitButton}
                            disabled={busy || !currentBranch || !commitMessage.trim()}
                            type="submit"
                        >
                            <GitCommitHorizontal
                                aria-hidden="true"
                                size={16}
                            />
                            {t(cloudCommit ? messages.commitSave : messages.commitLocal)}
                        </button>
                    </form>
                )}
            </section>
        </div>
    );
};

HistoryView.propTypes = {
    branchColors: PropTypes.object,
    busy: PropTypes.bool,
    changeCount: PropTypes.number,
    cloudCommit: PropTypes.bool,
    commitMessage: PropTypes.string,
    currentBranch: PropTypes.string,
    detail: PropTypes.shape({
        data: PropTypes.object,
        error: PropTypes.string,
        status: PropTypes.oneOf(['loading', 'ready', 'error'])
    }),
    graph: PropTypes.shape({
        branchLogs: PropTypes.array,
        branches: PropTypes.array,
        nodes: PropTypes.array
    }),
    hasMore: PropTypes.bool,
    intl: intlShape.isRequired,
    onChangeBase: PropTypes.func.isRequired,
    onChangeCommitMessage: PropTypes.func,
    onCommit: PropTypes.func,
    onDownloadCommit: PropTypes.func.isRequired,
    onLoadMore: PropTypes.func.isRequired,
    onRestoreCommit: PropTypes.func.isRequired,
    onSelectCommit: PropTypes.func.isRequired,
    onSelectWorktree: PropTypes.func.isRequired,
    selection: PropTypes.shape({
        base: PropTypes.string,
        kind: PropTypes.oneOf(['worktree', 'commit']),
        oid: PropTypes.string
    })
};

HistoryView.defaultProps = {
    branchColors: {},
    changeCount: 0,
    commitMessage: ''
};

export default injectIntl(HistoryView);
