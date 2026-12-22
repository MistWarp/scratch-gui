export {compressWav, isWorthCompressing, type CompressedWav, type CompressOptions} from './compress';
export {addOpusSupport, decodeOggOpus, type DecodedSound, type DecodeSound} from './decode';
export {encodeOggOpus} from './encode';
export type {OpusDecoder, OpusEncoder, OpusLibrary} from './library';
export {isOggOpus, readOggOpus, type OpusFile} from './ogg-opus';
export {
    compressSounds,
    withCompressedSounds,
    type CompressedSounds,
    type CompressFilesOptions,
    type ProjectFiles
} from './project-files';
export {encodeWav, readUncompressedWav, type WavInfo} from './wav';
export {hasOpusSounds, turnOpusIntoWav, type WavExportOptions} from './wav-export';
