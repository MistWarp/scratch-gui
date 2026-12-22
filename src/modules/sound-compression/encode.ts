import {loadOpusLibrary, type LoadOpusLibrary} from './library';
import {OPUS_FRAME_SAMPLES, OPUS_SAMPLE_RATE, wrapOpusPackets} from './ogg-opus';
import type {SampleSource} from './wav';
import {createYielder} from './yielder';

const BITS_PER_SECOND = {mono: 96000, stereo: 128000};

export const bitsPerSecond = (channels: number): number => (
    channels > 1 ? BITS_PER_SECOND.stereo : BITS_PER_SECOND.mono
);

export const encodeOggOpus = async (
    source: SampleSource, sourceId: string, loadLibrary: LoadOpusLibrary = loadOpusLibrary
): Promise<Uint8Array> => {
    const {channels, frames: samples} = source;
    if (channels !== 1 && channels !== 2) throw new Error('Only mono and stereo sounds can be compressed.');
    const library = await loadLibrary();
    const encoder = await library.createEncoder({
        channels,
        sampleRate: OPUS_SAMPLE_RATE,
        frameSize: OPUS_FRAME_SAMPLES,
        bitrate: bitsPerSecond(channels)
    });
    const pause = createYielder();
    try {
        const lookahead = encoder.getLookahead();
        const frames = Math.ceil((lookahead + samples) / OPUS_FRAME_SAMPLES);
        const preSkip = (frames * OPUS_FRAME_SAMPLES) - samples;
        const leadingSilence = preSkip - lookahead;
        const packets: Uint8Array[] = [];
        const one = new Float32Array(OPUS_FRAME_SAMPLES);
        for (let frame = 0; frame < frames; frame++) {
            const input = new Float32Array(OPUS_FRAME_SAMPLES * channels);
            for (let channel = 0; channel < channels; channel++) {
                source.read(channel, (frame * OPUS_FRAME_SAMPLES) - leadingSilence, one);
                one.forEach((sample, index) => {
                    input[(index * channels) + channel] = sample;
                });
            }
            packets.push(encoder.encodeFloat(input));
            await pause();
        }
        return wrapOpusPackets(packets, channels, preSkip, sourceId);
    } finally {
        encoder.free();
    }
};
