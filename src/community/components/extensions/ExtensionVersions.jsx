/* eslint-disable max-len */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useEffect, useMemo, useState} from 'react';
import {FileCode2, GitCompare, Play} from 'lucide-react';
import {foldSameLines, lineDiff} from '../../../lib/line-diff.js';
import {formatBytes, formatDate} from '../../format.js';
import {PERMISSIONS, knownPermissions} from '../../extension-permissions.js';
import {useCommunityIntl} from '../../i18n.jsx';
import Button from '../ui/Button.jsx';
import SectionHeading from '../ui/SectionHeading.jsx';
import StatusMessage from '../ui/StatusMessage.jsx';
import RemoveVersionButton from './RemoveVersionButton.jsx';
import styles from './ExtensionVersions.module.css';

const FIRST_VERSIONS = 5;

const VERSION_STATES = {
    queued: 'Waiting to be checked',
    reviewing: 'Being checked',
    denied: 'Not published',
    retired: 'Taken back',
    withdrawn: 'Withdrawn'
};

const readSource = async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error('The code did not load.');
    return response.text();
};

const CodeChanges = ({after, before}) => {
    const {text: communityText} = useCommunityIntl();
    const [sources, setSources] = useState(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let active = true;
        setFailed(false);
        Promise.all([readSource(before), readSource(after)])
            .then(texts => active && setSources(texts))
            .catch(() => active && setFailed(true));
        return () => {
            active = false;
        };
    }, [after, attempt, before]);
    const rows = useMemo(() => sources && foldSameLines(lineDiff(...sources)), [sources]);

    if (failed) {
        return (
            <StatusMessage error onRetry={() => setAttempt(current => current + 1)}>
                {communityText('The code did not load.')}
            </StatusMessage>
        );
    }
    if (!rows) return <StatusMessage>{communityText('Comparing the code…')}</StatusMessage>;
    if (rows.every(({type}) => type === 'fold')) return <p>{communityText('The code is the same.')}</p>;
    return (
        <pre className={styles.code} tabIndex={0}>
            {rows.map((row, index) => (
                <span data-type={row.type} key={index}>
                    {row.type === 'fold' ?
                        communityText('{count, plural, one {# line unchanged} other {# lines unchanged}}', {count: row.count}) :
                        row.text || ' '}
                </span>
            ))}
        </pre>
    );
};

CodeChanges.propTypes = {
    after: PropTypes.string.isRequired,
    before: PropTypes.string.isRequired
};

const permissionChanges = (version, previous) => {
    if (!previous || !version.permissions || !previous.permissions) return {gained: [], lost: []};
    const now = knownPermissions(version.permissions);
    const then = knownPermissions(previous.permissions);
    return {
        gained: now.filter(name => !then.includes(name)),
        lost: then.filter(name => !now.includes(name))
    };
};

