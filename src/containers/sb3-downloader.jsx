import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import {connect} from 'react-redux';
import {projectTitleInitialState, setProjectTitle} from '../reducers/project-title';
import downloadBlob from '../lib/utils/download-blob';
import {setProjectUnchanged} from '../reducers/project-changed';
import {closeAlertWithId, showStandardAlert, showAlertWithTimeout} from '../reducers/alerts';
import {setFileHandle} from '../reducers/tw';
import {getIsShowingProject} from '../reducers/project-state';
import log from '../lib/utils/log';
import {projectFilename} from '../lib/utils/safe-filename.js';
import {trackDaily} from '../community/analytics.js';
import {guardSavedCallback} from '../lib/mw/smart-save.js';
import {convertSoundsToWav} from '../lib/saved-sounds.js';
import {
    downloadProjectZip, isLocked, prepareProjectSave, projectAssets, projectZipStream, zipProjectCopy
} from '../lib/locked-editor.js';
import {hasOpusSounds} from '../modules/sound-compression';

// from sb-file-uploader-hoc.jsx
const getProjectTitleFromFilename = fileInputFilename => {
    if (!fileInputFilename) return '';
    // only parse title with valid scratch project extensions
    // (.sb, .sb2, and .sb3)
    const matches = fileInputFilename.match(/^(.*)\.sb[23]?$/);
    if (!matches) return '';
    return matches[1].substring(0, 100); // truncate project title to max 100 chars
};

/**
 * @param {Uint8Array[]} arrays List of byte arrays
 * @returns {number} Total length of the arrays
 */
const getLengthOfByteArrays = arrays => {
    let length = 0;
    for (let i = 0; i < arrays.length; i++) {
        length += arrays[i].byteLength;
    }
    return length;
};

/**
 * @param {Uint8Array[]} arrays List of byte arrays
 * @returns {Uint8Array} One big array containing all of the little arrays in order.
 */
const concatenateByteArrays = arrays => {
    const totalLength = getLengthOfByteArrays(arrays);
    const newArray = new Uint8Array(totalLength);
    let p = 0;
    for (let i = 0; i < arrays.length; i++) {
        newArray.set(arrays[i], p);
        p += arrays[i].byteLength;
    }
    return newArray;
};

/**
 * Project saver component passes a downloadProject function to its child.
 * It expects this child to be a function with the signature
 *     function (downloadProject, props) {}
 * The component can then be used to attach project saving functionality
 * to any other component:
 *
 * <SB3Downloader>{(downloadProject, props) => (
 *     <MyCoolComponent
 *         onClick={downloadProject}
 *         {...props}
 *     />
 * )}</SB3Downloader>
 */
