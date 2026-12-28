import React from 'react';
import PropTypes from 'prop-types';
import {defineMessages, FormattedMessage, injectIntl, intlShape} from 'react-intl';
import Button from '../button/button.jsx';
import Box from '../box/box.jsx';
import {
    BUILD_ID,
    fetchDeployedVersion,
    isUpdateAvailable,
    shortId
} from '../../lib/build-version.js';
import {recentReleases} from '../../modules/updates';
import styles from './update-toast.css';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
const UPDATE_PARAM = 'mw-update';

const messages = defineMessages({
    title: {
        defaultMessage: 'What’s new',
        description: 'Open release notes and optional updates',
        id: 'mw.updates.title'
    },
    versions: {
        defaultMessage: 'Version {oldId} → {newId}',
        description: 'Tooltip on the update notice naming the current and new build versions',
        id: 'mw.updateToast.versions'
    }
});

// Runs on the page load that follows "Reload": the old page has already gone,
// so clearing caches here can't strand a tab whose leave prompt was cancelled.
const finishUpdate = async () => {
    let url;
    try {
        url = new URL(window.location.href);
    } catch (e) {
        return;
    }
    if (!url.searchParams.has(UPDATE_PARAM)) return;
    url.searchParams.delete(UPDATE_PARAM);
    try {
        window.history.replaceState(window.history.state, '', url.toString());
    } catch (e) {
        // ignore
    }
    const root = process.env.ROOT || '/';
    try {
        if ('caches' in window) {
            const cacheNames = await window.caches.keys();
            await Promise.all(cacheNames
                .filter(name => name.startsWith('mistwarp-cache-') || name.startsWith('mistwarp-runtime'))
                .map(name => window.caches.delete(name)));
        }
        if ('serviceWorker' in navigator) {
            // Fetch the new worker rather than unregistering the one this page now uses.
            const registration = await navigator.serviceWorker.getRegistration(root);
            if (registration) await registration.update();
        }
    } catch (e) {
        // A cache cleanup failure should not affect the updated page.
    }
};

