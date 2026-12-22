import {decodeNatively, type DecodeSound} from './decode';
import {bitsPerSecond, encodeOggOpus} from './encode';
import type {LoadOpusLibrary} from './library';
import {readUncompressedWav} from './wav';

const SMALLEST_WAV_BYTES = 100 * 1024;
const LARGEST_SHARE_OF_WAV = 0.6;
const LENGTH_TOLERANCE_SAMPLES = 48;

export interface CompressedWav {
    data: Uint8Array;
    rate: number;
    sampleCount: number;
}

export interface CompressOptions {
    decode?: DecodeSound;
    loadLibrary?: LoadOpusLibrary;
}

export const isWorthCompressing = (data: Uint8Array): boolean => {
    if (data.byteLength < SMALLEST_WAV_BYTES) return false;
    const wav = readUncompressedWav(data);
    if (!wav || wav.channels < 1 || wav.channels > 2) return false;
    return wav.seconds * bitsPerSecond(wav.channels) / 8 < data.byteLength * LARGEST_SHARE_OF_WAV;
};

export const compressWav = async (
    data: Uint8Array, {decode = decodeNatively, loadLibrary}: CompressOptions = {}
): Promise<CompressedWav> => {
    const original = await decode(data);
    const encoded = await encodeOggOpus(original.channels, loadLibrary);
    if (encoded.byteLength >= data.byteLength) throw new Error('The compressed sound is not smaller.');
    const played = await decode(encoded);
    const sampleCount = played.channels[0]?.length ?? 0;
    const difference = sampleCount - (original.channels[0]?.length ?? 0);
    if (played.channels.length !== original.channels.length || Math.abs(difference) > LENGTH_TOLERANCE_SAMPLES) {
        throw new Error('This browser does not decode the compressed sound correctly.');
    }
    return {data: encoded, rate: played.sampleRate, sampleCount};
};