class SB3Downloader extends React.Component {
    constructor (props) {
        super(props);
        this.saving = false;
        bindAll(this, [
            'downloadProject',
            'saveAsNew',
            'saveToLastFile',
            'saveToLastFileOrNew'
        ]);
    }
    async runSave (save) {
        if (!this.props.canSaveProject || this.saving) {
            return false;
        }
        this.saving = true;
        try {
            return await save();
        } finally {
            this.saving = false;
        }
    }
    startedSaving () {
        this.props.onShowSavingAlert();
    }
    finishedSaving (onProjectUnchanged = this.props.onProjectUnchanged) {
        onProjectUnchanged();
        this.props.onShowSaveSuccessAlert();
        trackDaily('project_saved', {variant: 'download'});
        if (this.props.onSaveFinished) {
            this.props.onSaveFinished();
        }
    }
    hasOpusSounds () {
        return hasOpusSounds(projectAssets(this.props.vm));
    }
    async makePlayable (project) {
        if (!this.hasOpusSounds()) return {content: project, converted: true};
        try {
            let converted = true;
            const content = await convertSoundsToWav(project, () => {
                converted = false;
            });
            return {content, converted};
        } catch (e) {
            log.error('Could not convert the project sounds for Scratch', e);
            return {content: project, converted: false};
        }
    }
    downloadProject () {
        return this.runSave(async () => {
            this.startedSaving();
            const onSavedIfCurrent = guardSavedCallback(this.props.vm, this.props.onProjectUnchanged);
            try {
                const project = await downloadProjectZip(this.props.vm);
                const {content, converted} = await this.makePlayable(project);
                downloadBlob(this.props.projectFilename, content);
                this.finishedSaving(onSavedIfCurrent);
                if (!converted) this.props.onShowSoundsNotConvertedAlert();
                return true;
            } catch (e) {
                this.handleSaveError(e);
                return false;
            }
        });
    }
    saveAsNew () {
        return this.runSave(async () => {
            try {
                const handle = await this.props.showSaveFilePicker({
                    suggestedName: this.props.projectFilename,
                    types: [
                        {
                            description: 'Scratch 3 Project',
                            accept: {
                                'application/octet-stream': '.sb3'
                            }
                        }
                    ],
                    excludeAcceptAllOption: true
                });
                if (await this.saveToHandle(handle) === false) {
                    return false;
                }
                this.props.onSetFileHandle(handle);
                const title = getProjectTitleFromFilename(handle.name);
                if (title) {
                    this.props.onSetProjectTitle(title);
                }
                return true;
            } catch (e) {
                this.handleSaveError(e);
                return false;
            }
        });
    }
    saveToLastFile () {
        return this.runSave(async () => {
            try {
                if (await this.saveToHandle(this.props.fileHandle) === false) {
                    return false;
                }
                return true;
            } catch (e) {
                this.handleSaveError(e);
                return false;
            }
        });
    }
    saveToLastFileOrNew () {
        if (this.props.fileHandle) {
            return this.saveToLastFile();
        }
        return this.saveAsNew();
    }
    async saveToHandle (handle) {
        if (!this.props.canSaveProject) {
            return false;
        }

        const onSavedIfCurrent = guardSavedCallback(this.props.vm, this.props.onProjectUnchanged);
        if (handle.requestPermission && await handle.requestPermission({mode: 'readwrite'}) !== 'granted') return false;
        this.startedSaving();
        if (isLocked(this.props.vm)) await prepareProjectSave(this.props.vm);
        const writable = await handle.createWritable();
        const finishedWritables = new Set();
        const abortWritable = async () => {
            if (finishedWritables.has(writable) || typeof writable.abort !== 'function') return;
            finishedWritables.add(writable);
            try {
                await writable.abort();
            } catch (e) {
                log.error('Could not abort project file write', e);
            }
        };

        try {
            if (this.hasOpusSounds()) {
                const {content, converted} = await this.makePlayable(await zipProjectCopy(this.props.vm));
                await writable.write(content);
                await writable.close();
                finishedWritables.add(writable);
                this.finishedSaving(onSavedIfCurrent);
                if (!converted) this.props.onShowSoundsNotConvertedAlert();
                return true;
            }
            await new Promise((resolve, reject) => {
                // Projects can be very large, so we'll utilize JSZip's stream API to avoid having the
                // entire sb3 in memory at the same time.
                const jszipStream = projectZipStream(this.props.vm);

                const abortController = new AbortController();
                jszipStream.on('error', error => {
                    abortController.abort(error);
                });

                // JSZip's stream pause() and resume() methods are not necessarily completely no-ops
                // if they are already paused or resumed. These also make it easier to add debug
                // logging of when we actually pause or resume.
                // Note that JSZip will keep sending some data after you ask it to pause.
                let jszipStreamRunning = false;
                const pauseJSZipStream = () => {
                    if (jszipStreamRunning) {
                        jszipStreamRunning = false;
                        jszipStream.pause();
                    }
                };
                const resumeJSZipStream = () => {
                    if (!jszipStreamRunning) {
                        jszipStreamRunning = true;
                        jszipStream.resume();
                    }
                };

                // Allow the JSZip stream to run quite a bit ahead of file writing. This helps
                // reduce zip stream pauses on systems with high latency storage.
                const HIGH_WATER_MARK_BYTES = 1024 * 1024 * 5;

                // Minimum size of buffer to pass into write(). Small buffers will be queued and
                // written in batches as they reach or exceed this size.
                const WRITE_BUFFER_TARGET_SIZE_BYTES = 1024 * 1024;

                const zipStream = new ReadableStream({
                    start: controller => {
                        jszipStream.on('data', data => {
                            controller.enqueue(data);
                            if (controller.desiredSize <= 0) {
                                pauseJSZipStream();
                            }
                        });
                        jszipStream.on('end', () => {
                            controller.close();
                        });
                        resumeJSZipStream();
                    },
                    pull: () => {
                        resumeJSZipStream();
                    },
                    cancel: () => {
                        pauseJSZipStream();
                    }
                }, new ByteLengthQueuingStrategy({
                    highWaterMark: HIGH_WATER_MARK_BYTES
                }));

                const queuedChunks = [];
                const fileStream = new WritableStream({
                    write: chunk => {
                        queuedChunks.push(chunk);
                        const currentSize = getLengthOfByteArrays(queuedChunks);
                        if (currentSize >= WRITE_BUFFER_TARGET_SIZE_BYTES) {
                            const newBuffer = concatenateByteArrays(queuedChunks);
                            queuedChunks.length = 0;
                            return writable.write(newBuffer);
                        }
                        // Otherwise wait for more data
                    },
                    close: async () => {
                        // Write the last batch of data.
                        const lastBuffer = concatenateByteArrays(queuedChunks);
                        if (lastBuffer.byteLength) {
                            await writable.write(lastBuffer);
                        }
                        // File handle must be closed at the end to actually save the file.
                        await writable.close();
                        finishedWritables.add(writable);
                    },
                    abort: async () => {
                        await abortWritable();
                    }
                });

                zipStream.pipeTo(fileStream, {
                    signal: abortController.signal
                })
                    .then(() => {
                        this.finishedSaving(onSavedIfCurrent);
                        resolve();
                    })
                    .catch(error => {
                        reject(error);
                    });
            });
        } catch (error) {
            await abortWritable();
            throw error;
        }
        return true;
    }
    handleSaveError (e) {
        // AbortError can happen when someone cancels the file selector dialog
        if (e && e.name === 'AbortError') {
            this.props.onCloseSavingAlert?.();
            return;
        }
        log.error(e);
        this.props.onShowSaveErrorAlert();
    }
    render () {
        const {
            children
        } = this.props;
        return children(
            this.props.className,
            this.downloadProject,
            this.props.showSaveFilePicker ? {
                available: true,
                name: this.props.fileHandle ? this.props.fileHandle.name : null,
                saveAsNew: this.saveAsNew,
                saveToLastFile: this.saveToLastFile,
                saveToLastFileOrNew: this.saveToLastFileOrNew,
                smartSave: this.saveToLastFileOrNew
            } : {
                available: false,
                smartSave: this.downloadProject
            }
        );
    }
}

