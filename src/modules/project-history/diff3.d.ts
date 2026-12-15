declare module 'diff3' {
    type Chunk = {ok: string[]} | {conflict: unknown};
    export default function diff3 (ours: string[], base: string[], theirs: string[]): Chunk[];
}
