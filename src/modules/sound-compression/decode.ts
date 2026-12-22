import {loadOpusLibrary, type LoadOpusLibrary} from './library';
import {isOggOpus, OPUS_SAMPLE_RATE, readOggOpus, type OpusFile} from './ogg-opus';
import {createWav} from './wav';
import {createYielder} from './yielder';

export interface DecodedSound {
    channels: Float32Array[];
    sampleRate: number;
}

export type DecodeSound = (bytes: Uint8Array) => Promise<DecodedSound>;

const decodeSamples = async (
    {channels, packets, preSkip, samples}: OpusFile,
    loadLibrary: LoadOpusLibrary,
    write: (frame: number, channel: number, sample: number) => void
): Promise<void> => {
    const library = await loadLibrary();
    const decoder = await library.createDecoder({channels, sampleRate: OPUS_SAMPLE_RATE});
    const pause = createYielder();
    try {
        let position = -preSkip;
        for (const packet of packets) {
            const decoded = decoder.decodeFloat(packet);
            const frames = decoded.length / channels;
            const end = Math.min(frames, samples - position);
            for (let frame = Math.max(0, -position); frame < end; frame++) {
                for (let channel = 0; channel < channels; channel++) {
                    write(position + frame, channel, decoded[(frame * channels) + channel] ?? 0);
                }
            }
            position += frames;
            await pause();
        }
    } finally {
        decoder.free();
    }
};

export const decodeOggOpus = async (
    bytes: Uint8Array, loadLibrary: LoadOpusLibrary = loadOpusLibrary
): Promise<DecodedSound> => {
    const file = readOggOpus(bytes);
    const channels = Array.from({length: file.channels}, () => new Float32Array(file.samples));
    await decodeSamples(file, loadLibrary, (frame, channel, sample) => {
        const output = channels[channel];
        if (output) output[frame] = sample;
    });
    return {channels, sampleRate: OPUS_SAMPLE_RATE};
};

export const opusToWav = async (
    bytes: Uint8Array, loadLibrary: LoadOpusLibrary = loadOpusLibrary
): Promise<{data: Uint8Array; rate: number; sampleCount: number}> => {
    const file = readOggOpus(bytes);
    const wav = createWav(file.channels, OPUS_SAMPLE_RATE, file.samples, bytes);
    await decodeSamples(file, loadLibrary, wav.write);
    return {data: wav.finish(), rate: OPUS_SAMPLE_RATE, sampleCount: file.samples};
};

type Decoded = ((buffer: AudioBuffer) => void) | null | undefined;
type Failed = ((error: DOMException) => void) | null | undefined;

export const addOpusSupport = (
    context: BaseAudioContext, decode: DecodeSound = decodeOggOpus
): void => {
    const native = context.decodeAudioData.bind(context);
    const decodeEither = async (data: ArrayBuffer): Promise<AudioBuffer> => {
        const opus = isOggOpus(new Uint8Array(data)) ? new Uint8Array(data.slice(0)) : null;
        try {
            return await new Promise<AudioBuffer>((resolve, reject) => {
                const decoding = native(data, resolve, reject) as Promise<AudioBuffer> | undefined;
                decoding?.then(resolve, reject);
            });
        } catch (error) {
            if (!opus) throw error;
            const {channels, sampleRate} = await decode(opus);
            const buffer = context.createBuffer(channels.length, Math.max(1, channels[0]?.length ?? 0), sampleRate);
            channels.forEach((samples, channel) => {
                buffer.getChannelData(channel).set(samples);
            });
            return buffer;
        }
    };
    context.decodeAudioData = (data: ArrayBuffer, ...callbacks: [Decoded?, Failed?]) => {
        const [decoded, failed] = callbacks;
        const decoding = decodeEither(data);
        if (decoded || failed) void decoding.then(decoded, failed ?? (() => undefined));
        return decoding;
    };
};
