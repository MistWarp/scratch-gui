import {local} from '../../modules/storage';

export const REPO_DIR = '/repo';
export const GIT_EMBED_DIR = '.mistwarp-git';

const END_RECORD = 0x06054b50;
const END_RECORD_BYTES = 22;
const LONGEST_COMMENT_BYTES = 0xffff;
const IN_ZIP64_RECORD = 0xffffffff;

export const mayHoldHistory = input => {
    if (!(input instanceof ArrayBuffer || ArrayBuffer.isView(input))) return true;
    const bytes = ArrayBuffer.isView(input) ?
        new Uint8Array(input.buffer, input.byteOffset, input.byteLength) :
        new Uint8Array(input);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const first = Math.max(0, bytes.length - END_RECORD_BYTES - LONGEST_COMMENT_BYTES);
    for (let at = bytes.length - END_RECORD_BYTES; at >= first; at--) {
        if (view.getUint32(at, true) !== END_RECORD) continue;
        const length = view.getUint32(at + 12, true);
        const start = view.getUint32(at + 16, true);
        if (start === IN_ZIP64_RECORD || length === IN_ZIP64_RECORD || start + length !== at) return true;
        const names = new TextDecoder('latin1').decode(bytes.subarray(start, at));
        return names.includes(`${GIT_EMBED_DIR}/`);
    }
    return bytes[0] === 0x50 && bytes[1] === 0x4b;
};

const AUTHOR_KEY = 'mw:git-author';

export const getDefaultAuthor = () => {
    try {
        const saved = JSON.parse(local.readString(AUTHOR_KEY) || 'null');
        if (saved && typeof saved.name === 'string' && typeof saved.email === 'string') {
            return saved;
        }
    } catch (e) {
        return {name: 'User', email: 'user@example.com'};
    }
    return {name: 'User', email: 'user@example.com'};
};

export const setDefaultAuthor = author => {
    local.writeJSON(AUTHOR_KEY, author);
};
