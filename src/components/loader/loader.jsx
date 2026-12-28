import React from 'react';
import {createPortal} from 'react-dom';
import {FormattedMessage, injectIntl, intlShape, defineMessages} from 'react-intl';
import {connect} from 'react-redux';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import bindAll from 'lodash.bindall';
import {PackageOpen, FileJson, ShieldCheck, Blocks, Cat, Palette, Github} from 'lucide-react';
import {getLoaderSettings} from '../../lib/mw/loader-settings';
import {formatBytes} from '../../lib/utils/bytes.js';
import styles from './loader.css';
import {getIsFetchingWithId, getIsLoadingWithId} from '../../reducers/project-state';
import topBlock from './top-block.svg';
import middleBlock from './middle-block.svg';
import bottomBlock from './bottom-block.svg';

const mainMessages = {
    'gui.loader.headline': (
        <FormattedMessage
            defaultMessage="Loading Project"
            description="Main loading message"
            id="gui.loader.headline"
        />
    ),
    'gui.loader.creating': (
        <FormattedMessage
            defaultMessage="Creating Project"
            description="Main creating message"
            id="gui.loader.creating"
        />
    )
};

const messages = defineMessages({
    projectData: {
        defaultMessage: 'Loading project …',
        description: 'Appears when loading project data, but not assets yet',
        id: 'tw.loader.projectData'
    },
    downloadingFiles: {
        defaultMessage: 'Downloading files ({complete}/{total}) …',
        description: 'Appears while downloading the unique asset files used by a remote project',
        id: 'mw.loader.downloadingFiles'
    },
    loadingFiles: {
        defaultMessage: 'Reading asset files ({complete}/{total}) …',
        description: 'Appears while reading the unique asset files in a local project',
        id: 'mw.loader.loadingFiles'
    },
    preparingAssets: {
        defaultMessage: 'Preparing assets ({complete}/{total}) …',
        description: 'Appears while decoding and attaching each costume and sound reference',
        id: 'mw.loader.preparingAssets'
    },
    preparingProject: {
        defaultMessage: 'Preparing project … (large projects may take a moment)',
        description: 'Appears after assets are loaded while the project data is being processed',
        id: 'tw.loader.preparingProject'
    },
    unzipping: {
        defaultMessage: 'Unzipping project …',
        description: 'Appears while the project file is being decompressed',
        id: 'mw.loader.unzipping'
    },
    parsing: {
        defaultMessage: 'Parsing project data …',
        description: 'Appears while the project json is being parsed',
        id: 'mw.loader.parsing'
    },
    checking: {
        defaultMessage: 'Checking project …',
        description: 'Appears while the project is being validated',
        id: 'mw.loader.checking'
    },
    building: {
        defaultMessage: 'Building blocks …',
        description: 'Appears while the project data is being turned into blocks and sprites',
        id: 'mw.loader.building'
    },
    installing: {
        defaultMessage: 'Adding sprites …',
        description: 'Appears while the sprites are being added to the project',
        id: 'mw.loader.installing'
    }
});

const STAGE_ICONS = {
    unzipping: PackageOpen,
    parsing: FileJson,
    checking: ShieldCheck,
    building: Blocks,
    installing: Cat,
    assets: Palette
};

const STAGE_PROGRESS = {
    unzipping: [0, 18],
    parsing: [18, 32],
    checking: [32, 40],
    building: [40, 48],
    download: [48, 68],
    prepare: [68, 96],
    assets: [48, 96],
    installing: [97, 99]
};

// How often the quote at the bottom changes, in ms.
const QUOTE_INTERVAL = 5000;

// Array of random loading messages
const randomMessages = [
    'warping all over',
    'number go up',
    'haters gonna hate',
    'man climbs up railing to avoid using woke stairs',
    'whens a person what say',
    'Editing in MistWarp 🤤',
    '@grok fix, make no mistakes',
    'i have a gif for this',
    'im scratching everywhere',
    'discord im howling at the moon 😔',
    'my name is; my name is; my name is; mist warpy',
    'shaggy\'s callin\' monday mornin\'',
    'okay i pull up, hop out at the mistwarp party',
    'oui oui baguette'
];

// Because progress events are fired so often during the very performance-critical loading
// process and React updates are very slow, we bypass React for updating the progress bar.

