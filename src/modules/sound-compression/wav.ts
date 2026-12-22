export interface WavInfo {
    channels: number;
    sampleRate: number;
    seconds: number;
}

const PCM = 1;
const FLOAT = 3;
const EXTENSIBLE = 0xfffe;
const HEADER_BYTES = 44;
const EXTENSIBLE_FORMAT_OFFSET = 24;

const tag = (view: DataView, offset: number): string => String.fromCharCode(
    view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3)
);

export const readUncompressedWav = (bytes: Uint8Array): WavInfo | null => {
    if (bytes.byteLength < HEADER_BYTES) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (tag(view, 0) !== 'RIFF' || tag(view, 8) !== 'WAVE') return null;
    let format: {channels: number; sampleRate: number; bytesPerSecond: number} | null = null;
    let offset = 12;
    while (offset + 8 <= bytes.byteLength) {
        const name = tag(view, offset);
        const length = view.getUint32(offset + 4, true);
        const start = offset + 8;
        if (name === 'fmt ' && start + 16 <= bytes.byteLength) {
            let encoding = view.getUint16(start, true);
            if (encoding === EXTENSIBLE && start + EXTENSIBLE_FORMAT_OFFSET + 2 <= bytes.byteLength) {
                encoding = view.getUint16(start + EXTENSIBLE_FORMAT_OFFSET, true);
            }
            if (encoding !== PCM && encoding !== FLOAT) return null;
            format = {
                channels: view.getUint16(start + 2, true),
                sampleRate: view.getUint32(start + 4, true),
                bytesPerSecond: view.getUint32(start + 8, true)
            };
        }
        if (name === 'data') {
            if (!format || format.bytesPerSecond === 0) return null;
            const available = Math.min(length, bytes.byteLength - start);
            return {
                channels: format.channels,
                sampleRate: format.sampleRate,
                seconds: available / format.bytesPerSecond
            };
        }
        offset = start + length + (length % 2);
    }
    return null;
};

export const encodeWav = (channels: readonly Float32Array[], sampleRate: number): Uint8Array => {
    const frames = channels[0]?.length ?? 0;
    const blockBytes = channels.length * 2;
    const dataBytes = frames * blockBytes;
    const bytes = new Uint8Array(HEADER_BYTES + dataBytes);
    const view = new DataView(bytes.buffer);
    const text = new TextEncoder();
    bytes.set(text.encode('RIFF'), 0);
    view.setUint32(4, HEADER_BYTES - 8 + dataBytes, true);
    bytes.set(text.encode('WAVEfmt '), 8);
    view.setUint32(16, 16, true);
    view.setUint16(20, PCM, true);
    view.setUint16(22, channels.length, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockBytes, true);
    view.setUint16(32, blockBytes, true);
    view.setUint16(34, 16, true);
    bytes.set(text.encode('data'), 36);
    view.setUint32(40, dataBytes, true);
    channels.forEach((samples, channel) => {
        let offset = HEADER_BYTES + (channel * 2);
        for (const sample of samples) {
            const clamped = Math.max(-1, Math.min(1, sample));
            view.setInt16(offset, Math.round(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff), true);
            offset += blockBytes;
        }
    });
    return bytes;
};
