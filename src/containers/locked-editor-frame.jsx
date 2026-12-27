import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {FormattedMessage, defineMessages, injectIntl, intlShape} from 'react-intl';
import {connect} from 'react-redux';

import Button from '../components/button/button.jsx';
import Spinner from '../components/spinner/spinner.jsx';
import SettingsStore from '../addons/settings-store-singleton';
import WindowManager from '../addons/window-system/window-manager.js';
import {ASK_METHODS} from '../lib/constants/security-manager.js';
import CollaborationService from '../lib/collaboration/index.js';
import {keepProjectData} from '../lib/locked-data.js';
import {canLockEditor, lockedEditor} from '../lib/locked-editor.js';
import {notifyTexts, subscribeTexts, unappliedFileCount} from '../lib/code-mode/text-store.js';
import {subscribe as subscribeExtensions} from '../lib/extension-dev/session.js';
import log from '../lib/utils/log.js';
import {isProjectOperationActive, projectIdle, withProjectOperation} from '../lib/project-operation.js';
import {runShortcut} from '../lib/shortcuts/event-router.js';
import useElementBox from '../lib/use-element-box.js';
import useLockedEditor from '../lib/use-locked-editor.js';
import {createDeviceHost} from '../modules/device-access';
import {extensionAccess} from '../modules/extension-access';
import {
    FRAME_FEATURES, editorSource, forgetEditorSource, lockedEditorAddress, nameWithSettings,
    prepareEditorCache, readSharedSettings, takePreload
} from '../modules/locked-editor';
import {LOCKED_SANDBOX} from '../modules/player-frame';
import {local} from '../modules/storage';
import {openCollaborationModal} from '../reducers/collaboration.js';
import {openGitModal, openShortcutManagerModal, openSimpleDialog} from '../reducers/modals.js';
import {getIsShowingProject} from '../reducers/project-state';
import {oldCopy} from '../components/crash-message/recovery.js';
import LockedBackpack from './locked-backpack.jsx';
import styles from './locked-editor-frame.css';


const messages = defineMessages({
    title: {
        defaultMessage: 'Project editor',
        description: 'Accessible name of the frame that shows the code, sprites and stage of a project',
        id: 'mw.lockedEditor.title'
    },
    oldCopyTitle: {
        defaultMessage: 'Go on without the latest changes?',
        description: 'Title of the question shown when the newest version of a project cannot be backed up',
        id: 'mw.lockedEditor.oldCopyTitle'
    },
    oldCopyConfirm: {
        defaultMessage: 'Go on',
        description: 'Button that goes on although the newest changes to a project are lost',
        id: 'mw.lockedEditor.oldCopyConfirm'
    }
});

const asHandover = withheld => ({
    extensions: withheld.map(({url}) => url),
    sources: Object.fromEntries(withheld.filter(({source}) => source).map(({url, source}) => [url, source]))
});

const useWithheld = vm => {
    const access = extensionAccess(vm);
    const [withheld, setWithheld] = useState(access.withheld());
    useEffect(() => {
        const update = () => setWithheld(access.withheld());
        update();
        return access.subscribe(update);
    }, [access]);
    return withheld;
};

const useDrafts = () => {
    const [count, setCount] = useState(unappliedFileCount());
    useEffect(() => {
        const update = () => setCount(unappliedFileCount());
        update();
        const stops = [subscribeTexts(update), subscribeExtensions(update)];
        return () => {
            for (const stop of stops) stop();
        };
    }, []);
    return count;
};

const LIVE_WINDOW = 'collaborationModal';
const HOST_COMMANDS = {
    liveCollaboration: openCollaborationModal,
    projectHistory: openGitModal,
    shortcutManager: openShortcutManagerModal
};

