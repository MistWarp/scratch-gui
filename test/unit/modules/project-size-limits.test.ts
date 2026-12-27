import {afterEach, describe, expect, jest, test} from '@jest/globals';
import JSZip from '@turbowarp/jszip';
import {
    approveSize, checkEntrySizes, checkProjectSize, confirmProjectSize, isTooLarge, openAnySize, passApproval
} from '../../../src/modules/project-file';
import {reportDamagedHistory, setSizeQuestion, tooLarge} from '../../../src/modules/project-file/size-limits';

const makeZip = async (files: Record<string, string>, options = {}): Promise<Uint8Array> => {
    const zip = new JSZip();
    for (const [name, content] of Object.entries(files)) zip.file(name, content, {createFolders: false});
    return zip.generateAsync({type: 'uint8array', compression: 'DEFLATE', ...options});
};

const isRefused = (input: unknown, limits: Parameters<typeof checkProjectSize>[1]): boolean => {
    try {
        checkProjectSize(input, limits);
        return false;
    } catch (error) {
        if (!isTooLarge(error)) throw error;
        return true;
    }
};

const createRandom = (seed: number) => (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
};

const FILES = {'project.json': '{"targets":[]}', 'one.svg': 'a'.repeat(400), 'two.wav': 'b'.repeat(900)};
const STATED_BYTES = Object.values(FILES).reduce((total, content) => total + content.length, 0);

const stopAsking = jest.fn();
const answer = (reply: boolean) => {
    const ask = jest.fn(() => Promise.resolve(reply));
    stopAsking.mockImplementation(setSizeQuestion(ask));
    return ask;
};

afterEach(() => {
    stopAsking();
    stopAsking.mockReset();
});

describe('project size limits', () => {
    test('counts the files, names and bytes a zip lists', async () => {
        const zip = await makeZip(FILES);
        expect(isRefused(zip, {files: 3, bytes: STATED_BYTES})).toBe(false);
        expect(isRefused(zip, {files: 2})).toBe(true);
        expect(isRefused(zip, {bytes: STATED_BYTES - 1})).toBe(true);
        expect(isRefused(zip, {names: Object.keys(FILES).join('').length - 1})).toBe(true);
        expect(isRefused(zip, {json: 13})).toBe(true);
        expect(isRefused(zip, {json: 14})).toBe(false);
    });

    test('applies the json limit to every name that could be read as json', async () => {
        const zip = new JSZip();
        zip.file('project.json', '{"targets":[]}');
        const plain = Buffer.from(await zip.generateAsync({type: 'uint8array'})).toString('latin1');
        const names = ['PROJECT.JSON', 'project.jso.', 'project.js\xC1\xAE', 'project/.json', 'project.jsonx'];
        for (const name of names) {
            const renamed = Buffer.from(plain.replaceAll('project.json', name.padEnd(12, '\xAE').slice(0, 12)), 'latin1');
            expect(isRefused(new Uint8Array(renamed), {json: 13})).toBe(true);
        }
        expect(isRefused(await makeZip({'project.json/x/..': FILES['project.json']}), {json: 13})).toBe(true);
        expect(isRefused(await makeZip({'large.wav': 'b'.repeat(900)}), {json: 13})).toBe(false);
    });

    test('finds a file that is larger than the zip says', async () => {
        const zip = await makeZip(FILES);
        await expect(checkEntrySizes(zip)).resolves.toBeUndefined();
        const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
        for (let at = 0; at < zip.byteLength - 46; at++) {
            if (view.getUint32(at, true) !== 0x02014b50) continue;
            view.setUint32(at + 24, 1, true);
        }
        await expect(checkEntrySizes(zip)).rejects.toThrow('larger than it should be');
        await expect(checkEntrySizes(new Uint8Array(20))).resolves.toBeUndefined();
    });

    test('leaves a damaged file to the code that opens the project', async () => {
        const zip = await makeZip({'note.txt': 'some text that is long enough to be packed '.repeat(20)});
        zip.fill(0xff, 42, 46);
        const [file] = Object.values((await JSZip.loadAsync(zip)).files);
        await expect(file?.async('uint8array')).rejects.toThrow();
        await expect(checkEntrySizes(zip)).resolves.toBeUndefined();
    });

    test('reads an ArrayBuffer and a view into a larger buffer', async () => {
        const zip = await makeZip(FILES);
        const padded = new Uint8Array(zip.byteLength + 20);
        padded.set(zip, 10);
        expect(isRefused(zip.slice().buffer, {files: 2})).toBe(true);
        expect(isRefused(padded.subarray(10, 10 + zip.byteLength), {files: 2})).toBe(true);
    });

    test('counts files behind extra bytes at the start, as unzipping does', async () => {
        const zip = await makeZip(FILES);
        const shifted = new Uint8Array(zip.byteLength + 50);
        shifted.set(zip, 50);
        expect(Object.keys((await JSZip.loadAsync(shifted)).files)).toHaveLength(3);
        expect(isRefused(shifted, {files: 2})).toBe(true);
        expect(isRefused(shifted, {files: 3})).toBe(false);
    });

    test('leaves anything that is not a zip to the code that opens it', () => {
        for (const input of [new Uint8Array(0), new Uint8Array(500), '{"targets":[]}', null, {objName: 'Stage'}]) {
            expect(isRefused(input, {files: 0, bytes: 0})).toBe(false);
        }
    });

    test('never counts less than unzipping would, however the file list is damaged', async () => {
        const plain = await makeZip(FILES);
        const commented = await makeZip(FILES, {streamFiles: true, comment: 'PK\x05\x06'});
        const random = createRandom(7);
        let opened = 0;
        for (let round = 0; round < 1500; round++) {
            const zip = (round % 2 ? commented : plain).slice();
            const listStart = zip.byteLength - 260;
            for (let change = 0; change <= random() * 3; change++) {
                zip[listStart + Math.floor(random() * 260)] = Math.floor(random() * 256);
            }
            const entries = await JSZip.loadAsync(zip).then(({files}) => Object.values(files), () => null);
            if (!entries) continue;
            opened++;
            const sizes = entries.map(entry => (
                (entry as unknown as {_data: {uncompressedSize?: number}})._data.uncompressedSize ?? 0
            ));
            const bytes = sizes.reduce((total, size) => total + Math.max(0, size), 0);
            if (entries.length) expect(isRefused(zip, {files: entries.length - 1})).toBe(true);
            if (bytes) expect(isRefused(zip, {bytes: bytes - 1, json: Infinity})).toBe(true);
        }
        expect(opened).toBeGreaterThan(300);
    });
});

