const PCM = 1;
const FLOAT = 3;

export interface WavFormat {
    bits?: 8 | 16 | 24 | 32 | 64;
    float?: boolean;
}

export const encodeWav = (
    channels: Float32Array[], sampleRate: number, {bits = 16, float = false}: WavFormat = {}
): Uint8Array => {
    const frames = channels[0]?.length ?? 0;
    const sampleBytes = bits / 8;
    const frameBytes = channels.length * sampleBytes;
    const view = new DataView(new ArrayBuffer(44 + (frames * frameBytes)));
    const bytes = new Uint8Array(view.buffer);
    const text = new TextEncoder();
    bytes.set(text.encode('RIFF'), 0);
    view.setUint32(4, bytes.byteLength - 8, true);
    bytes.set(text.encode('WAVEfmt '), 8);
    view.setUint32(16, 16, true);
    view.setUint16(20, float ? FLOAT : PCM, true);
    view.setUint16(22, channels.length, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * frameBytes, true);
    view.setUint16(32, frameBytes, true);
    view.setUint16(34, bits, true);
    bytes.set(text.encode('data'), 36);
    view.setUint32(40, frames * frameBytes, true);
    const limit = 2 ** (bits - 1);
    const write = (sample: number, frame: number, channel: number) => {
        const offset = 44 + (frame * frameBytes) + (channel * sampleBytes);
        const scaled = Math.max(-limit, Math.min(limit - 1, Math.round(sample * limit)));
        if (float && bits === 32) view.setFloat32(offset, sample, true);
        else if (float) view.setFloat64(offset, sample, true);
        else if (bits === 8) view.setUint8(offset, scaled + 128);
        else if (bits === 16) view.setInt16(offset, scaled, true);
        else if (bits === 24) {
            view.setUint16(offset, scaled & 0xffff, true);
            view.setInt8(offset + 2, scaled >> 16);
        } else view.setInt32(offset, scaled, true);
    };
    channels.forEach((samples, channel) => {
        samples.forEach((sample, frame) => {
            write(sample, frame, channel);
        });
    });
    return bytes;
};