const LockedFrame = ({generation, intl, isDragging, isFullScreen, isOpen, isPaused, isWaiting, name, vm}) => {
    const editor = lockedEditor(vm);
    const frame = useRef(null);
    const [address] = useState(() => lockedEditorAddress(window.location));
    const [source, setSource] = useState(null);
    const [preloaded] = useState(() => (editor.getState().direct ? takePreload(name) : null));
    const mount = useRef(null);
    const title = intl.formatMessage(messages.title);
    const frameClass = classNames(styles.frame, {[styles.passThrough]: isDragging});
    useLayoutEffect(() => {
        if (!preloaded) return;
        preloaded.stop();
        frame.current = preloaded.frame;
        mount.current.moveBefore(frame.current, null);
        frame.current.removeAttribute('style');
        const detach = editor.attach(frame.current, preloaded.ready, preloaded.loaded);
        return () => {
            forgetEditorSource(preloaded.source);
            detach();
        };
    }, [editor, preloaded]);
    useLayoutEffect(() => {
        if (!preloaded) return;
        frame.current.className = frameClass;
        frame.current.title = title;
    }, [frameClass, preloaded, title]);
    useEffect(() => {
        if (preloaded) return;
        const detach = editor.attach(frame.current);
        const url = editor.getState().direct ? editorSource(address, frame.current) : address;
        setSource(url);
        return () => {
            forgetEditorSource(url);
            detach();
        };
    }, [address, editor, generation, preloaded]);
    useEffect(() => createDeviceHost({
        ask: kind => vm.extensionManager.securityManager[ASK_METHODS[kind]](),
        frame: () => frame.current
    }).dispose, [generation, vm]);
    useEffect(() => {
        if (isWaiting) return;
        const stopKeeping = keepProjectData({frame: () => frame.current, vm});
        const stopServing = CollaborationService.getInstance().serveFrame(() => frame.current);
        return () => {
            stopKeeping();
            stopServing();
        };
    }, [generation, isWaiting, vm]);
    useEffect(() => {
        if (!isOpen) return;
        forgetEditorSource(frame.current.src);
        if (document.activeElement === document.body) frame.current.focus();
    }, [isOpen]);
    useEffect(() => {
        frame.current.inert = isPaused;
    }, [isPaused]);
    useEffect(() => editor.onPressed(() => {
        for (const type of ['mousedown', 'mouseup']) {
            frame.current.dispatchEvent(new MouseEvent(type, {bubbles: true}));
        }
    }), [editor]);
    return (
        <React.Fragment>
            {preloaded ? (
                <div
                    className={styles.frame}
                    ref={mount}
                />
            ) : (
                <iframe
                    allow={FRAME_FEATURES}
                    className={frameClass}
                    name={name}
                    ref={frame}
                    referrerPolicy="no-referrer"
                    sandbox={LOCKED_SANDBOX}
                    src={source}
                    title={title}
                />
            )}
            {isWaiting ? null : (
                <LockedBackpack
                    frame={frame}
                    isHidden={!isOpen || isPaused || isFullScreen}
                />
            )}
        </React.Fragment>
    );
};

LockedFrame.propTypes = {
    generation: PropTypes.number.isRequired,
    intl: intlShape.isRequired,
    isDragging: PropTypes.bool,
    isFullScreen: PropTypes.bool,
    isOpen: PropTypes.bool,
    isPaused: PropTypes.bool,
    isWaiting: PropTypes.bool,
    name: PropTypes.string.isRequired,
    vm: PropTypes.shape({
        extensionManager: PropTypes.shape({securityManager: PropTypes.shape({})})
    }).isRequired
};

const StoppedNotice = ({onReopen, warning}) => (
    <div
        className={warning ? styles.recovery : styles.stopped}
        role="alert"
    >
        <p className={styles.text}>
            {warning || <FormattedMessage
                // eslint-disable-next-line max-len
                defaultMessage="This project closed its own editor. You can open it again from its last save or backup."
                description="Shown when the code of a project reloaded or closed the frame its editor is in"
                id="mw.lockedEditor.stopped"
            />}
        </p>
        <Button
            variant="primary"
            onClick={onReopen}
        >
            <FormattedMessage
                defaultMessage="Open again"
                description="Button that opens a project again after its code closed the editor"
                id="mw.lockedEditor.reopen"
            />
        </Button>
    </div>
);

