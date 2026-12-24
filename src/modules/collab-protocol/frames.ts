const PLAIN_LIMIT = 16 * 1024;
const PART_BYTES = 256 * 1024;
const LAST_PART = 0;
const MORE_PARTS = 1;

export class MessageTooLarge extends Error {}

export type Frame = ArrayBuffer | string;

const readAll = async (stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> => {
    const reader = stream.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
        size += part.value.byteLength;
        if (size > limit) {
            await reader.cancel();
            throw new MessageTooLarge();
        }
        parts.push(part.value);
    }
    const all = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
        all.set(part, offset);
        offset += part.byteLength;
    }
    return all;
};

const through = (
    bytes: Uint8Array<ArrayBuffer>, transform: CompressionStream | DecompressionStream, limit: number
): Promise<Uint8Array> => {
    const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
        start (controller) {
            controller.enqueue(bytes);
            controller.close();
        }
    });
    return readAll(source.pipeThrough(transform), limit);
};

export const encodeFrames = async (message: unknown): Promise<Frame[]> => {
    const text = JSON.stringify(message);
    if (text.length <= PLAIN_LIMIT) return [text];
    const packed = await through(new TextEncoder().encode(text), new CompressionStream('gzip'), Infinity);
    const frames: Frame[] = [];
    for (let start = 0; start < packed.byteLength; start += PART_BYTES) {
        const body = packed.subarray(start, start + PART_BYTES);
        const frame = new Uint8Array(body.byteLength + 1);
        frame[0] = start + PART_BYTES < packed.byteLength ? MORE_PARTS : LAST_PART;
        frame.set(body, 1);
        frames.push(frame.buffer);
    }
    return frames;
};

export interface FrameLimits {
    packed: number;
    text: number;
}

export interface FrameDecoder {
    readonly held: number;
    push(frame: Frame): Promise<unknown>;
}

export const NO_MESSAGE = Symbol('no message');

const NO_LIMITS: FrameLimits = {packed: Infinity, text: Infinity};

export const createFrameDecoder = (limits = (): FrameLimits => NO_LIMITS): FrameDecoder => {
    let parts: Uint8Array[] = [];
    let size = 0;
    return {
        get held () {
            return size;
        },
        async push (frame) {
            const limit = limits();
            if (typeof frame === 'string') {
                if (frame.length > limit.text) throw new MessageTooLarge();
                return JSON.parse(frame) as unknown;
            }
            const bytes = new Uint8Array(frame);
            parts.push(bytes.subarray(1));
            size += bytes.byteLength - 1;
            if (size > limit.packed) throw new MessageTooLarge();
            if (bytes[0] === MORE_PARTS) return NO_MESSAGE;
            const packed = new Uint8Array(size);
            let offset = 0;
            for (const part of parts) {
                packed.set(part, offset);
                offset += part.byteLength;
            }
            parts = [];
            size = 0;
            const text = await through(packed, new DecompressionStream('gzip'), limit.text);
            return JSON.parse(new TextDecoder().decode(text)) as unknown;
        }
    };
};
