import PropTypes from 'prop-types';
import {useEffect, useRef} from 'react';
import {connect} from 'react-redux';

import SettingsStore from '../addons/settings-store-singleton';
import {openExtension} from '../lib/extension-dev/actions.js';
import {markAuthored, subscribe as subscribeExtensions} from '../lib/extension-dev/session.js';
import CollaborationService from '../lib/collaboration/index.js';
import {flushBlockly} from '../lib/code-mode/apply-pipeline.js';
import {flushDraftWrites} from '../lib/code-mode/code-drafts.js';
import {subscribeTexts, unappliedFileCount} from '../lib/code-mode/text-store.js';
import {isCodeMode} from '../lib/editor-visibility.js';
import {LANGUAGE_KEY} from '../lib/utils/detect-locale.js';
import {detectTheme} from '../lib/themes/themePersistance.js';
import {applyGuiColors} from '../lib/themes/guiHelpers.js';
import log from '../lib/utils/log.js';
import {initAppearanceSettings} from '../lib/mw-appearance-settings';
import {initOperatorArrows} from '../lib/mw-operator-arrows';
import {initStyleSettings} from '../lib/mw-style-settings';
import {isExtensionPreview, lockedGuest} from '../lib/locked-editor.js';
import {openCategory} from '../lib/extension-blocks.js';
import {captureThumbnailDataUri} from '../lib/community/publish.js';
import {runShortcut, updateShortcuts} from '../lib/shortcuts/event-router.js';
import {PROJECT_CODE} from '../modules/extension-access';
import {local} from '../modules/storage';
import {flushKeptData} from '../playground/locked-storage.js';
import {countAllProblems} from '../reducers/extension-dev.js';
import {selectLocale} from '../reducers/locales.js';
import {closeSettingsModal} from '../reducers/modals.js';
import {getIsShowingProject} from '../reducers/project-state';
import {setProjectTitle} from '../reducers/project-title.js';
import {loadShortcuts} from '../reducers/shortcuts.js';
import {setTheme} from '../reducers/theme.js';
import {setUsername} from '../reducers/tw.js';
import {showStandardAlert} from '../reducers/alerts.js';

const PICTURE_WAIT = 2000;
const SAVE_WAIT = 3000;
const EXTENSION_WAIT = 15000;

const takePicture = vm => Promise.race([
    captureThumbnailDataUri(vm).catch(() => null),
    new Promise(resolve => setTimeout(resolve, PICTURE_WAIT, null))
]);

const saveKeptData = () => Promise.race([
    flushDraftWrites().then(flushKeptData),
    new Promise(resolve => setTimeout(resolve, SAVE_WAIT))
]).catch(error => log.error('Could not save the data of this project', error));

const idOfExtension = (vm, url) => Object.entries(vm.extensionManager.getExtensionURLs())
    .find(([, address]) => address === url)?.[0];

const loadExtensions = async (vm, urls) => {
    const manager = vm.extensionManager;
    const added = [];
    const failed = [];
    await Promise.all(urls.map(async url => {
        try {
            if (url === PROJECT_CODE) {
                if (!manager.isExtensionLoaded('patching')) manager.loadExtensionIdSync('patching');
            } else if (!manager.isExtensionURLLoaded(url) && !manager.isExtensionUnloaded(idOfExtension(vm, url))) {
                await manager.loadExtensionURL(url);
                added.push(url);
            }
        } catch (error) {
            failed.push(url);
            log.error(`Could not load ${url}`, error);
        }
    }));
    return {added, failed};
};

const joinLiveSession = vm => CollaborationService.getInstance().joinThroughPage(extensions => Promise.race([
    loadExtensions(vm, extensions),
    new Promise(resolve => setTimeout(resolve, EXTENSION_WAIT))
]));

const openPreview = async (vm, [url]) => {
    await vm.extensionManager.loadExtensionURL(url);
    const id = idOfExtension(vm, url);
    if (!id) throw new Error('The extension added no blocks.');
    await openCategory(id);
};

const applyOptions = (vm, options) => {
    if (typeof options.framerate === 'number') vm.setFramerate(options.framerate);
    if (typeof options.interpolation === 'boolean') vm.setInterpolation(options.interpolation);
    if (typeof options.highQualityPen === 'boolean') vm.renderer.setUseHighQualityRender(options.highQualityPen);
    if (options.compilerOptions) vm.setCompilerOptions(options.compilerOptions);
    if (options.runtimeOptions) {
        vm.renderer.useRealLayerIndexes = Boolean(options.runtimeOptions.realLayerIndexes);
        vm.setRuntimeOptions(options.runtimeOptions);
    }
    if (options.customStageSize) vm.setStageSize(options.customStageSize.width, options.customStageSize.height);
};