const OpeningNotice = () => (
    <div
        className={styles.opening}
        role="status"
    >
        <Spinner
            large
            level="primary"
        />
        <p className={styles.text}>
            <FormattedMessage
                defaultMessage="Opening the project"
                description="Shown while the editor of a project with extra code gets ready"
                id="mw.lockedEditor.opening"
            />
        </p>
    </div>
);

StoppedNotice.propTypes = {
    onReopen: PropTypes.func.isRequired,
    warning: PropTypes.string
};

const useAddonSettingsVersion = () => {
    const [version, setVersion] = useState(0);
    useEffect(() => {
        const update = () => setVersion(current => current + 1);
        const events = ['setting-changed', 'addon-changed'];
        for (const event of events) SettingsStore.addEventListener(event, update);
        return () => {
            for (const event of events) SettingsStore.removeEventListener(event, update);
        };
    }, []);
    return version;
};

const LockedEditorFrame = props => {
    const {
        compilerOptions, customStageSize, dispatch, framerate, fullScreen, highQualityPen, interpolation, intl,
        isDragging, isLive, isPlayerOnly, isShowingProject, locale, projectTitle, roturId, roturUsername,
        runtimeOptions, settingsOpen, slot, theme, username, vm
    } = props;
    const addonSettingsVersion = useAddonSettingsVersion();
    const options = useMemo(() => ({
        compilerOptions, customStageSize, framerate, highQualityPen, interpolation, runtimeOptions
    }), [compilerOptions, customStageSize, framerate, highQualityPen, interpolation, runtimeOptions]);
    const user = useMemo(() => ({
        id: roturId || '',
        loggedIn: Boolean(roturUsername),
        name: username || '',
        username: roturUsername || ''
    }), [roturId, roturUsername, username]);
    const editor = lockedEditor(vm);
    const {busy, direct, generation, guest, held, paused, phase, recoveryTime, reopened} = useLockedEditor(vm);
    const withheld = useWithheld(vm);
    const isLocked = direct || phase !== 'off';
    const anchor = useRef(null);
    const box = useElementBox(slot, anchor);
    const drafts = useDrafts();
    const canLock = canLockEditor() && withheld.length > 0 && isShowingProject && !isPlayerOnly && !busy && !held;
    const isWaitingForDrafts = canLock && !isLocked && drafts > 0;
    const wantsLock = canLock && !isWaitingForDrafts;
    const [legacyName, setLegacyName] = useState('');
    const initialSettings = useMemo(() => (direct ? readSharedSettings(local) : null), [direct, generation]);
    const name = direct ? nameWithSettings(initialSettings) : legacyName;
    const sentOptions = useRef(options);
    const openedGeneration = useRef(null);
    const sentExtensions = useRef([]);

    useEffect(() => {
        if (direct && phase === 'open') prepareEditorCache(locale);
    }, [direct, locale, phase]);

    useEffect(() => {
        if (direct ? phase !== 'starting' : (!wantsLock || isLocked)) return;
        if (!direct) {
            for (const open of WindowManager.getAllWindows()) {
                if (open.id !== LIVE_WINDOW) open.close();
            }
        }
        const settings = initialSettings || readSharedSettings(local);
        if (!direct) setLegacyName(nameWithSettings(settings));
        sentOptions.current = options;
        sentExtensions.current = withheld;
        editor.start({
            title: projectTitle,
            ...asHandover(withheld),
            show: withheld.find(({show}) => show)?.url,
            projectId: vm.runtime.roturHost ? vm.runtime.roturHost.projectId() : '',
            user
        }, settings);
    }, [direct, generation, isLocked, phase, wantsLock]);

    useEffect(() => {
        if (phase !== 'open' || isLive) return;
        const late = withheld.filter(({url}) => !sentExtensions.current.some(sent => sent.url === url));
        sentExtensions.current = withheld;
        if (late.length) editor.addExtensions(asHandover(late));
    }, [editor, isLive, phase, withheld]);

    useEffect(() => editor.onCommand(command => {
        if (command === 'newProject') window.dispatchEvent(new Event('mw:request-new-project'));
        else if (HOST_COMMANDS[command]) dispatch(HOST_COMMANDS[command]());
        else runShortcut(command);
    }), [dispatch, editor]);

    useEffect(() => editor.onUnreadable(copiedAt => new Promise(resolve => {
        dispatch(openSimpleDialog({
            type: 'confirm',
            title: intl.formatMessage(messages.oldCopyTitle),
            message: intl.formatMessage(oldCopy, {time: intl.formatTime(copiedAt)}),
            choices: [{value: 'confirm', label: intl.formatMessage(messages.oldCopyConfirm)}],
            onOk: () => resolve(true),
            onCancel: () => resolve(false)
        }));
    })), [dispatch, editor, intl]);

    useEffect(() => {
        const update = () => editor.setProjectId(vm.runtime.roturHost ? vm.runtime.roturHost.projectId() : '');
        window.addEventListener('mw:platform-project-changed', update);
        return () => window.removeEventListener('mw:platform-project-changed', update);
    }, [editor, vm]);

    useEffect(() => {
        notifyTexts();
    }, [guest.unapplied, isLocked]);

    useEffect(() => {
        editor.setTitle(projectTitle);
    }, [editor, projectTitle]);

    useEffect(() => {
        editor.setUser(user);
    }, [editor, user]);

    useEffect(() => {
        editor.syncSettings(readSharedSettings(local));
    }, [editor, phase, addonSettingsVersion, locale, settingsOpen, theme]);

    useEffect(() => {
        if (phase !== 'open') return;
        const before = sentOptions.current;
        sentOptions.current = options;
        if (direct && openedGeneration.current !== generation) {
            openedGeneration.current = generation;
            if (reopened) editor.run('options', options);
            return;
        }
        const changes = {};
        for (const [key, value] of Object.entries(options)) {
            if (before[key] === value) continue;
            if (key === 'compilerOptions' || key === 'runtimeOptions') {
                const changed = Object.entries(value).filter(([option, item]) => before[key]?.[option] !== item);
                if (changed.length) changes[key] = Object.fromEntries(changed);
            } else {
                changes[key] = value;
            }
        }
        if (Object.keys(changes).length) editor.run('options', changes);
    }, [direct, editor, generation, options, phase, reopened]);

    useEffect(() => {
        const {runtime} = vm;
        const senders = Object.entries({
            PRODUCTS_CHANGED: 'products',
            ITEMS_CHANGED: 'items',
            ENTITLEMENTS_CHANGED: 'entitlements'
        }).map(([event, command]) => [event, value => editor.run(command, value)]);
        for (const [event, send] of senders) runtime.on(event, send);
        return () => {
            for (const [event, send] of senders) runtime.off(event, send);
        };
    }, [editor, vm]);

    useEffect(() => {
        if (direct && phase === 'open') editor.run('player', isPlayerOnly);
    }, [direct, editor, isPlayerOnly, phase]);

    useEffect(() => {
        if (direct && phase === 'open') editor.run('fullScreen', fullScreen);
    }, [direct, editor, fullScreen, phase]);

    useEffect(() => {
        if (direct || !isPlayerOnly || !editor.isLocked()) return;
        let isBackInEditor = false;
        const bringOut = async () => {
            await editor.refresh();
            await projectIdle(vm);
            if (isBackInEditor) return;
            const resume = await withProjectOperation(vm, editor.release, {readsProject: false});
            resume();
        };
        bringOut().catch(error => log.error('Could not show the latest version of the project', error));
        return () => {
            isBackInEditor = true;
        };
    }, [direct, editor, isPlayerOnly, vm]);

    const handleReopen = useCallback(() => {
        if (recoveryTime !== null && (editor.getState().recoveryTime !== recoveryTime ||
            isProjectOperationActive(vm))) return;
        if (!direct) setLegacyName(nameWithSettings(readSharedSettings(local)));
        sentExtensions.current = withheld;
        editor.reopen(asHandover(withheld));
    }, [direct, editor, recoveryTime, vm, withheld]);

    if (isWaitingForDrafts) {
        return (
            <div
                className={styles.waiting}
                role="status"
            >
                <FormattedMessage
                    // eslint-disable-next-line max-len
                    defaultMessage="Some parts of this project start once your changes in Code mode are applied or discarded."
                    description="Shown while unapplied text changes keep part of a project from starting"
                    id="mw.lockedEditor.waitingForDrafts"
                />
            </div>
        );
    }
    const isShown = Boolean(slot && box && phase !== 'off');
    const isFullScreen = isShown && (guest.fullScreen || (direct && fullScreen));
    return (
        <div
            className={styles.anchor}
            ref={anchor}
        >
            {isLocked && (box || direct) ? (
                <div
                    className={classNames(styles.box, {
                        [styles.fullScreen]: isFullScreen,
                        [styles.hidden]: !isShown
                    })}
                    style={isFullScreen ? null : box}
                >
                    {phase === 'stopped' ? <StoppedNotice onReopen={handleReopen} /> : null}
                    {phase === 'open' && recoveryTime !== null && !paused ? (
                        <StoppedNotice
                            warning={intl.formatMessage(oldCopy, {time: intl.formatTime(recoveryTime)})}
                            onReopen={handleReopen}
                        />
                    ) : null}
                    {!direct && phase === 'starting' ? <OpeningNotice /> : null}
                    {phase !== 'stopped' && name ? (
                        <LockedFrame
                            generation={generation}
                            intl={intl}
                            isDragging={isDragging}
                            isFullScreen={isFullScreen || isPlayerOnly}
                            isOpen={phase === 'open'}
                            isPaused={paused}
                            isWaiting={phase === 'off'}
                            key={generation}
                            name={name}
                            vm={vm}
                        />
                    ) : null}
                </div>
            ) : null}
        </div>
    );
};

