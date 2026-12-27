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
import {idOfExtension, loadExtensions} from '../lib/locked-extensions.js';
import {captureThumbnailDataUri} from '../lib/community/publish.js';
import {runShortcut, updateShortcuts} from '../lib/shortcuts/event-router.js';
import {local} from '../modules/storage';
import {getLoadedProjectMeta, setProjectAuthor} from '../modules/project-metadata';
import {captureProject} from '../modules/collab-client';
import {openingMetadata, writeProjectInfo} from '../modules/locked-editor';
import {flushKeptData} from '../playground/locked-storage.js';
import {countAllProblems} from '../reducers/extension-dev.js';
import {selectLocale} from '../reducers/locales.js';
import {closeSettingsModal} from '../reducers/modals.js';
import {setFullScreen, setPlayer} from '../reducers/mode.js';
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
        if (typeof options.runtimeOptions.realLayerIndexes === 'boolean') {
            vm.renderer.useRealLayerIndexes = options.runtimeOptions.realLayerIndexes;
        }
        vm.setRuntimeOptions(options.runtimeOptions);
    }
    if (options.customStageSize) vm.setStageSize(options.customStageSize.width, options.customStageSize.height);
};

const LockedGuest = ({codeMode, dispatch, errors, fullScreen, isShowingProject, problems, restoreDeletion, settingsOpen,
    turbo, vm}) => {
    const guest = lockedGuest();
    const opened = useRef(guest.hasOpened());
    const sentMetadata = useRef(false);
    const isInCodeMode = useRef(codeMode);
    isInCodeMode.current = codeMode;

    const addExtensions = useRef(async (urls, show) => {
        const {added, failed} = await loadExtensions(vm, urls, {isNew: true});
        if (failed.length) dispatch(showStandardAlert('extensionLoadError'));
        const shown = show && idOfExtension(vm, show);
        if (shown) markAuthored(shown);
        const id = shown || added[0];
        if (!id) return;
        if (isInCodeMode.current) openExtension(dispatch, id);
        else await openCategory(id);
    });

    useEffect(() => {
        const removeInterceptor = vm.addLoadProjectInterceptor((input, options, next) => {
            if (opened.current && !options?.mwSameProject) throw new Error('Open another project from the File menu.');
            return guest.load(next);
        });
        const onAssets = (finished, total, detail) => {
            if (detail) guest.progress(detail.phase, detail.completed, detail.total);
            else if (total) guest.progress('download', finished, total);
        };
        const onBuilding = ({stage, loaded, total}) => {
            guest.progress(stage, loaded, total);
            if (stage === 'building' && !opened.current && !sentMetadata.current) {
                sentMetadata.current = true;
                guest.metadata(JSON.stringify(openingMetadata(getLoadedProjectMeta(vm))));
            }
        };
        vm.on('LOAD_PROGRESS', onBuilding);
        vm.on('ASSET_PROGRESS', onAssets);
        const onChanged = () => guest.changed();
        vm.on('PROJECT_CHANGED', onChanged);
        guest.onCollect(async live => {
            flushBlockly(vm);
            CollaborationService.getInstance().shareLatestEdits();
            const [picture] = await Promise.all([takePicture(vm), saveKeptData()]);
            if (live) {
                const snapshot = JSON.stringify(captureProject(vm));
                return {files: vm.saveProjectSb3DontZip({allowOptimization: false}), picture, snapshot};
            }
            return {files: vm.saveProjectSb3DontZip(), picture};
        });
        const stops = [
            guest.onTitle(title => dispatch(setProjectTitle(title))),
            guest.onUser(user => {
                dispatch(setUsername(user.name));
                setProjectAuthor(user.loggedIn ? user : null);
            }),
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
                else if (command === 'joinLive') joinLiveSession(vm).catch(error => log.error(error));
                else if (command === 'greenFlag') vm.greenFlag();
                else if (command === 'player') dispatch(setPlayer(value));
                else if (command === 'fullScreen') dispatch(setFullScreen(value));
                else if (command === 'toggleTurbo') vm.setTurboMode(!vm.runtime.turboMode);
                else if (command === 'options') applyOptions(vm, value);
                else if (command === 'storeProjectOptions') vm.storeProjectOptions(value);
                else if (command === 'products') vm.setProducts(value);
                else if (command === 'items') vm.setItems(value);
                else if (command === 'entitlements') vm.setTestEntitlements(value);
            }),
            guest.onExtensions(urls => addExtensions.current(urls).catch(error => log.error(error)))
        ];
        return () => {
            removeInterceptor();
            vm.off('LOAD_PROGRESS', onBuilding);
            vm.off('ASSET_PROGRESS', onAssets);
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
            .then(async ({extensions, show, user, direct}) => {
                dispatch(setUsername(user.name));
                if (isExtensionPreview()) return openPreview(vm, extensions).then(guest.opened);
                setProjectAuthor(user.loggedIn ? user : null);
                const isLive = !direct && await joinLiveSession(vm);
                const {stageWidth, stageHeight} = vm.runtime;
                const info = direct ? writeProjectInfo({
                    options: {
                        framerate: vm.runtime.frameLoop.framerate,
                        interpolation: vm.runtime.interpolationEnabled,
                        highQualityPen: vm.renderer?.useHighQualityRender,
                        runtimeOptions: vm.runtime.runtimeOptions,
                        compilerOptions: vm.runtime.compilerOptions
                    },
                    width: stageWidth,
                    height: stageHeight,
                    theme: vm.runtime.getStoredProjectOptions()?.mistwarpTheme
                }) : null;
                guest.opened(info);
                if (isLive) return;
                await addExtensions.current(extensions, show);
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
        greenFlag: PropTypes.func,
        off: PropTypes.func,
        on: PropTypes.func,
        renderer: PropTypes.shape({useHighQualityRender: PropTypes.bool}),
        runtime: PropTypes.shape({
            compilerOptions: PropTypes.shape({}),
            frameLoop: PropTypes.shape({framerate: PropTypes.number}),
            getStoredProjectOptions: PropTypes.func,
            interpolationEnabled: PropTypes.bool,
            runtimeOptions: PropTypes.shape({}),
            stageWidth: PropTypes.number,
            stageHeight: PropTypes.number,
            turboMode: PropTypes.bool
        }),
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