const LockedGuest = ({codeMode, dispatch, errors, fullScreen, isShowingProject, problems, restoreDeletion, settingsOpen,
    turbo, vm}) => {
    const guest = lockedGuest();
    const opened = useRef(false);
    const isInCodeMode = useRef(codeMode);
    isInCodeMode.current = codeMode;

    const addExtensions = useRef(async urls => {
        const {added, failed} = await loadExtensions(vm, urls);
        if (failed.length) dispatch(showStandardAlert('extensionLoadError'));
        const [id] = added.map(url => idOfExtension(vm, url)).filter(Boolean);
        if (!id) return;
        for (const url of added.filter(address => address.startsWith('data:'))) markAuthored(idOfExtension(vm, url));
        if (isInCodeMode.current) openExtension(dispatch, id);
        else await openCategory(id);
    });

    useEffect(() => {
        const removeInterceptor = vm.addLoadProjectInterceptor((input, options, next) => {
            if (opened.current && !options?.mwSameProject) throw new Error('Open another project from the File menu.');
            return next();
        });
        const onChanged = () => guest.changed();
        vm.on('PROJECT_CHANGED', onChanged);
        guest.onCollect(async () => {
            flushBlockly(vm);
            CollaborationService.getInstance().shareLatestEdits();
            const [picture] = await Promise.all([takePicture(vm), saveKeptData()]);
            return {files: vm.saveProjectSb3DontZip(), picture};
        });
        const stops = [
            guest.onTitle(title => dispatch(setProjectTitle(title))),
            guest.onUser(user => dispatch(setUsername(user.name))),
            guest.onSetting((key, value) => {
                if (value === null) local.remove(key);
                else local.writeString(key, value);
                if (key === LANGUAGE_KEY && value) {
                    dispatch(selectLocale(value));
                } else if (key === 'tw:theme' || key === 'tw:custom-themes') {
                    const theme = detectTheme();
                    applyGuiColors(theme);
                    dispatch(setTheme(theme));
                } else if (key === 'tw:addons') {
                    SettingsStore.followStorage();
                } else if (key === 'tw:shortcuts') {
                    const shortcuts = local.readJSON(key) || {};
                    updateShortcuts(shortcuts);
                    dispatch(loadShortcuts(shortcuts));
                } else {
                    window.dispatchEvent(new Event(`${key}-changed`));
                    initOperatorArrows();
                    initAppearanceSettings();
                    initStyleSettings();
                }
            }),
            guest.onRun((command, value) => {
                if (command === 'shortcut') runShortcut(value);
                else if (command === 'toggleTurbo') vm.setTurboMode(!vm.runtime.turboMode);
                else if (command === 'options') applyOptions(vm, value);
                else if (command === 'storeProjectOptions') vm.storeProjectOptions(value);
                else if (command === 'products') vm.setProducts(value);
                else if (command === 'items') vm.setItems(value);
                else if (command === 'extensions') addExtensions.current(value).catch(error => log.error(error));
                else if (command === 'entitlements') vm.setTestEntitlements(value);
            })
        ];
        return () => {
            removeInterceptor();
            vm.off('PROJECT_CHANGED', onChanged);
            for (const stop of stops) stop();
        };
    }, [dispatch, guest, vm]);

    useEffect(() => {
        const handlePress = event => {
            if (!event.isTrusted) return;
            window.focus();
            guest.pressed();
        };
        window.addEventListener('pointerdown', handlePress, true);
        return () => window.removeEventListener('pointerdown', handlePress, true);
    }, [guest]);

    useEffect(() => {
        if (!isShowingProject || opened.current) return;
        opened.current = true;
        guest.project
            .then(async ({extensions, user}) => {
                dispatch(setUsername(user.name));
                if (isExtensionPreview()) return openPreview(vm, extensions).then(guest.opened);
                const isLive = await joinLiveSession(vm);
                guest.opened();
                if (isLive) return;
                await addExtensions.current(extensions);
            })
            .catch(error => guest.failed(error));
    }, [dispatch, guest, isShowingProject, vm]);

    useEffect(() => {
        guest.setState({
            codeMode,
            errors: errors.map(({id, sprite, error}) => ({id, sprite: String(sprite), error: String(error)})),
            fullScreen,
            problems,
            restorable: typeof restoreDeletion.restoreFun === 'function' ? restoreDeletion.deletedItem || 'item' : '',
            turbo
        });
    }, [codeMode, errors, fullScreen, guest, problems, restoreDeletion, turbo]);

    useEffect(() => {
        const update = () => guest.setState({unapplied: unappliedFileCount()});
        update();
        const stops = [subscribeTexts(update), subscribeExtensions(update)];
        return () => {
            for (const stop of stops) stop();
        };
    }, [guest]);

    useEffect(() => {
        if (!settingsOpen) return;
        dispatch(closeSettingsModal());
        guest.command('settings');
    }, [dispatch, guest, settingsOpen]);

    return null;
};

LockedGuest.propTypes = {
    codeMode: PropTypes.bool,
    dispatch: PropTypes.func.isRequired,
    errors: PropTypes.arrayOf(PropTypes.shape({})),
    fullScreen: PropTypes.bool,
    isShowingProject: PropTypes.bool,
    problems: PropTypes.number,
    restoreDeletion: PropTypes.shape({
        deletedItem: PropTypes.string,
        restoreFun: PropTypes.func
    }),
    settingsOpen: PropTypes.bool,
    turbo: PropTypes.bool,
    vm: PropTypes.shape({
        addLoadProjectInterceptor: PropTypes.func,
        off: PropTypes.func,
        on: PropTypes.func,
        runtime: PropTypes.shape({turboMode: PropTypes.bool}),
        saveProjectSb3DontZip: PropTypes.func,
        setItems: PropTypes.func,
        setProducts: PropTypes.func,
        setTestEntitlements: PropTypes.func,
        setTurboMode: PropTypes.func,
        storeProjectOptions: PropTypes.func
    }).isRequired
};

const mapStateToProps = state => ({
    codeMode: isCodeMode(state),
    errors: state.scratchGui.tw.compileErrors,
    fullScreen: state.scratchGui.mode.isFullScreen,
    isShowingProject: getIsShowingProject(state.scratchGui.projectState.loadingState),
    problems: countAllProblems(state.scratchGui.extensionDev),
    restoreDeletion: state.scratchGui.restoreDeletion,
    settingsOpen: state.scratchGui.modals.settingsModal,
    turbo: state.scratchGui.vmStatus.turbo,
    vm: state.scratchGui.vm
});

const ConnectedLockedGuest = connect(mapStateToProps, dispatch => ({dispatch}))(LockedGuest);

export default ConnectedLockedGuest;