LockedEditorFrame.propTypes = {
    compilerOptions: PropTypes.shape({}),
    customStageSize: PropTypes.shape({}),
    dispatch: PropTypes.func.isRequired,
    framerate: PropTypes.number,
    fullScreen: PropTypes.bool,
    highQualityPen: PropTypes.bool,
    interpolation: PropTypes.bool,
    intl: intlShape.isRequired,
    isDragging: PropTypes.bool,
    isLive: PropTypes.bool,
    isPlayerOnly: PropTypes.bool,
    isShowingProject: PropTypes.bool,
    locale: PropTypes.string,
    projectTitle: PropTypes.string,
    roturId: PropTypes.string,
    roturUsername: PropTypes.string,
    runtimeOptions: PropTypes.shape({}),
    settingsOpen: PropTypes.bool,
    slot: PropTypes.instanceOf(Element),
    theme: PropTypes.shape({}),
    username: PropTypes.string,
    vm: PropTypes.shape({
        runtime: PropTypes.shape({
            off: PropTypes.func,
            on: PropTypes.func,
            roturHost: PropTypes.shape({projectId: PropTypes.func})
        })
    }).isRequired
};

const mapStateToProps = ({locales, scratchGui}) => ({
    compilerOptions: scratchGui.tw.compilerOptions,
    customStageSize: scratchGui.customStageSize,
    framerate: scratchGui.tw.framerate,
    highQualityPen: scratchGui.tw.highQualityPen,
    interpolation: scratchGui.tw.interpolation,
    isDragging: Boolean(scratchGui.assetDrag.dragging),
    isLive: scratchGui.collaboration.isConnected,
    isShowingProject: getIsShowingProject(scratchGui.projectState.loadingState),
    locale: locales.locale,
    projectTitle: scratchGui.projectTitle,
    roturId: scratchGui.rotur.id,
    roturUsername: scratchGui.rotur.username,
    runtimeOptions: scratchGui.tw.runtimeOptions,
    settingsOpen: scratchGui.modals.settingsModal,
    theme: scratchGui.theme.theme,
    username: scratchGui.tw.username,
    vm: scratchGui.vm
});

export default injectIntl(connect(mapStateToProps, dispatch => ({dispatch}))(LockedEditorFrame));
