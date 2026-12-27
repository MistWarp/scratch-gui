export const OPUS_SAMPLE_RATE = 48000;
export const OPUS_FRAME_SAMPLES = 960;

const PAGE_HEADER_BYTES = 27;
const MAX_SEGMENTS = 255;
const PACKETS_PER_PAGE = 50;
const STREAM_SERIAL = 0x4d570001;
const FIRST_PAGE = 2;
const LAST_PAGE = 4;
const SOURCE_TAG = 'MISTWARP_SOURCE';
const HEADERS_BYTES = 300;

const CRC_TABLE = Uint32Array.from({length: 256}, (_, index) => {
    let value = index << 24;
    for (let bit = 0; bit < 8; bit++) {
        value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1;
    }
    return value >>> 0;
});

export const checksum = (bytes: Uint8Array): number => {
    let value = 0;
    for (const byte of bytes) {
        value = ((value << 8) ^ (CRC_TABLE[((value >>> 24) ^ byte) & 0xff] ?? 0)) >>> 0;
    }
    return value;
};

const concatenate = (parts: readonly Uint8Array[]): Uint8Array => {
    const joined = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
    let offset = 0;
    for (const part of parts) {
        joined.set(part, offset);
        offset += part.byteLength;
    }
    return joined;
};

const segmentCount = (packet: Uint8Array): number => Math.floor(packet.byteLength / 255) + 1;

const makePage = (packets: readonly Uint8Array[], granule: number, flags: number, sequence: number): Uint8Array => {
    const segments: number[] = [];
    for (const packet of packets) {
        for (let index = 1; index < segmentCount(packet); index++) segments.push(255);
        segments.push(packet.byteLength % 255);
    }
    const page = concatenate([new Uint8Array(PAGE_HEADER_BYTES), Uint8Array.from(segments), ...packets]);
    const view = new DataView(page.buffer);
    page.set(new TextEncoder().encode('OggS'), 0);
    view.setUint8(5, flags);
    view.setBigUint64(6, BigInt(granule), true);
    view.setUint32(14, STREAM_SERIAL, true);
    view.setUint32(18, sequence, true);
    view.setUint8(26, segments.length);
    view.setUint32(22, checksum(page), true);
    return page;
};

const identificationHeader = (channels: number, preSkip: number): Uint8Array => {
    const header = new Uint8Array(19);
    const view = new DataView(header.buffer);
    header.set(new TextEncoder().encode('OpusHead'), 0);
    view.setUint8(8, 1);
    view.setUint8(9, channels);
    view.setUint16(10, preSkip, true);
    view.setUint32(12, OPUS_SAMPLE_RATE, true);
    return header;
};

const littleEndian = (value: number): Uint8Array => {
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, value, true);
    return bytes;
};

const commentHeader = (sourceId: string): Uint8Array => {
    const text = new TextEncoder();
    const vendor = text.encode('MistWarp');
    const source = text.encode(`${SOURCE_TAG}=${sourceId}`);
    return concatenate([
        text.encode('OpusTags'),
        littleEndian(vendor.byteLength), vendor,
        littleEndian(1), littleEndian(source.byteLength), source
    ]);
};

export const wrapOpusPackets = (
    packets: readonly Uint8Array[], channels: number, preSkip: number, sourceId: string
): Uint8Array => {
    const pages = [
        makePage([identificationHeader(channels, preSkip)], 0, FIRST_PAGE, 0),
        makePage([commentHeader(sourceId)], 0, 0, 1)
    ];
    let pending: Uint8Array[] = [];
    let pendingSegments = 0;
    packets.forEach((packet, index) => {
        const segments = segmentCount(packet);
        if (pending.length === PACKETS_PER_PAGE || pendingSegments + segments > MAX_SEGMENTS) {
            pages.push(makePage(pending, index * OPUS_FRAME_SAMPLES, 0, pages.length));
            pending = [];
            pendingSegments = 0;
        }
        pending.push(packet);
        pendingSegments += segments;
    });
    pages.push(makePage(pending, packets.length * OPUS_FRAME_SAMPLES, LAST_PAGE, pages.length));
    return concatenate(pages);
};

export interface OpusFile {
    channels: 1 | 2;
    preSkip: number;
    samples: number;
    packets: Uint8Array[];
}

const LONGEST_PACKET = 5760;
const LONGEST_SOUND = 48000 * 60 * 60;
const HEADER_PACKETS = 2;

const startsWith = (bytes: Uint8Array, offset: number, text: string): boolean =>
    Array.from(text).every((character, index) => bytes[offset + index] === character.charCodeAt(0));

export const isOggOpus = (bytes: Uint8Array): boolean => (
    startsWith(bytes, 0, 'OggS') && startsWith(bytes, PAGE_HEADER_BYTES + (bytes[26] ?? 0), 'OpusHead')
);

export const readSourceId = (bytes: Uint8Array): string | null => {
    if (!isOggOpus(bytes)) return null;
    const headers = String.fromCharCode(...bytes.subarray(0, HEADERS_BYTES));
    return new RegExp(`${SOURCE_TAG}=([0-9a-f]{32})`).exec(headers)?.[1] ?? null;
};

export const readOggOpus = (bytes: Uint8Array): OpusFile => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const packets: Uint8Array[] = [];
    let unfinished: Uint8Array[] = [];
    let granule = 0;
    let offset = 0;
    while (offset + PAGE_HEADER_BYTES <= bytes.byteLength && startsWith(bytes, offset, 'OggS')) {
        granule = Math.max(granule, Number(view.getBigInt64(offset + 6, true)));
        const segments = view.getUint8(offset + 26);
        let start = offset + PAGE_HEADER_BYTES + segments;
        let length = 0;
        for (let index = 0; index < segments; index++) {
            const segment = view.getUint8(offset + PAGE_HEADER_BYTES + index);
            length += segment;
            if (segment === MAX_SEGMENTS) continue;
            packets.push(concatenate([...unfinished, bytes.subarray(start, start + length)]));
            unfinished = [];
            start += length;
            length = 0;
        }
        if (length) unfinished.push(bytes.subarray(start, start + length));
        offset = start + length;
    }
    const head = packets[0];
    if (!head || !startsWith(head, 0, 'OpusHead')) throw new Error('This is not an Ogg Opus file.');
    const header = new DataView(head.buffer, head.byteOffset, head.byteLength);
    const channels = header.getUint8(9);
    if (channels !== 1 && channels !== 2) throw new Error('Only mono and stereo Opus files can be played.');
    const preSkip = header.getUint16(10, true);
    const sound = packets.slice(HEADER_PACKETS).filter(packet => packet.byteLength);
    const samples = Math.max(0, Math.min(granule - preSkip, sound.length * LONGEST_PACKET));
    if (samples > LONGEST_SOUND) throw new Error('This sound is too long.');
    return {channels, preSkip, samples, packets: sound};
};
