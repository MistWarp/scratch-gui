import React, {useCallback} from 'react';
import PropTypes from 'prop-types';
import {FormattedMessage} from 'react-intl';
import {isTooLarge} from '../../modules/project-file';
import {ProjectReadError} from '../../modules/locked-editor';
import {editorRoot, isSplitEditor} from '../../lib/account/origins.js';
import {ScratchImportError} from '../../modules/scratch-import';
import styles from './project-load-error.css';

// A fresh editor with the default project, without the project that failed.
const newProjectHref = () => {
    if (process.env.ROUTING_STYLE !== 'wildcard') return 'editor.html';
    const root = process.env.ROOT || '/';
    return isSplitEditor() ? root : `${root}editor`;
};

export const unknownExtensionId = error => {
    const match = /^Unknown extension: (.+)$/.exec(String((error && error.message) || error || ''));
    return match ? match[1] : null;
};

const UNREADABLE_PROJECT =
    /^(?:Failed to unzip and extract|SyntaxError: |\{"validationError"|The project file is empty\.)/;

export const isUnreadableProject = error => (
    error instanceof ProjectReadError || UNREADABLE_PROJECT.test(String((error && error.message) || error || ''))
);

export const isProjectLoadError = error => Boolean(
    unknownExtensionId(error) || isUnreadableProject(error) || isTooLarge(error)
);

const editorHref = () => {
    const projectUrl = new URLSearchParams(location.search).get('project_url');
    if (!projectUrl) return null;
    const editor = process.env.ROUTING_STYLE === 'wildcard' ? editorRoot() : 'editor.html';
    return `${editor}?${new URLSearchParams({project_url: projectUrl})}`;
};

const ScratchImportAdvice = ({error}) => {
    if (error.reason === 'missing') {
        return (
            <FormattedMessage
                // eslint-disable-next-line max-len
                defaultMessage="Scratch has no shared project with this number. It may be unshared or deleted. If it is yours, open it on Scratch, choose Save to your computer from the File menu, and open that file in MistWarp."
                description="Shown when a Scratch project cannot be opened because it is not shared"
                id="mw.scratchImport.missing"
            />
        );
    }
    if (error.reason === 'busy') {
        return (
            <FormattedMessage
                // eslint-disable-next-line max-len
                defaultMessage="A lot of projects are being opened from Scratch right now. Try again in a minute. You can also open the project on Scratch, choose Save to your computer from the File menu, and open that file in MistWarp."
                description="Shown when a Scratch project cannot be opened because too many people are opening them"
                id="mw.scratchImport.busy"
            />
        );
    }
    return (
        <FormattedMessage
            // eslint-disable-next-line max-len
            defaultMessage="MistWarp cannot get projects from Scratch right now. Open the project on Scratch, choose Save to your computer from the File menu, and open that file in MistWarp."
            description="Shown when getting projects from Scratch is switched off, blocked by Scratch or unreachable"
            id="mw.scratchImport.unavailable"
        />
    );
};

ScratchImportAdvice.propTypes = {
    error: PropTypes.instanceOf(ScratchImportError).isRequired
};

const ProjectLoadError = ({error, isEmbedded, onNewProject, onOpenFile, onRetry}) => {
    const missingExtension = unknownExtensionId(error);
    const failedImport = error instanceof ScratchImportError;
    const isLarge = isTooLarge(error);
    const largeProjectHref = isLarge && isEmbedded ? editorHref() : null;
    const handleNewProject = useCallback(event => {
        if (!onNewProject) return;
        event.preventDefault();
        onNewProject();
    }, [onNewProject]);
    return (
        <div className={styles.wrapper}>
            <div
                className={styles.body}
                role="alert"
            >
                <h1>
                    <FormattedMessage
                        defaultMessage="Could not load project"
                        description="Heading when a project download fails"
                        id="mw.projectLoadError.title"
                    />
                </h1>
                {missingExtension ? (
                    <p>
                        <FormattedMessage
                            // eslint-disable-next-line max-len
                            defaultMessage="This project uses the extension {extension}, which MistWarp does not have. It was probably made in another Scratch mod."
                            description="Shown when a project needs an extension MistWarp does not include"
                            id="mw.projectLoadError.unknownExtension"
                            values={{extension: <code>{missingExtension}</code>}}
                        />
                    </p>
                ) : isLarge ? (
                    <p>
                        {largeProjectHref ? (
                            <FormattedMessage
                                // eslint-disable-next-line max-len
                                defaultMessage="This project is very large and may crash this page. You can still open it in the editor."
                                description="Shown in an embedded player when a project is very large"
                                id="mw.projectLoadError.largeEmbed"
                            />
                        ) : (
                            <FormattedMessage
                                defaultMessage="This project is very large and may crash this page."
                                description="Shown when a very large project was not opened"
                                id="mw.projectLoadError.large"
                            />
                        )}
                    </p>
                ) : failedImport ? (
                    <p><ScratchImportAdvice error={error} /></p>
                ) : (
                    <React.Fragment>
                        <p>
                            {isUnreadableProject(error) ? (
                                <FormattedMessage
                                    defaultMessage="This file is damaged or is not a Scratch project."
                                    description="Shown when downloaded or opened project data cannot be read"
                                    id="mw.projectLoadError.unreadable"
                                />
                            ) : (
                                <FormattedMessage
                                    defaultMessage="Check your connection and try again."
                                    description="Advice when a project download fails"
                                    id="mw.projectLoadError.description"
                                />
                            )}
                        </p>
                        <p className={styles.details}>{error.message || String(error)}</p>
                    </React.Fragment>
                )}
                <div className={styles.actions}>
                    {largeProjectHref ? (
                        <a
                            href={largeProjectHref}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <FormattedMessage
                                defaultMessage="Open in the editor"
                                description="Link from an embedded player to the editor, for a very large project"
                                id="mw.projectLoadError.openInEditor"
                            />
                        </a>
                    ) : null}
                    {missingExtension || largeProjectHref || !onRetry ? null : (
                        <button
                            type="button"
                            onClick={onRetry}
                        >
                            <FormattedMessage
                                defaultMessage="Try again"
                                description="Retry downloading the requested project"
                                id="mw.projectLoadError.retry"
                            />
                        </button>
                    )}
                    {failedImport ? (
                        <a
                            className={styles.secondary}
                            href={`https://scratch.mit.edu/projects/${encodeURIComponent(error.projectId)}/editor/`}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <FormattedMessage
                                defaultMessage="Open on Scratch"
                                description="Link to a project on the Scratch website, shown when opening it fails"
                                id="mw.scratchImport.openOnScratch"
                            />
                        </a>
                    ) : null}
                    {/* A link, so it works even if the editor never finished starting. */}
                    {isEmbedded ? null : (
                        <a
                            className={styles.secondary}
                            href={newProjectHref()}
                            onClick={handleNewProject}
                        >
                            <FormattedMessage
                                defaultMessage="Start a new project"
                                // eslint-disable-next-line max-len
                                description="Link on the project load error screen that opens the editor with a new project"
                                id="mw.projectLoadError.newProject"
                            />
                        </a>
                    )}
                    {onOpenFile ? (
                        <button
                            type="button"
                            className={styles.secondary}
                            onClick={onOpenFile}
                        >
                            <FormattedMessage
                                defaultMessage="Open a file"
                                // eslint-disable-next-line max-len
                                description="Button on the project load error screen that loads a project from the computer"
                                id="mw.projectLoadError.openFile"
                            />
                        </button>
                    ) : null}
                </div>
            </div>
        </div>
    );
};

ProjectLoadError.propTypes = {
    error: PropTypes.oneOfType([PropTypes.object, PropTypes.string]).isRequired,
    isEmbedded: PropTypes.bool,
    onNewProject: PropTypes.func,
    onOpenFile: PropTypes.func,
    onRetry: PropTypes.func
};

export default ProjectLoadError;