describe('asking about a large project', () => {
    const openLarge = (part: 'project' | 'history' = 'project') => jest.fn((anySize: boolean) => {
        if (!anySize) throw tooLarge(part);
        return 'opened';
    });

    test('refuses when nothing on the page can ask', async () => {
        await expect(openAnySize({}, openLarge())).rejects.toMatchObject({code: 'project_too_large'});
    });

    test('asks once for a file, however often it is opened', async () => {
        const ask = answer(true);
        const input = {};
        await expect(openAnySize(input, openLarge())).resolves.toBe('opened');
        await expect(openAnySize(input, openLarge('history'))).resolves.toBe('opened');
        expect(ask.mock.calls).toEqual([['project']]);
    });

    test('marks the refusal as declined and asks again next time', async () => {
        const ask = answer(false);
        const input = {};
        await expect(openAnySize(input, openLarge('history'))).rejects.toMatchObject({declined: true});
        await expect(openAnySize(input, openLarge('history'))).rejects.toMatchObject({declined: true});
        expect(ask.mock.calls).toEqual([['history'], ['history']]);
    });

    test('an approval passes on to what was made from the file, and only from that file', async () => {
        const ask = answer(true);
        const [input, made, other] = [{}, {}, {}];
        passApproval(input, made);
        await openAnySize(made, openLarge());
        expect(ask).toHaveBeenCalledTimes(1);
        passApproval(made, other);
        await openAnySize(other, openLarge());
        expect(ask).toHaveBeenCalledTimes(1);
    });

    test('passes other errors on without asking', async () => {
        const ask = answer(true);
        await expect(openAnySize({}, () => Promise.reject(new Error('damaged')))).rejects.toThrow('damaged');
        expect(ask).not.toHaveBeenCalled();
    });

    test('does not ask about an ordinary or an approved project', async () => {
        const ask = answer(false);
        const zip = await makeZip(FILES);
        await confirmProjectSize(zip);
        expect(confirmProjectSize('{}')).toBeNull();
        const approved = {};
        approveSize(approved);
        await expect(openAnySize(approved, openLarge())).resolves.toBe('opened');
        expect(ask).not.toHaveBeenCalled();
    });

    test('says that a damaged history was left out', () => {
        const ask = answer(true);
        reportDamagedHistory();
        expect(ask).toHaveBeenCalledWith('damaged-history');
    });
});
