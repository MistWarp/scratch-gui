export const TOO_LARGE_CODE = 'project_too_large';

export type LargePart = 'project' | 'history';
export type SizeQuestion = LargePart | 'embedded-history' | 'damaged-history' | 'unsaved-history';

export interface TooLargeError extends Error {
    code: typeof TOO_LARGE_CODE;
    part: LargePart;
    declined?: boolean;
}

export const tooLarge = (part: LargePart): TooLargeError => Object.assign(
    new Error(part === 'history' ?
        'The saved history of this project is very large' :
        'This project is very large'),
    {code: TOO_LARGE_CODE, part} as const
);

export const isTooLarge = (error: unknown): error is TooLargeError => (
    (error as {code?: unknown} | null)?.code === TOO_LARGE_CODE
);

export interface ProjectSizeLimits {
    files: number;
    names: number;
    bytes: number;
    json: number;
}

const MEGABYTE = 1024 * 1024;
const PROJECT_LIMITS: ProjectSizeLimits = {
    files: 100000,
    names: 32 * MEGABYTE,
    bytes: 1024 * MEGABYTE,
    json: 256 * MEGABYTE
};

const LOCAL_FILE = 0x04034b50;
const CENTRAL_FILE = 0x02014b50;
const CENTRAL_END = 0x06054b50;
const LARGE_END = 0x06064b50;
const LARGE_LOCATOR = 0x07064b50;
const LARGE_FIELD = 1;
const NAME_FIELD = 0x7075;
const MISSING = -1;
const MISSING_SHORT = 0xffff;
const LONGEST_ENDING = 6;
const ASSET_ENDING = /\.(?:svg|png|jpe?g|gif|bmp|webp|wav|mp3|ogg|ttf|otf|woff2?|mp4|webm)$/i;

const findLast = (view: DataView, signature: number): number => {
    for (let position = view.byteLength - 4; position >= 0; position--) {
        if (view.getUint8(position) === 0x50 && view.getUint32(position, true) === signature) return position;
    }
    throw new RangeError('Not a zip');
};

interface FileList {
    start: number;
    zero: number;
}

const findFileList = (view: DataView): FileList => {
    const end = findLast(view, CENTRAL_END);
    const shorts = [4, 6, 8, 10].map(offset => view.getUint16(end + offset, true));
    let size = view.getInt32(end + 12, true);
    let start = view.getInt32(end + 16, true);
    let expected = start + size;
    if (shorts.includes(MISSING_SHORT) || size === MISSING || start === MISSING) {
        const locator = findLast(view, LARGE_LOCATOR);
        let record = view.getInt32(locator + 8, true);
        if (view.getUint32(record, true) !== LARGE_END) record = findLast(view, LARGE_END);
        size = view.getInt32(record + 40, true);
        start = view.getInt32(record + 48, true);
        expected = start + size + 32 + view.getInt32(record + 4, true);
    }
    const extra = end - expected;
    if (extra < 0) throw new RangeError('Not a zip');
    const isShifted = extra > 0 && view.getUint32(end, true) !== CENTRAL_FILE;
    return {start, zero: isShifted ? extra : 0};
};

interface StatedEntry {
    size: number;
    packed: number;
    offset: number;
    isRenamed: boolean;
}

const readExtraFields = (view: DataView, start: number, length: number, stated: StatedEntry): void => {
    let position = start;
    let field = MISSING;
    while (position + 4 < start + length) {
        const kind = view.getUint16(position, true);
        if (kind === LARGE_FIELD) field = position + 4;
        if (kind === NAME_FIELD) stated.isRenamed = true;
        position += 4 + view.getUint16(position + 2, true);
    }
    if (field === MISSING) return;
    for (const name of ['size', 'packed', 'offset'] as const) {
        if (stated[name] !== MISSING) continue;
        stated[name] = view.getInt32(field, true);
        field += 8;
    }
};

const isAssetName = (view: DataView, start: number, length: number): boolean => {
    const size = Math.min(length, LONGEST_ENDING);
    const ending = Array.from({length: size}, (_, index) => view.getUint8(start + length - size + index));
    return ASSET_ENDING.test(String.fromCharCode(...ending));
};

const checkFileList = (view: DataView, limits: ProjectSizeLimits): void => {
    const {start, zero} = findFileList(view);
    let position = start + zero;
    let files = 0;
    let names = 0;
    let bytes = 0;
    while (view.getUint32(position, true) === CENTRAL_FILE) {
        const nameLength = view.getUint16(position + 28, true);
        const extraLength = view.getUint16(position + 30, true);
        const stated = {
            packed: view.getInt32(position + 20, true),
            size: view.getInt32(position + 24, true),
            offset: view.getInt32(position + 42, true),
            isRenamed: false
        };
        readExtraFields(view, position + 46 + nameLength, extraLength, stated);
        const local = stated.offset + zero;
        const isFile = local >= 0 && local + 30 <= view.byteLength && view.getUint32(local, true) === LOCAL_FILE;
        const localName = isFile ? view.getUint16(local + 26, true) : 0;
        const size = stated.size >>> 0;
        files++;
        names += localName;
        bytes += size;
        if (files > limits.files || names > limits.names || bytes > limits.bytes) throw tooLarge('project');
        if (isFile && size > limits.json && (stated.isRenamed || !isAssetName(view, local + 30, localName))) {
            throw tooLarge('project');
        }
        position += 46 + nameLength + extraLength + view.getUint16(position + 32, true);
    }
};

const viewOf = (input: unknown): DataView | null => {
    if (input instanceof ArrayBuffer) return new DataView(input);
    if (ArrayBuffer.isView(input)) return new DataView(input.buffer, input.byteOffset, input.byteLength);
    return null;
};

export const checkProjectSize = (input: unknown, custom: Partial<ProjectSizeLimits> = {}): void => {
    const view = viewOf(input);
    if (!view) return;
    try {
        checkFileList(view, {...PROJECT_LIMITS, ...custom});
    } catch (error) {
        if (!(error instanceof RangeError)) throw error;
    }
};

export type AskAboutSize = (question: SizeQuestion) => Promise<boolean>;

const approved = new WeakSet<object>();
let askAboutSize: AskAboutSize | null = null;

export const setSizeQuestion = (ask: AskAboutSize): (() => void) => {
    askAboutSize = ask;
    return () => {
        if (askAboutSize === ask) askAboutSize = null;
    };
};

export const approveSize = (input: object): void => {
    approved.add(input);
};

export const isSizeApproved = (input: object): boolean => approved.has(input);

export const passApproval = (from: object, to: object): void => {
    if (approved.has(from)) approved.add(to);
};

export const reportDamagedHistory = (): void => {
    void askAboutSize?.('damaged-history');
};

export const confirmLeavingHistory = async (): Promise<boolean | null> => (
    askAboutSize ? askAboutSize('unsaved-history') : null
);

export const openAnySize = async <Result>(
    input: object, open: (anySize: boolean) => Result | Promise<Result>, question?: SizeQuestion
): Promise<Result> => {
    if (approved.has(input)) return open(true);
    try {
        return await open(false);
    } catch (error) {
        if (!isTooLarge(error) || !askAboutSize) throw error;
        if (!(await askAboutSize(question ?? error.part))) throw Object.assign(error, {declined: true});
        approved.add(input);
        return open(true);
    }
};

export const confirmProjectSize = (input: unknown): Promise<void> | null => {
    if (!viewOf(input)) return null;
    return openAnySize(input as object, anySize => {
        if (!anySize) checkProjectSize(input);
    });
};