class LoaderComponent extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleAssetProgress',
            'handleLoadProgress',
            'handleEditorProgress',
            'handleProjectLoaded',
            'rotateQuote',
            'barInnerRef',
            'messageRef',
            'detailRef',
            'quoteRef'
        ]);
        this.startup = typeof document === 'undefined' ? null :
            document.querySelector('.splash-screen:not([hidden]) #project-loading');
        this.barInnerEl = null;
        this.messageEl = null;
        this.detailEl = null;
        this.quoteEl = null;
        this.overallProgress = 0;
        this.ignoreProgress = false;
        this.quoteTimer = null;
        // Shuffle so a session does not repeat quotes until it has run out.
        this.quotes = randomMessages
            .map(text => ({text, order: Math.random()}))
            .sort((a, b) => a.order - b.order)
            .map(entry => entry.text);
        this.settings = getLoaderSettings();
        if (this.settings.customQuotes.length) {
            this.quotes = this.settings.customQuotes
                .map(text => ({text, order: Math.random()}))
                .sort((a, b) => a.order - b.order)
                .map(entry => entry.text);
        }
        this.quoteIndex = 0;
        this.randomMessage = this.quotes[0];
        this.state = {stage: null};
    }
    componentDidMount () {
        this.showStartup(true);
        this.followProgress();
        if (this.settings.showQuotes) {
            this.quoteTimer = setInterval(this.rotateQuote, QUOTE_INTERVAL);
        }
    }
    componentDidUpdate (prevProps) {
        if (prevProps.editor === this.props.editor && prevProps.vm === this.props.vm) return;
        this.stopProgress();
        this.ignoreProgress = false;
        this.followProgress();
    }
    componentWillUnmount () {
        this.showStartup(false);
        this.stopProgress();
        clearInterval(this.quoteTimer);
    }
    showStartup (isShown) {
        if (!this.startup) return;
        this.startup.parentElement.hidden = !isShown;
        document.documentElement.toggleAttribute('data-splash', isShown);
    }
    followProgress () {
        const {editor, vm} = this.props;
        if (editor) {
            this.handleAssetProgress(0, 0);
            this.stopProgress = editor.onProgress(this.handleEditorProgress);
        } else {
            this.handleAssetProgress(
                this.props.vm.runtime.finishedAssetRequests,
                this.props.vm.runtime.totalAssetRequests
            );
            vm.on('ASSET_PROGRESS', this.handleAssetProgress);
            vm.on('LOAD_PROGRESS', this.handleLoadProgress);
            vm.runtime.on('PROJECT_LOADED', this.handleProjectLoaded);
            this.stopProgress = () => {
                vm.off('ASSET_PROGRESS', this.handleAssetProgress);
                vm.off('LOAD_PROGRESS', this.handleLoadProgress);
                vm.runtime.off('PROJECT_LOADED', this.handleProjectLoaded);
            };
        }
    }
    handleEditorProgress ({stage, loaded, total}) {
        if (stage === 'download' || stage === 'prepare') {
            this.handleAssetProgress(loaded, total, {phase: stage, completed: loaded, total});
        } else {
            this.handleLoadProgress({stage, loaded, total});
        }
    }
    setStage (stage) {
        if (this.state.stage !== stage) {
            this.setState({stage});
        }
    }
    setOverallProgress (progress) {
        if (!this.barInnerEl) {
            return;
        }
        this.overallProgress = Math.max(this.overallProgress, Math.min(99, progress));
        this.barInnerEl.style.width = `${this.overallProgress}%`;
    }
    rotateQuote () {
        if (!this.quoteEl) {
            return;
        }
        this.quoteIndex = (this.quoteIndex + 1) % this.quotes.length;
        const next = this.quotes[this.quoteIndex];
        this.quoteEl.classList.add(styles.quoteLeaving);
        setTimeout(() => {
            if (!this.quoteEl) {
                return;
            }
            this.quoteEl.textContent = next;
            this.quoteEl.classList.remove(styles.quoteLeaving);
        }, 400);
    }
    // What the VM is doing right now: unzipping, parsing, and so on. These all
    // happen before any asset request, so they cannot fight over the message.
    handleLoadProgress ({stage, loaded, total}) {
        if (this.ignoreProgress || !this.messageEl) {
            return;
        }
        const message = messages[stage];
        if (!message) {
            return;
        }
        this.setStage(stage);
        this.messageEl.textContent = this.props.intl.formatMessage(message);
        const range = STAGE_PROGRESS[stage];
        if (range) {
            const fraction = loaded && total ? Math.min(1, loaded / total) : 0;
            this.setOverallProgress(range[0] + ((range[1] - range[0]) * fraction));
        }

        if (!this.detailEl) {
            return;
        }
        if (stage === 'unzipping' && total) {
            this.detailEl.textContent = `${formatBytes(loaded)} of ${formatBytes(total)}`;
        } else if (total) {
            this.detailEl.textContent = formatBytes(total);
        } else {
            this.detailEl.textContent = '';
        }
    }
    handleAssetProgress (finished, total, detail) {
        if (this.ignoreProgress || !this.barInnerEl || !this.messageEl) {
            return;
        }

        if (total === 0) {
            // Started loading a new project.
            if (this.overallProgress === 0) {
                this.setOverallProgress(0);
                this.messageEl.textContent = this.settings.showTitle ? '' :
                    this.props.intl.formatMessage(messages.projectData);
                if (this.detailEl) {
                    this.detailEl.textContent = '';
                }
            }
        } else if (finished >= total && detail?.phase !== 'download') {
            this.setOverallProgress(STAGE_PROGRESS.assets[1]);
            this.messageEl.textContent = this.props.intl.formatMessage(messages.preparingProject);
            if (this.detailEl) {
                this.detailEl.textContent = '';
            }
        } else {
            this.setStage('assets');
            const phase = detail?.phase;
            const phased = (phase === 'download' || phase === 'prepare') && detail.total > 0;
            const range = phased ? STAGE_PROGRESS[phase] : STAGE_PROGRESS.assets;
            const ratio = phased ? detail.completed / detail.total : finished / total;
            this.setOverallProgress(range[0] + ((range[1] - range[0]) * ratio));
            let message;
            let complete = finished;
            let phaseTotal = total;
            if (detail && detail.phase === 'prepare') {
                message = messages.preparingAssets;
                complete = detail.completed;
                phaseTotal = detail.total;
            } else if (detail && detail.phase === 'download') {
                message = this.props.isRemote ? messages.downloadingFiles : messages.loadingFiles;
                complete = detail.completed;
                phaseTotal = detail.total;
            } else {
                message = this.props.isRemote ? messages.downloadingFiles : messages.loadingFiles;
            }
            this.messageEl.textContent = this.props.intl.formatMessage(message, {
                complete,
                total: phaseTotal
            });
            if (this.detailEl) {
                this.detailEl.textContent = '';
            }
        }
    }
    handleProjectLoaded () {
        if (this.ignoreProgress || !this.barInnerEl || !this.messageEl) {
            return;
        }

        this.setOverallProgress(99);
        this.ignoreProgress = true;
        this.props.vm.runtime.resetProgress();
    }
    barInnerRef (barInner) {
        this.barInnerEl = barInner;
    }
    messageRef (message) {
        this.messageEl = message;
    }
    detailRef (detail) {
        this.detailEl = detail;
    }
    quoteRef (quote) {
        this.quoteEl = quote;
    }
    render () {
        const StageIcon = STAGE_ICONS[this.state.stage];
        const settings = this.settings;
        const contents = (
            <div className={styles.container}>
                {settings.showAnimation && !this.startup ? (
                    <div className={styles.blockAnimation}>
                        <img
                            className={styles.topBlock}
                            src={topBlock}
                            draggable={false}
                        />
                        <img
                            className={styles.middleBlock}
                            src={middleBlock}
                            draggable={false}
                        />
                        <img
                            className={styles.bottomBlock}
                            src={bottomBlock}
                            draggable={false}
                        />
                    </div>
                ) : null}

                {settings.showTitle ? (
                    <div className={styles.title}>
                        {mainMessages[this.props.messageId]}
                    </div>
                ) : null}

                <div
                    className={classNames(styles.barOuter, {
                        [styles.indeterminate]: !this.state.stage || this.props.isFetching
                    })}
                    hidden={!settings.showProgress}
                >
                    <div
                        className={styles.barInner}
                        ref={this.barInnerRef}
                    />
                </div>

                <div
                    className={styles.status}
                    hidden={!settings.showStatus}
                >
                    {StageIcon ? (
                        <StageIcon
                            className={styles.stageIcon}
                            size={18}
                            strokeWidth={2.25}
                        />
                    ) : null}
                    <div
                        className={styles.message}
                        ref={this.messageRef}
                        role="status"
                    />
                </div>

                <div
                    className={styles.detail}
                    hidden={!settings.showDetail}
                    ref={this.detailRef}
                />

                {settings.showQuotes ? (
                    <div
                        className={styles.randomMessage}
                        ref={this.quoteRef}
                    >
                        {this.randomMessage}
                    </div>
                ) : null}

                {settings.showGithub ? (
                    <a
                        className={styles.githubCta}
                        href="https://github.com/mistwarp"
                        rel="noopener noreferrer"
                        target="_blank"
                    >
                        <Github size={14} />
                        <FormattedMessage
                            defaultMessage="Follow MistWarp on GitHub"
                            description="Link on the loading screen to the MistWarp GitHub organisation"
                            id="mw.loader.github"
                        />
                    </a>
                ) : null}
            </div>
        );
        if (this.startup) return createPortal(contents, this.startup);
        return (
            <div
                className={classNames(styles.background, {
                    [styles.fullscreen]: this.props.isFullScreen
                })}
            >
                {contents}
            </div>
        );
    }
}

export {LoaderComponent};

LoaderComponent.propTypes = {
    editor: PropTypes.shape({onProgress: PropTypes.func.isRequired}),
    intl: intlShape,
    isFetching: PropTypes.bool,
    isFullScreen: PropTypes.bool,
    isRemote: PropTypes.bool,
    messageId: PropTypes.string,
    vm: PropTypes.shape({
        on: PropTypes.func,
        off: PropTypes.func,
        runtime: PropTypes.shape({
            totalAssetRequests: PropTypes.number,
            finishedAssetRequests: PropTypes.number,
            resetProgress: PropTypes.func,
            on: PropTypes.func,
            off: PropTypes.func
        })
    })
};
LoaderComponent.defaultProps = {
    isFullScreen: false,
    messageId: 'gui.loader.headline'
};

const mapStateToProps = state => {
    const loadingState = state.scratchGui.projectState.loadingState;
    return {
        isFetching: getIsFetchingWithId(loadingState),
        isRemote: getIsLoadingWithId(loadingState),
        vm: state.scratchGui.vm
    };
};

const mapDispatchToProps = () => ({});

export default connect(
    mapStateToProps,
    mapDispatchToProps
)(injectIntl(LoaderComponent));
