/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage} from 'react-intl';
import {GitBranch, Radio} from 'lucide-react';

import Button from '../button/button.jsx';

import Consequences from './consequences.jsx';
import {Notice, ProgressScreen, Screen} from './screen.jsx';
import messages from './messages.js';
import styles from './collaboration-modal.css';

const PROGRESS = {
    opening: messages.startingTitle,
    joining: messages.projectJoining,
    leaving: messages.projectLeaving
};

const progressOf = ({phase, busy, active, session}) => {
    if (PROGRESS[phase]) return PROGRESS[phase];
    if (!busy || active) return null;
    return session && session.public ? PROGRESS.joining : PROGRESS.opening;
};

const statusOf = project => {
    if (project.loadingProject) return messages.projectLoading;
    if (project.viewingCommit) return messages.projectOldCommit;
    return project.checking ? messages.projectChecking : null;
};

const ProjectScreen = ({project, error, hasDrafts, onCancelJoin, onOpenBranches}) => {
    const progress = progressOf(project);
    if (progress) {
        return (
            <ProgressScreen title={<FormattedMessage {...progress} />}>
                {project.active && project.phase === 'joining' && (
                    <Button
                        variant="secondary"
                        onClick={onCancelJoin}
                    >
                        <FormattedMessage {...messages.cancel} />
                    </Button>
                )}
            </ProgressScreen>
        );
    }
    const {session} = project;
    const status = statusOf(project);
    const isBlocked = Boolean(status || project.busy || project.discoveryError);
    const canJoin = Boolean(session && session.public && project.canJoin);
    const names = (project.editors || []).map(editor => editor.username)
        .filter(name => name !== (project.username || '').toLowerCase());
    const handleHost = () => project.onHost();
    const handleJoin = () => project.onJoin({confirmed: true});
    let description = messages.projectDescription;
    if (!project.username) description = messages.projectNeeded;
    else if (!session && !project.canHost && !status) description = messages.projectReadOnly;
    return (
        <Screen
            title={canJoin ? (
                <FormattedMessage
                    {...messages.projectLiveTitle}
                    values={{name: session.host}}
                />
            ) : <FormattedMessage {...messages.startTitle} />}
            description={canJoin ? null : <FormattedMessage {...description} />}
            tone={canJoin ? 'live' : null}
        >
            {(error || project.error) && <Notice>{project.error || error}</Notice>}
            {(status || project.discoveryError) && (
                <p
                    className={styles.hint}
                    role="status"
                >{status ? <FormattedMessage {...status} /> : project.discoveryError}</p>
            )}
            {session && !session.public && !status && (
                <p className={styles.hint}>
                    <FormattedMessage
                        {...messages.projectPrivate}
                        values={{name: session.host}}
                    />
                </p>
            )}
            {!session && names.length > 0 && (
                <p className={styles.hint}>
                    <FormattedMessage
                        {...messages.othersHere}
                        values={{names: names.join(', '), count: names.length}}
                    />
                </p>
            )}
            {canJoin && (
                <React.Fragment>
                    <Consequences
                        inProject
                        isViewer={project.isViewer}
                        hasDrafts={hasDrafts}
                    />
                    <Button
                        className={styles.mainButton}
                        variant="primary"
                        disabled={isBlocked}
                        onClick={handleJoin}
                    >
                        <FormattedMessage {...messages.joinSession} />
                    </Button>
                </React.Fragment>
            )}
            {!session && project.canHost && (
                <Button
                    className={styles.mainButton}
                    variant="primary"
                    iconElem={Radio}
                    disabled={isBlocked}
                    onClick={handleHost}
                >
                    <FormattedMessage {...messages.startSession} />
                </Button>
            )}
            <p className={styles.footnote}>
                <FormattedMessage {...messages.storageNote} />
            </p>
            {(project.canJoin || project.viewingCommit) && (
                <div className={styles.footer}>
                    {project.branch && (
                        <span className={styles.footerText}>
                            <FormattedMessage
                                {...messages.branch}
                                values={{branch: project.branch}}
                            />
                        </span>
                    )}
                    <Button
                        variant="secondary"
                        iconElem={GitBranch}
                        disabled={Boolean(project.busy || project.loadingProject)}
                        onClick={onOpenBranches}
                    >
                        <FormattedMessage {...messages.workSeparately} />
                    </Button>
                </div>
            )}
        </Screen>
    );
};

ProjectScreen.propTypes = {
    project: PropTypes.shape({
        active: PropTypes.bool,
        branch: PropTypes.string,
        busy: PropTypes.bool,
        canHost: PropTypes.bool,
        canJoin: PropTypes.bool,
        checking: PropTypes.bool,
        discoveryError: PropTypes.string,
        editors: PropTypes.arrayOf(PropTypes.object),
        error: PropTypes.string,
        isViewer: PropTypes.bool,
        loadingProject: PropTypes.bool,
        onHost: PropTypes.func,
        onJoin: PropTypes.func,
        phase: PropTypes.string,
        session: PropTypes.object,
        username: PropTypes.string,
        viewingCommit: PropTypes.bool
    }).isRequired,
    error: PropTypes.string,
    hasDrafts: PropTypes.bool,
    onCancelJoin: PropTypes.func.isRequired,
    onOpenBranches: PropTypes.func
};

export default ProjectScreen;
