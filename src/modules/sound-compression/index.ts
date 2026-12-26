export {compressWav, isWorthCompressing, type CompressedWav} from './compress';
export {addOpusSupport, decodeOggOpus, opusToWav, type DecodedSound, type DecodeSound} from './decode';
export {encodeOggOpus} from './encode';
export type {OpusDecoder, OpusEncoder, OpusLibrary} from './library';
export {isOggOpus, readOggOpus, readSourceId, type OpusFile} from './ogg-opus';
export {
    compressSounds,
    rememberOpus,
    withCompressedSounds,
    type CompressedSounds,
    type CompressFilesOptions,
    type ProjectFiles
} from './project-files';
export {toOpusRate} from './resample';
export {openWav, readKeptOpus, type SampleSource, type WavFile} from './wav';
export {hasOpusSounds, turnOpusIntoWav, type WavExportOptions} from './wav-export';
