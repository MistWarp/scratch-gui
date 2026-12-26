import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {FormattedMessage, defineMessages, injectIntl, intlShape} from 'react-intl';
import {connect} from 'react-redux';

import Button from '../components/button/button.jsx';
import SettingsStore from '../addons/settings-store-singleton';
import WindowManager from '../addons/window-system/window-manager.js';
import {canLockEditor, lockedEditor} from '../lib/locked-editor.js';
import log from '../lib/utils/log.js';
import {runShortcut} from '../lib/shortcuts/event-router.js';
import useLockedEditor from '../lib/use-locked-editor.js';
import {extensionAccess} from '../modules/extension-access';
import {lockedEditorAddress, nameWithSettings, readSharedSettings} from '../modules/locked-editor';
import {LOCKED_SANDBOX} from '../modules/player-frame';
import {local} from '../modules/storage';
import {getIsShowingProject} from '../reducers/project-state';
import styles from './locked-editor-frame.css';

const FRAME_FEATURES = 'autoplay; clipboard-write; fullscreen; gamepad';

const messages = defineMessages({
    title: {
        defaultMessage: 'Project editor',
        description: 'Accessible name of the frame that shows the code, sprites and stage of a project',
        id: 'mw.lockedEditor.title'
    }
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

const LockedFrame = ({generation, intl, isFullScreen, isOpen, name, vm}) => {
    const editor = lockedEditor(vm);
    const frame = useRef(null);
    const [address] = useState(() => lockedEditorAddress(window.location));
    const [source, setSource] = useState(null);
    useEffect(() => {
        const detach = editor.attach(frame.current);
        setSource(address);
        return detach;
    }, [address, editor, generation]);
    useEffect(() => {
        if (isOpen && document.activeElement === document.body) frame.current.focus();
    }, [isOpen]);
    useEffect(() => editor.onPressed(() => {
        for (const type of ['mousedown', 'mouseup']) {
            frame.current.dispatchEvent(new MouseEvent(type, {bubbles: true}));
        }
    }), [editor]);
    return (
        <iframe
            allow={FRAME_FEATURES}
            className={classNames(styles.frame, {[styles.fullScreen]: isFullScreen})}
            name={name}
            ref={frame}
            sandbox={LOCKED_SANDBOX}
            src={source}
            title={intl.formatMessage(messages.title)}
        />
    );
};

LockedFrame.propTypes = {
    generation: PropTypes.number.isRequired,
    intl: intlShape.isRequired,
    isFullScreen: PropTypes.bool,
    isOpen: PropTypes.bool,
    name: PropTypes.string.isRequired,
    vm: PropTypes.shape({}).isRequired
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
        compilerOptions, customStageSize, framerate, highQualityPen, interpolation, intl, isShowingProject, live,
        locale, projectTitle, roturId, roturUsername, runtimeOptions, settingsOpen, theme, username, vm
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
    const {busy, generation, guest, held, phase} = useLockedEditor(vm);
    const withheld = useWithheld(vm);
    const isLocked = phase !== 'off';
    const wantsLock = canLockEditor() && withheld.length > 0 && isShowingProject && !live && !busy && !held;
    const [name, setName] = useState('');
    const sentOptions = useRef(options);

    useEffect(() => {
        if (!wantsLock || isLocked) return;
        for (const open of WindowManager.getAllWindows()) open.close();
        const settings = readSharedSettings(local);
        setName(nameWithSettings(settings));
        sentOptions.current = options;
        editor.start({
            title: projectTitle,
            extensions: withheld.map(({url}) => url),
            projectId: vm.runtime.roturHost ? vm.runtime.roturHost.projectId() : '',
            user
        }, settings);
    }, [wantsLock, isLocked]);

    useEffect(() => editor.onCommand(command => {
        if (command === 'newProject') window.dispatchEvent(new Event('mw:request-new-project'));
        else runShortcut(command);
    }), [editor]);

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
        if (phase !== 'open' || sentOptions.current === options) return;
        const changes = Object.entries(options).filter(([key, value]) => sentOptions.current[key] !== value);
        sentOptions.current = options;
        if (changes.length) editor.run('options', Object.fromEntries(changes));
    }, [editor, options, phase]);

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

    useEffect(() => () => {
        if (!editor.isLocked()) return;
        editor.release()
            .then(resume => resume())
            .catch(error => log.error('Could not bring the project back into the editor', error));
    }, [editor]);

    const handleReopen = useCallback(() => {
        setName(nameWithSettings(readSharedSettings(local)));
        editor.reopen();
    }, [editor]);

    if (!isLocked) return null;
    if (phase === 'stopped') {
        return (
            <div
                className={styles.stopped}
                role="alert"
            >
                <p className={styles.text}>
                    <FormattedMessage
                        // eslint-disable-next-line max-len
                        defaultMessage="This project closed its own editor. You can open it again from its last save or backup."
                        description="Shown when the code of a project reloaded or closed the frame its editor is in"
                        id="mw.lockedEditor.stopped"
                    />
                </p>
                <Button
                    variant="primary"
                    onClick={handleReopen}
                >
                    <FormattedMessage
                        defaultMessage="Open again"
                        description="Button that opens a project again after its code closed the editor"
                        id="mw.lockedEditor.reopen"
                    />
                </Button>
            </div>
        );
    }
    return name ? (
        <LockedFrame
            generation={generation}
            intl={intl}
            isFullScreen={guest.fullScreen}
            isOpen={phase === 'open'}
            key={generation}
            name={name}
            vm={vm}
        />
    ) : null;
};

LockedEditorFrame.propTypes = {
    compilerOptions: PropTypes.shape({}),
    customStageSize: PropTypes.shape({}),
    framerate: PropTypes.number,
    highQualityPen: PropTypes.bool,
    interpolation: PropTypes.bool,
    intl: intlShape.isRequired,
    isShowingProject: PropTypes.bool,
    live: PropTypes.bool,
    locale: PropTypes.string,
    projectTitle: PropTypes.string,
    roturId: PropTypes.string,
    roturUsername: PropTypes.string,
    runtimeOptions: PropTypes.shape({}),
    settingsOpen: PropTypes.bool,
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
    isShowingProject: getIsShowingProject(scratchGui.projectState.loadingState),
    live: scratchGui.collaboration.isConnected,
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

export default injectIntl(connect(mapStateToProps)(LockedEditorFrame));
