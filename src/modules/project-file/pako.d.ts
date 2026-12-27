declare module 'pako' {
    export class Inflate {
        err: number;
        strm: {next_in: number};
        onData: (chunk: Uint8Array) => void;
        push(data: Uint8Array, last: boolean): boolean;
    }
    export const deflate: (data: Uint8Array) => Uint8Array;
}
