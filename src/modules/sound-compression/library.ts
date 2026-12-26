export interface OpusEncoder {
    getLookahead: () => number;
    encodeFloat: (samples: Float32Array) => Uint8Array;
    free: () => void;
}

export interface OpusDecoder {
    decodeFloat: (packet: Uint8Array) => Float32Array;
    free: () => void;
}

export interface OpusLibrary {
    createEncoder: (options: {
        channels: 1 | 2;
        sampleRate: 48000;
        frameSize: number;
        bitrate: number;
    }) => Promise<OpusEncoder>;
    createDecoder: (options: {channels: 1 | 2; sampleRate: 48000}) => Promise<OpusDecoder>;
}

export type LoadOpusLibrary = () => Promise<OpusLibrary>;

// eslint-disable-next-line import/no-unresolved
export const loadOpusLibrary: LoadOpusLibrary = () => import('libopus-wasm');
