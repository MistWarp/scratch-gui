import {checksum, isOggOpus} from './ogg-opus';

export interface SampleSource {
    channels: number;
    frames: number;
    read: (channel: number, start: number, output: Float32Array) => void;
}

export interface WavFile extends SampleSource {
    sampleRate: number;
    byteLength: number;
}

interface Chunk {
    name: string;
    start: number;
    length: number;
}

const PCM = 1;
const FLOAT = 3;
const EXTENSIBLE = 0xfffe;
const HEADER_BYTES = 44;
const CHUNK_HEADER_BYTES = 8;
const EXTENSIBLE_FORMAT_OFFSET = 24;
const KEPT_OPUS = 'mwOp';
const CHECKSUM_BYTES = 4;

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const tag = (view: DataView, offset: number): string => String.fromCharCode(
    view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3)
);

const readChunks = (bytes: Uint8Array): Chunk[] => {
    if (bytes.byteLength < HEADER_BYTES) return [];
    const view = viewOf(bytes);
    if (tag(view, 0) !== 'RIFF' || tag(view, 8) !== 'WAVE') return [];
    const chunks: Chunk[] = [];
    let offset = 12;
    while (offset + CHUNK_HEADER_BYTES <= bytes.byteLength) {
        const length = view.getUint32(offset + 4, true);
        const start = offset + CHUNK_HEADER_BYTES;
        chunks.push({name: tag(view, offset), start, length: Math.min(length, bytes.byteLength - start)});
        offset = start + length + (length % 2);
    }
    return chunks;
};

const sampleReader = (view: DataView, encoding: number, bits: number): ((offset: number) => number) | null => {
    if (encoding === FLOAT && bits === 32) return offset => view.getFloat32(offset, true);
    if (encoding === FLOAT && bits === 64) return offset => view.getFloat64(offset, true);
    if (encoding !== PCM) return null;
    if (bits === 8) return offset => (view.getUint8(offset) - 128) / 0x80;
    if (bits === 16) return offset => view.getInt16(offset, true) / 0x8000;
    if (bits === 24) return offset => ((view.getInt8(offset + 2) * 0x10000) + view.getUint16(offset, true)) / 0x800000;
    if (bits === 32) return offset => view.getInt32(offset, true) / 0x80000000;
    return null;
};

export const openWav = (bytes: Uint8Array): WavFile | null => {
    const chunks = readChunks(bytes);
    const format = chunks.find(({name}) => name === 'fmt ');
    const data = chunks.find(({name}) => name === 'data');
    if (!format || !data || format.length < 16) return null;
    const view = viewOf(bytes);
    let encoding = view.getUint16(format.start, true);
    if (encoding === EXTENSIBLE && format.length >= EXTENSIBLE_FORMAT_OFFSET + 2) {
        encoding = view.getUint16(format.start + EXTENSIBLE_FORMAT_OFFSET, true);
    }
    const channels = view.getUint16(format.start + 2, true);
    const sampleRate = view.getUint32(format.start + 4, true);
    const bits = view.getUint16(format.start + 14, true);
    const sample = sampleReader(view, encoding, bits);
    const sampleBytes = bits / 8;
    const frameBytes = sampleBytes * channels;
    if (!sample || !channels || !sampleRate || view.getUint16(format.start + 12, true) !== frameBytes) return null;
    const frames = Math.floor(data.length / frameBytes);
    if (!frames) return null;
    return {
        channels,
        sampleRate,
        frames,
        byteLength: frames * frameBytes,
        read: (channel, start, output) => {
            const first = data.start + (channel * sampleBytes);
            for (let i = 0; i < output.length; i++) {
                const frame = start + i;
                output[i] = frame >= 0 && frame < frames ? sample(first + (frame * frameBytes)) : 0;
            }
        }
    };
};

export const createWav = (channels: number, sampleRate: number, frames: number, opus: Uint8Array): {
    write: (frame: number, channel: number, sample: number) => void;
    finish: () => Uint8Array;
} => {
    const frameBytes = channels * 2;
    const dataBytes = frames * frameBytes;
    const keptBytes = CHECKSUM_BYTES + opus.byteLength;
    const kept = HEADER_BYTES + dataBytes;
    const bytes = new Uint8Array(kept + CHUNK_HEADER_BYTES + keptBytes + (keptBytes % 2));
    const view = viewOf(bytes);
    const text = new TextEncoder();
    bytes.set(text.encode('RIFF'), 0);
    view.setUint32(4, bytes.byteLength - CHUNK_HEADER_BYTES, true);
    bytes.set(text.encode('WAVEfmt '), 8);
    view.setUint32(16, 16, true);
    view.setUint16(20, PCM, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * frameBytes, true);
    view.setUint16(32, frameBytes, true);
    view.setUint16(34, 16, true);
    bytes.set(text.encode('data'), 36);
    view.setUint32(40, dataBytes, true);
    return {
        write: (frame, channel, sample) => {
            const clamped = Math.max(-1, Math.min(1, sample));
            const value = Math.round(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff);
            view.setInt16(HEADER_BYTES + (frame * frameBytes) + (channel * 2), value, true);
        },
        finish: () => {
            bytes.set(text.encode(KEPT_OPUS), kept);
            view.setUint32(kept + 4, keptBytes, true);
            view.setUint32(kept + 8, checksum(bytes.subarray(HEADER_BYTES, kept)), true);
            bytes.set(opus, kept + 8 + CHECKSUM_BYTES);
            return bytes;
        }
    };
};

export const readKeptOpus = (bytes: Uint8Array): Uint8Array | null => {
    const chunks = readChunks(bytes);
    const kept = chunks.find(({name}) => name === KEPT_OPUS);
    const data = chunks.find(({name}) => name === 'data');
    if (!kept || !data || kept.length <= CHECKSUM_BYTES) return null;
    const opus = bytes.slice(kept.start + CHECKSUM_BYTES, kept.start + kept.length);
    if (!isOggOpus(opus)) return null;
    const unchanged = checksum(bytes.subarray(data.start, data.start + data.length)) ===
        viewOf(bytes).getUint32(kept.start, true);
    return unchanged ? opus : null;
};