const Version = ({isCurrent, isTrying, onTry, previous, removal, version}) => {
    const {text: communityText} = useCommunityIntl();
    const [showsCode, setShowsCode] = useState(false);
    const {gained, lost} = permissionChanges(version, previous);
    const names = list => list.map(name => communityText(PERMISSIONS[name].label)).join(', ');
    const grown = previous ? version.bytes - previous.bytes : 0;
    const facts = [
        formatDate(version.decided || version.created),
        VERSION_STATES[version.status] && communityText(VERSION_STATES[version.status]),
        formatBytes(version.bytes) + (grown ? ` (${grown > 0 ? '+' : '-'}${formatBytes(Math.abs(grown))})` : ''),
        version.projects > 0 && communityText(
            '{count, plural, one {Used by # project} other {Used by # projects}}', {count: version.projects}
        )
    ].filter(Boolean);
    return (
        <li className={classNames({[styles.unpublished]: version.status !== 'published'})}>
            <div className={styles.line}>
                <h3>
                    {version.version}
                    {isCurrent ? <span>{communityText('Latest')}</span> : null}
                </h3>
                <p className={styles.facts}>{facts.join(' · ')}</p>
                {version.url ? (
                    <div className={styles.actions}>
                        {version.status === 'published' ? (
                            <Button
                                disabled={isTrying}
                                size="small"
                                onClick={() => onTry(version.version)}
                            >
                                <Play aria-hidden="true" size={14} />
                                {isTrying ? communityText('Showing above') : communityText('Try')}
                            </Button>
                        ) : null}
                        {previous ? (
                            <Button
                                aria-expanded={showsCode}
                                size="small"
                                onClick={() => setShowsCode(!showsCode)}
                            >
                                <GitCompare aria-hidden="true" size={14} />
                                {communityText('Code changes')}
                            </Button>
                        ) : null}
                        <Button as="a" href={version.url} rel="noreferrer" size="small" target="_blank">
                            <FileCode2 aria-hidden="true" size={14} />
                            {communityText('Code')}
                        </Button>
                        {removal}
                    </div>
                ) : removal ? <div className={styles.actions}>{removal}</div> : null}
            </div>
            {version.reason ? <p className={styles.reason}>{version.reason}</p> : null}
            {version.notes ? <p>{version.notes}</p> : null}
            {gained.length ? <p>{communityText('Can now: {permissions}', {permissions: names(gained)})}</p> : null}
            {lost.length ? <p>{communityText('No longer: {permissions}', {permissions: names(lost)})}</p> : null}
            {showsCode ? <CodeChanges after={version.url} before={previous.url} /> : null}
        </li>
    );
};

const versionShape = PropTypes.shape({
    bytes: PropTypes.number,
    created: PropTypes.number,
    decided: PropTypes.number,
    notes: PropTypes.string,
    permissions: PropTypes.arrayOf(PropTypes.string),
    projects: PropTypes.number,
    reason: PropTypes.string,
    status: PropTypes.string,
    url: PropTypes.string,
    version: PropTypes.string
});

Version.propTypes = {
    isCurrent: PropTypes.bool.isRequired,
    isTrying: PropTypes.bool.isRequired,
    onTry: PropTypes.func.isRequired,
    previous: versionShape,
    removal: PropTypes.node,
    version: versionShape.isRequired
};

const canRemove = ({status}, versions) => ['queued', 'reviewing'].includes(status) ||
    (status === 'published' && versions.filter(entry => entry.status === 'published').length > 1);

const ExtensionVersions = ({current, extensionId, onRemoved, onTry, trying, versions}) => {
    const {text: communityText} = useCommunityIntl();
    const [showsAll, setShowsAll] = useState(false);
    const shown = showsAll ? versions : versions.slice(0, FIRST_VERSIONS);
    return (
        <section>
            <SectionHeading count={versions.length} title={communityText('Versions')} />
            <ol className={styles.versions}>
                {shown.map((version, index) => (
                    <Version
                        key={`${version.version}-${version.created}`}
                        isCurrent={version.version === current && version.status === 'published'}
                        isTrying={version.version === trying && Boolean(version.url)}
                        previous={versions.slice(index + 1).find(({status}) => status === 'published')}
                        removal={onRemoved && canRemove(version, versions) ? (
                            <RemoveVersionButton
                                extensionId={extensionId}
                                version={version}
                                onRemoved={onRemoved}
                            />
                        ) : null}
                        version={version}
                        onTry={onTry}
                    />
                ))}
            </ol>
            {shown.length < versions.length ? (
                <Button size="small" onClick={() => setShowsAll(true)}>
                    {communityText('Show all versions')}
                </Button>
            ) : null}
        </section>
    );
};

ExtensionVersions.propTypes = {
    current: PropTypes.string,
    extensionId: PropTypes.string.isRequired,
    onRemoved: PropTypes.func,
    onTry: PropTypes.func.isRequired,
    trying: PropTypes.string,
    versions: PropTypes.arrayOf(versionShape).isRequired
};

export default ExtensionVersions;
