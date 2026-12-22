import {bitsPerSecond, encodeOggOpus} from './encode';
import type {LoadOpusLibrary} from './library';
import {OPUS_SAMPLE_RATE} from './ogg-opus';
import {canResample, toOpusRate} from './resample';
import {openWav} from './wav';

const SMALLEST_WAV_BYTES = 100 * 1024;
const LARGEST_SHARE_OF_WAV = 0.6;
const SMALLEST_SHARE_OF_FILE = 0.5;

export interface CompressedWav {
    data: Uint8Array;
    rate: number;
    sampleCount: number;
}

export const isWorthCompressing = (data: Uint8Array): boolean => {
    if (data.byteLength < SMALLEST_WAV_BYTES) return false;
    const wav = openWav(data);
    if (!wav || wav.channels > 2 || !canResample(wav.sampleRate)) return false;
    if (wav.byteLength < data.byteLength * SMALLEST_SHARE_OF_FILE) return false;
    const seconds = wav.frames / wav.sampleRate;
    return seconds * bitsPerSecond(wav.channels) / 8 < data.byteLength * LARGEST_SHARE_OF_WAV;
};

export const compressWav = async (
    data: Uint8Array, sourceId: string, loadLibrary?: LoadOpusLibrary
): Promise<CompressedWav> => {
    const wav = openWav(data);
    if (!wav) throw new Error('This is not an uncompressed WAV file.');
    const source = toOpusRate(wav);
    const encoded = await encodeOggOpus(source, sourceId, loadLibrary);
    if (encoded.byteLength >= data.byteLength) throw new Error('The compressed sound is not smaller.');
    return {data: encoded, rate: OPUS_SAMPLE_RATE, sampleCount: source.frames};
};
