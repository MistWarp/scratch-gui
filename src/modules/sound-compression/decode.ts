import {loadOpusLibrary, type LoadOpusLibrary} from './library';
import {isOggOpus, OPUS_SAMPLE_RATE, readOggOpus} from './ogg-opus';
import {createYielder} from './yielder';

export interface DecodedSound {
    channels: Float32Array[];
    sampleRate: number;
}

export type DecodeSound = (bytes: Uint8Array) => Promise<DecodedSound>;

export const decodeNatively: DecodeSound = async bytes => {
    const context = new OfflineAudioContext(1, 1, OPUS_SAMPLE_RATE);
    const buffer = await context.decodeAudioData(bytes.slice().buffer);
    return {
        channels: Array.from({length: buffer.numberOfChannels}, (_, channel) => buffer.getChannelData(channel)),
        sampleRate: buffer.sampleRate
    };
};

const copyFrames = (decoded: Float32Array, channels: readonly Float32Array[], position: number): void => {
    const count = channels.length;
    channels.forEach((channel, index) => {
        const end = Math.min(decoded.length / count, channel.length - position);
        for (let i = Math.max(0, -position); i < end; i++) {
            channel[position + i] = decoded[(i * count) + index] ?? 0;
        }
    });
};

export const decodeOggOpus = async (
    bytes: Uint8Array, loadLibrary: LoadOpusLibrary = loadOpusLibrary
): Promise<DecodedSound> => {
    const {channels: count, packets, preSkip, samples} = readOggOpus(bytes);
    const library = await loadLibrary();
    const decoder = await library.createDecoder({channels: count, sampleRate: OPUS_SAMPLE_RATE});
    const pause = createYielder();
    const channels = Array.from({length: count}, () => new Float32Array(samples));
    try {
        let position = -preSkip;
        for (const packet of packets) {
            const decoded = decoder.decodeFloat(packet);
            copyFrames(decoded, channels, position);
            position += decoded.length / count;
            await pause();
        }
    } finally {
        decoder.free();
    }
    return {channels, sampleRate: OPUS_SAMPLE_RATE};
};

export const decodeSound: DecodeSound = bytes => decodeNatively(bytes).catch((error: unknown) => {
    if (isOggOpus(bytes)) return decodeOggOpus(bytes);
    throw error;
});

export const addOpusSupport = (
    context: BaseAudioContext, decode: DecodeSound = decodeOggOpus
): void => {
    const native = context.decodeAudioData.bind(context);
    context.decodeAudioData = async (data: ArrayBuffer) => {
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
};
