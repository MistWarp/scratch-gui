const CHUNK = 0x8000;

export const base64ToArrayBuffer = base64 => {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const array = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        array[i] = binaryString.charCodeAt(i);
    }
    return array.buffer;
};

export const arrayBufferToBase64 = buffer => {
    const bytes = new Uint8Array(buffer);
    const parts = [];
    for (let start = 0; start < bytes.byteLength; start += CHUNK) {
        parts.push(String.fromCharCode.apply(null, bytes.subarray(start, start + CHUNK)));
    }
    return btoa(parts.join(''));
};
