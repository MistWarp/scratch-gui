const ENTRY_BYTES = 16;

const textBytes = (...texts: unknown[]): number => texts.reduce<number>(
    (sum, text) => sum + (typeof text === 'string' ? text.length * 2 : 0), 0
);

interface Measured {
    bytes: number;
    inner?: unknown[];
}

const listed = (count: number, limit: number, read: () => unknown[]): Measured => (
    count * ENTRY_BYTES > limit ? {bytes: count * ENTRY_BYTES} : {bytes: 0, inner: read()}
);

const measureObject = (value: object, limit: number): Measured => {
    if (ArrayBuffer.isView(value)) return {bytes: 0, inner: [value.buffer]};
    switch (Object.prototype.toString.call(value)) {
    case '[object Object]':
    case '[object Array]':
        return listed(Object.keys(value).length * 2, limit, () => Object.entries(value).flat());
    case '[object Map]':
        return listed(
            (value as Map<unknown, unknown>).size * 2, limit, () => [...value as Map<unknown, unknown>].flat()
        );
    case '[object Set]':
        return listed((value as Set<unknown>).size, limit, () => [...value as Set<unknown>]);
    case '[object ArrayBuffer]': {
        const {byteLength, maxByteLength = 0} = value as ArrayBuffer & {maxByteLength?: number};
        return {bytes: Math.max(byteLength, maxByteLength)};
    }
    case '[object Blob]':
    case '[object File]': {
        const {size, type, name} = value as Blob & {name?: string};
        return {bytes: size + textBytes(type, name)};
    }
    case '[object ImageData]':
        return {bytes: (value as ImageData).data.byteLength};
    case '[object Error]': {
        const {name, message, stack, cause} = value as Error & {cause?: unknown};
        return {bytes: textBytes(name, message, stack), inner: [cause]};
    }
    case '[object RegExp]':
    case '[object String]':
        return {bytes: textBytes((value as RegExp | string).toString())};
    case '[object Date]':
    case '[object Number]':
    case '[object Boolean]':
        return {bytes: 0};
    default:
        return {bytes: Infinity};
    }
};

const dataSize = (value: unknown, limit = Infinity): number => {
    const seen = new Set<object>();
    const waiting = [value];
    let total = 0;
    while (waiting.length && total <= limit) {
        const next = waiting.pop();
        total += ENTRY_BYTES;
        if (typeof next === 'string') total += textBytes(next);
        else if (typeof next === 'bigint') total += next.toString(16).length;
        else if (typeof next === 'object' && next !== null && !seen.has(next)) {
            seen.add(next);
            const {bytes, inner = []} = measureObject(next, limit - total);
            total += bytes;
            for (const entry of inner) waiting.push(entry);
        }
    }
    return total;
};

export {dataSize};
