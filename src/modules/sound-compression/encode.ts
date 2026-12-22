import {loadOpusLibrary, type LoadOpusLibrary} from './library';
import {OPUS_FRAME_SAMPLES, OPUS_SAMPLE_RATE, wrapOpusPackets} from './ogg-opus';
import {createYielder} from './yielder';

const BITS_PER_SECOND = {mono: 96000, stereo: 128000};

export const bitsPerSecond = (channels: number): number => (
    channels > 1 ? BITS_PER_SECOND.stereo : BITS_PER_SECOND.mono
);

export const encodeOggOpus = async (
    channels: readonly Float32Array[], loadLibrary: LoadOpusLibrary = loadOpusLibrary
): Promise<Uint8Array> => {
    const count = channels.length;
    if (count !== 1 && count !== 2) throw new Error('Only mono and stereo sounds can be compressed.');
    const samples = channels[0]?.length ?? 0;
    const library = await loadLibrary();
    const encoder = await library.createEncoder({
        channels: count,
        sampleRate: OPUS_SAMPLE_RATE,
        frameSize: OPUS_FRAME_SAMPLES,
        bitrate: bitsPerSecond(count)
    });
    const pause = createYielder();
    try {
        const lookahead = encoder.getLookahead();
        const frames = Math.ceil((lookahead + samples) / OPUS_FRAME_SAMPLES);
        const preSkip = (frames * OPUS_FRAME_SAMPLES) - samples;
        const leadingSilence = preSkip - lookahead;
        const packets: Uint8Array[] = [];
        for (let frame = 0; frame < frames; frame++) {
            const input = new Float32Array(OPUS_FRAME_SAMPLES * count);
            const start = (frame * OPUS_FRAME_SAMPLES) - leadingSilence;
            channels.forEach((channel, index) => {
                for (let i = Math.max(0, -start); i < OPUS_FRAME_SAMPLES; i++) {
                    const sample = channel[start + i];
                    if (typeof sample === 'undefined') break;
                    input[(i * count) + index] = sample;
                }
            });
            packets.push(encoder.encodeFloat(input));
            await pause();
        }
        return wrapOpusPackets(packets, count, preSkip);
    } finally {
        encoder.free();
    }
};