const getProjectFilename = (curTitle, defaultTitle) => projectFilename(curTitle, defaultTitle, 'sb3');

SB3Downloader.propTypes = {
    children: PropTypes.func,
    className: PropTypes.string,
    fileHandle: PropTypes.shape({
        name: PropTypes.string
    }),
    onSaveFinished: PropTypes.func,
    projectFilename: PropTypes.string,
    canSaveProject: PropTypes.bool,
    onSetFileHandle: PropTypes.func,
    onSetProjectTitle: PropTypes.func,
    onCloseSavingAlert: PropTypes.func,
    onShowSavingAlert: PropTypes.func,
    onShowSaveSuccessAlert: PropTypes.func,
    onShowSaveErrorAlert: PropTypes.func,
    onShowSoundsNotConvertedAlert: PropTypes.func,
    onProjectUnchanged: PropTypes.func,
    showSaveFilePicker: PropTypes.func,
    vm: PropTypes.shape({
        assets: PropTypes.arrayOf(PropTypes.object),
        on: PropTypes.func
    })
};
SB3Downloader.defaultProps = {
    className: '',
    showSaveFilePicker: typeof showSaveFilePicker === 'function' && !navigator.userAgent.includes('Android') ?
        window.showSaveFilePicker.bind(window) :
        null
};

const mapStateToProps = state => ({
    vm: state.scratchGui.vm,
    fileHandle: state.scratchGui.tw.fileHandle,
    canSaveProject: getIsShowingProject(state.scratchGui.projectState.loadingState),
    projectFilename: getProjectFilename(state.scratchGui.projectTitle, projectTitleInitialState)
});

const mapDispatchToProps = dispatch => ({
    onSetFileHandle: fileHandle => dispatch(setFileHandle(fileHandle)),
    onSetProjectTitle: title => dispatch(setProjectTitle(title)),
    onCloseSavingAlert: () => dispatch(closeAlertWithId('saving')),
    onShowSavingAlert: () => showAlertWithTimeout(dispatch, 'saving'),
    onShowSaveSuccessAlert: () => showAlertWithTimeout(dispatch, 'twSaveToDiskSuccess'),
    onShowSaveErrorAlert: () => dispatch(showStandardAlert('savingError')),
    onShowSoundsNotConvertedAlert: () => dispatch(showStandardAlert('soundsNotConverted')),
    onProjectUnchanged: () => dispatch(setProjectUnchanged())
});

export default connect(
    mapStateToProps,
    mapDispatchToProps
)(SB3Downloader);

export {SB3Downloader};