class UpdateToast extends React.Component {
    constructor (props, context) {
        super(props, context);
        this.state = {
            deployedId: null,
            critical: false,
            dismissedId: null,
            addon: false,
            open: false,
            failed: false,
            releases: recentReleases(),
            projectChanged: this.readProjectChanged()
        };
        this.editorWindow = React.createRef();
        this.noticeButton = React.createRef();
        this.focusNotes = element => {
            this.notes = element;
            if (element) element.focus({preventScroll: true});
        };
        this.handleClose = () => {
            const active = document.activeElement;
            const restore = active === document.body || (active && active.closest('.mw-updates-window'));
            this.setState({open: false}, () => {
                const trigger = this.fromNotice ? this.noticeButton.current : this.trigger;
                if (restore && trigger && trigger.isConnected) trigger.focus({preventScroll: true});
            });
        };
        this.handleKeyDown = event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            this.handleClose();
        };
        this.handleOpen = () => {
            this.trigger = document.activeElement;
            this.fromNotice = this.noticeButton.current === this.trigger;
            if (this.state.open) {
                const editor = this.editorWindow.current;
                if (editor && editor.win) editor.win.bringToFront();
                if (this.notes) this.notes.focus({preventScroll: true});
                return;
            }
            this.setState({open: true});
            this.checkForUpdate();
        };
        this.requestAddon = () => this.setState({addon: true});
        this.checkForUpdate = this.checkForUpdate.bind(this);
        this.handleDismiss = this.handleDismiss.bind(this);
        this.handleReload = this.handleReload.bind(this);
        this.handleStoreChange = this.handleStoreChange.bind(this);
    }
    componentDidMount () {
        finishUpdate();
        window.addEventListener('mw-open-updates', this.handleOpen);
        window.addEventListener('mw-addon-reload', this.requestAddon);
        if (BUILD_ID && BUILD_ID !== 'dev') {
            this.checkForUpdate();
            this.interval = setInterval(this.checkForUpdate, CHECK_INTERVAL_MS);
            document.addEventListener('visibilitychange', this.checkForUpdate);
            window.addEventListener('online', this.checkForUpdate);
        }
        // The editor has a redux store; the community site may not.
        const store = this.context && this.context.store;
        if (store && typeof store.subscribe === 'function') {
            this.unsubscribe = store.subscribe(this.handleStoreChange);
        }
    }
    componentWillUnmount () {
        this.unmounted = true;
        window.removeEventListener('mw-open-updates', this.handleOpen);
        window.removeEventListener('mw-addon-reload', this.requestAddon);
        window.removeEventListener('online', this.checkForUpdate);
        clearInterval(this.interval);
        document.removeEventListener('visibilitychange', this.checkForUpdate);
        if (this.unsubscribe) this.unsubscribe();
    }
    readProjectChanged () {
        const store = this.context && this.context.store;
        if (!store || typeof store.getState !== 'function') return false;
        const state = store.getState();
        return Boolean(state && state.scratchGui && state.scratchGui.projectChanged);
    }
    handleStoreChange () {
        const projectChanged = this.readProjectChanged();
        if (projectChanged !== this.state.projectChanged) this.setState({projectChanged});
    }
    async checkForUpdate () {
        if (document.visibilityState === 'hidden' || this.checking || BUILD_ID === 'dev') return;
        this.checking = true;
        try {
            const deployed = await fetchDeployedVersion();
            if (!deployed || typeof deployed.id !== 'string' || !deployed.id) throw new Error('Missing build ID');
            if (this.unmounted) return;
            this.setState({
                deployedId: isUpdateAvailable(deployed) ? deployed.id : null,
                critical: deployed.critical === true,
                releases: recentReleases(deployed.releases),
                failed: false
            });
        } catch (e) {
            if (!this.unmounted) this.setState({failed: true});
        } finally {
            this.checking = false;
        }
    }
    handleDismiss () {
        this.setState({dismissedId: this.state.deployedId, addon: false});
    }
    handleReload () {
        if (!this.state.deployedId) {
            window.location.reload();
            return;
        }
        // If the project has unsaved changes, the browser asks before leaving;
        // cancelling must leave this page working, so caches are cleared by
        // the next page load (finishUpdate) rather than here.
        const url = new URL(window.location.href);
        url.searchParams.set(UPDATE_PARAM, this.state.deployedId);
        window.location.replace(url.toString());
    }
    render () {
        const {addon, critical, deployedId, dismissedId, failed, open, projectChanged, releases} = this.state;
        const urgent = deployedId && critical && deployedId !== dismissedId;
        if (!open && !urgent && !addon) return null;
        const version = deployedId ? this.props.intl.formatMessage(messages.versions, {
            oldId: shortId(BUILD_ID),
            newId: shortId(deployedId)
        }) : null;
        const save = projectChanged ? (
            <FormattedMessage
                defaultMessage="You have unsaved changes, so save your project before reloading."
                description="Unsaved project warning before a manual update"
                id="mw.updates.unsaved"
            />
        ) : (
            <FormattedMessage
                defaultMessage="Save your work and copy any drafts before reloading."
                description="Reminder before reloading the current tab"
                id="mw.updates.save"
            />
        );
        const notice = urgent ? (
            <FormattedMessage
                defaultMessage="A critical MistWarp update is available."
                description="Notice for explicitly marked critical releases"
                id="mw.updates.critical"
            />
        ) : addon ? (
            <FormattedMessage
                defaultMessage="Reload this tab to apply addon changes."
                description="Another tab requested an addon reload"
                id="mw.updates.addons"
            />
        ) : null;
        const title = this.props.intl.formatMessage(messages.title);
        const EditorWindow = this.props.editorWindow;
        if (!open) {
            return (
                <Box
                    className={styles.updateToast}
                    role="status"
                >
                    <div
                        className={styles.message}
                        title={version}
                    >{notice} {projectChanged && save}</div>
                    <Button
                        variant="secondary"
                        onClick={this.handleDismiss}
                    >
                        <FormattedMessage
                            defaultMessage="Later"
                            description="Button that hides the update notice without reloading"
                            id="mw.updateToast.later"
                        />
                    </Button>
                    <Button
                        variant="primary"
                        ref={this.noticeButton}
                        onClick={this.handleOpen}
                    >{title}</Button>
                </Box>
            );
        }
        const body = (
            <div className={styles.body}>
                <div
                    role="status"
                    title={version}
                >
                    {failed ? (
                        <FormattedMessage
                            defaultMessage="Couldn’t check for updates. Showing saved release notes."
                            description="The update check failed"
                            id="mw.updates.offline"
                        />
                    ) : notice || (deployedId ? (
                        <FormattedMessage
                            defaultMessage="An update is available."
                            description="A new build is available"
                            id="mw.updates.available"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="MistWarp is up to date."
                            description="The current build matches the deployed build"
                            id="mw.updates.current"
                        />
                    ))}
                </div>
                {releases.map(release => (
                    <section key={release.version}>
                        <h3>{release.version}</h3>
                        {release.changes.map(change => <p key={change}>{change}</p>)}
                    </section>
                ))}
                <a
                    href="https://github.com/MistWarp/scratch-gui/commits/develop/"
                    target="_blank"
                    rel="noreferrer"
                >
                    <FormattedMessage
                        defaultMessage="View full history"
                        description="Open the full MistWarp development history"
                        id="mw.updates.history"
                    />
                </a>
                {(deployedId || addon) && !failed && (
                    <div className={styles.actions}>
                        <p>{save}</p>
                        <Button
                            variant="primary"
                            onClick={this.handleReload}
                        >
                            <FormattedMessage
                                defaultMessage="Reload"
                                description="Button to reload the page and get the latest version"
                                id="mw.updateToast.reload"
                            />
                        </Button>
                    </div>
                )}
            </div>
        );
        if (EditorWindow) {
            return (
                <EditorWindow
                    className="mw-updates-window"
                    height={570}
                    id="mw-updates"
                    minimizable={false}
                    minHeight={240}
                    minWidth={300}
                    ref={this.editorWindow}
                    resizable
                    title={title}
                    width={480}
                    onClose={this.handleClose}
                >
                    <div
                        aria-label={title}
                        ref={this.focusNotes}
                        role="dialog"
                        tabIndex={-1}
                    >{body}</div>
                </EditorWindow>
            );
        }
        return (
            <dialog
                aria-labelledby="mw-updates-title"
                className={`${styles.dialog} mw-updates-window`}
                open
                ref={this.focusNotes}
                onKeyDown={this.handleKeyDown}
            >
                <div className={styles.heading}>
                    <h2 id="mw-updates-title">{title}</h2>
                    <Button
                        variant="secondary"
                        onClick={this.handleClose}
                    >
                        <FormattedMessage
                            defaultMessage="Close"
                            description="Close release notes"
                            id="mw.updates.close"
                        />
                    </Button>
                </div>
                {body}
            </dialog>
        );
    }
}

UpdateToast.propTypes = {editorWindow: PropTypes.elementType, intl: intlShape};
UpdateToast.contextTypes = {store: PropTypes.object};

export {UpdateToast, finishUpdate};
export default injectIntl(UpdateToast);
