import {describe, expect, jest, test} from '@jest/globals';
import JSZip from '@turbowarp/jszip';
import {
    addOpusSupport,
    compressSounds,
    compressWav,
    decodeOggOpus,
    encodeOggOpus,
    encodeWav,
    hasOpusSounds,
    isOggOpus,
    isWorthCompressing,
    readOggOpus,
    readUncompressedWav,
    turnOpusIntoWav,
    withCompressedSounds,
    type CompressedSounds,
    type DecodedSound,
    type ProjectFiles
} from '../../../src/modules/sound-compression';

const LOOKAHEAD = 312;
const FRAME = 960;

const makeLibrary = (packetBytes = 100) => {
    const frames: Float32Array[] = [];
    const free = jest.fn();
    return {
        frames,
        free,
        loadLibrary: () => Promise.resolve({
            createEncoder: () => Promise.resolve({
                getLookahead: () => LOOKAHEAD,
                encodeFloat: (samples: Float32Array) => {
                    frames.push(samples);
                    return new Uint8Array(packetBytes).fill(frames.length);
                },
                free
            }),
            createDecoder: () => Promise.resolve({
                decodeFloat: (packet: Uint8Array) => new Float32Array(FRAME).fill(packet[0] ?? 0),
                free
            })
        })
    };
};

interface Page {
    flags: number;
    granule: number;
    packets: number[];
    body: Uint8Array;
}

const readPages = (bytes: Uint8Array): Page[] => {
    const pages: Page[] = [];
    let offset = 0;
    while (offset < bytes.byteLength) {
        const view = new DataView(bytes.buffer, bytes.byteOffset + offset);
        const segments = Array.from(bytes.subarray(offset + 27, offset + 27 + view.getUint8(26)));
        const packets: number[] = [];
        let packet = 0;
        for (const segment of segments) {
            packet += segment;
            if (segment < 255) {
                packets.push(packet);
                packet = 0;
            }
        }
        const start = offset + 27 + segments.length;
        const end = start + segments.reduce((total, segment) => total + segment, 0);
        pages.push({
            flags: view.getUint8(5),
            granule: Number(view.getBigUint64(6, true)),
            packets,
            body: bytes.subarray(start, end)
        });
        offset = end;
    }
    return pages;
};

const ramp = (length: number) => Float32Array.from({length}, (_, index) => (index + 1) / (length + 1));

const makeWav = (seconds: number, channels = 1) => encodeWav(
    Array.from({length: channels}, () => new Float32Array(Math.round(seconds * 48000))), 48000
);

describe('WAV files', () => {
    test('a written file reads back with its format and length', () => {
        const wav = encodeWav([ramp(24000), ramp(24000)], 48000);
        expect(readUncompressedWav(wav)).toEqual({channels: 2, sampleRate: 48000, seconds: 0.5});
    });

    test('samples are clamped and interleaved', () => {
        const wav = encodeWav([Float32Array.of(2, 0), Float32Array.of(-2, 0.5)], 48000);
        const view = new DataView(wav.buffer);
        expect([44, 46, 48, 50].map(offset => view.getInt16(offset, true))).toEqual([32767, -32768, 0, 16384]);
    });

    test('ADPCM and other files are not uncompressed WAV', () => {
        const adpcm = makeWav(0.1);
        new DataView(adpcm.buffer).setUint16(20, 17, true);
        expect(readUncompressedWav(adpcm)).toBeNull();
        expect(readUncompressedWav(new Uint8Array(200))).toBeNull();
        expect(readUncompressedWav(new Uint8Array(4))).toBeNull();
    });

    test('a data chunk that claims more than the file holds uses what is there', () => {
        const wav = makeWav(0.5);
        new DataView(wav.buffer).setUint32(40, 0xffffffff, true);
        expect(readUncompressedWav(wav)?.seconds).toBe(0.5);
    });
});

describe('Ogg Opus files', () => {
    test.each([1, 648, 649, 960, 48000, 100001])('%i samples need no trimming at the end', async length => {
        const {frames, free, loadLibrary} = makeLibrary();
        const samples = ramp(length);
        const [head, , ...audio] = readPages(await encodeOggOpus([samples], loadLibrary));
        const header = head?.body ?? new Uint8Array();
        const preSkip = new DataView(header.buffer, header.byteOffset).getUint16(10, true);
        const packets = audio.reduce((total, page) => total + page.packets.length, 0);

        expect(packets).toBe(frames.length);
        expect((packets * FRAME) - preSkip).toBe(length);
        expect(audio[audio.length - 1]?.granule).toBe(packets * FRAME);
        expect(audio[audio.length - 1]?.flags).toBe(4);
        expect(preSkip).toBeGreaterThanOrEqual(LOOKAHEAD);

        const input = frames.flatMap(frame => Array.from(frame));
        const start = preSkip - LOOKAHEAD;
        expect(input.slice(0, start).every(sample => sample === 0)).toBe(true);
        expect(input.slice(start, start + length)).toEqual(Array.from(samples));
        expect(free).toHaveBeenCalledTimes(1);
    });

    test('packets longer than one segment keep their length', async () => {
        for (const packetBytes of [254, 255, 256, 510, 1275]) {
            const {frames, loadLibrary} = makeLibrary(packetBytes);
            const [, , ...audio] = readPages(await encodeOggOpus([ramp(200000)], loadLibrary));
            const packets = audio.flatMap(page => page.packets);
            expect(packets).toEqual(frames.map(() => packetBytes));
        }
    });

    test('stereo samples are interleaved', async () => {
        const {frames, loadLibrary} = makeLibrary();
        const left = ramp(648);
        const right = left.map(sample => -sample);
        await encodeOggOpus([left, right], loadLibrary);
        expect(Array.from(frames[0]?.subarray(0, 4) ?? [])).toEqual([left[0], right[0], left[1], right[1]]);
    });

    test('an encoder that fails is freed', async () => {
        const free = jest.fn();
        const {loadLibrary} = makeLibrary();
        const library = await loadLibrary();
        const failing = () => Promise.resolve({
            ...library,
            createEncoder: () => Promise.resolve({
                getLookahead: () => LOOKAHEAD,
                encodeFloat: () => {
                    throw new Error('broken');
                },
                free
            })
        });
        await expect(encodeOggOpus([ramp(960)], failing)).rejects.toThrow('broken');
        expect(free).toHaveBeenCalledTimes(1);
    });

    test('a written file reads back with its packets and length', async () => {
        for (const packetBytes of [100, 255, 1275]) {
            const {frames, loadLibrary} = makeLibrary(packetBytes);
            const file = await encodeOggOpus([ramp(100001), ramp(100001)], loadLibrary);
            const {channels, packets, samples} = readOggOpus(file);
            expect(isOggOpus(file)).toBe(true);
            expect({channels, samples}).toEqual({channels: 2, samples: 100001});
            expect(packets.map(packet => packet.byteLength)).toEqual(frames.map(() => packetBytes));
        }
        expect(isOggOpus(makeWav(0.1))).toBe(false);
        expect(isOggOpus(new Uint8Array(3))).toBe(false);
    });

    test('decoding without the browser skips the padding at the start', async () => {
        const {free, loadLibrary} = makeLibrary();
        const file = await encodeOggOpus([ramp(1500)], loadLibrary);
        const {channels, sampleRate} = await decodeOggOpus(file, loadLibrary);
        const [samples = new Float32Array()] = channels;
        expect({length: samples.length, sampleRate}).toEqual({length: 1500, sampleRate: 48000});
        expect([samples[0], samples[539], samples[540], samples[1499]]).toEqual([1, 1, 2, 2]);
        expect(free).toHaveBeenCalledTimes(2);
    });
});

describe('playing Opus where the browser cannot', () => {
    const makeContext = (decodeAudioData: (data: ArrayBuffer) => Promise<unknown>) => ({
        decodeAudioData,
        createBuffer: (count: number, length: number, sampleRate: number) => {
            const channels = Array.from({length: count}, () => new Float32Array(length));
            return {length, sampleRate, getChannelData: (channel: number) => channels[channel]};
        }
    }) as unknown as BaseAudioContext;
    const decode = () => Promise.resolve({channels: [Float32Array.of(0.25, 0.5)], sampleRate: 48000});
    const opusFile = async () => (await encodeOggOpus([ramp(960)], makeLibrary().loadLibrary)).slice().buffer;

    test('decodes Opus itself when the browser refuses', async () => {
        const context = makeContext(() => Promise.reject(new Error('unsupported')));
        addOpusSupport(context, decode);
        const buffer = await context.decodeAudioData(await opusFile());
        expect(Array.from(buffer.getChannelData(0))).toEqual([0.25, 0.5]);
        expect(context.decodeAudioData.length).toBe(1);
    });

    test('leaves the browser to it when it can, and other files alone', async () => {
        const own = {};
        const able = makeContext(() => Promise.resolve(own));
        addOpusSupport(able, decode);
        await expect(able.decodeAudioData(await opusFile())).resolves.toBe(own);

        const unable = makeContext(() => Promise.reject(new Error('unsupported')));
        addOpusSupport(unable, decode);
        await expect(unable.decodeAudioData(makeWav(0.1).slice().buffer)).rejects.toThrow('unsupported');
    });
});

describe('compressing', () => {
    const decodeAs = (lengths: number[]) => {
        const remaining = lengths.slice();
        return (): Promise<DecodedSound> => Promise.resolve({
            channels: [new Float32Array(remaining.shift() ?? 0)],
            sampleRate: 48000
        });
    };

    test('returns a smaller file that plays for the same time', async () => {
        const {loadLibrary} = makeLibrary();
        const wav = makeWav(1);
        const {data, rate, sampleCount} = await compressWav(wav, {loadLibrary, decode: decodeAs([48000, 48000])});
        expect(data.byteLength).toBeLessThan(wav.byteLength);
        expect({rate, sampleCount}).toEqual({rate: 48000, sampleCount: 48000});
    });

    test('refuses a file this browser decodes to another length', async () => {
        const {loadLibrary} = makeLibrary();
        await expect(compressWav(makeWav(1), {loadLibrary, decode: decodeAs([48000, 47000])}))
            .rejects.toThrow('does not decode');
    });

    test('refuses a file that is not smaller', async () => {
        const {loadLibrary} = makeLibrary(1900);
        await expect(compressWav(makeWav(0.5), {loadLibrary, decode: decodeAs([24000, 24000])}))
            .rejects.toThrow('not smaller');
    });

    test('only large PCM sounds that shrink a lot are worth it', () => {
        expect(isWorthCompressing(makeWav(2))).toBe(true);
        expect(isWorthCompressing(makeWav(2, 2))).toBe(true);
        expect(isWorthCompressing(makeWav(1))).toBe(false);
        expect(isWorthCompressing(makeWav(2, 3))).toBe(false);
        expect(isWorthCompressing(encodeWav([new Float32Array(80000)], 8000))).toBe(false);
        expect(isWorthCompressing(new Uint8Array(200000))).toBe(false);
    });
});

describe('compressing the files of a saved project', () => {
    const song = `${'a'.repeat(32)}.wav`;
    const pop = `${'b'.repeat(32)}.wav`;
    const opusId = 'c'.repeat(32);
    const opus = Uint8Array.of(1, 2, 3);
    const soundEntry = (name: string, file: string) => ({
        name, assetId: file.slice(0, 32), dataFormat: 'wav', format: '', md5ext: file, rate: 44100, sampleCount: 88200
    });
    const makeFiles = (extra: object = {}): ProjectFiles => ({
        'project.json': new TextEncoder().encode(JSON.stringify({
            targets: [
                {name: 'Stage', sounds: [soundEntry('song', song)]},
                {name: 'Cat', sounds: [soundEntry('pop', pop), soundEntry('tune', song)]}
            ],
            ...extra
        })),
        [song]: makeWav(2),
        [pop]: makeWav(0.1)
    });
    const projectIn = (files: ProjectFiles) => JSON.parse(new TextDecoder().decode(files['project.json'])) as {
        targets: {sounds: object[]}[];
    };
    const setup = (missing: string[]) => {
        const compressed: CompressedSounds = new Map();
        const compress = jest.fn(() => Promise.resolve({data: opus, rate: 48000, sampleCount: 96000}));
        const findMissing = jest.fn(() => Promise.resolve(missing));
        const onError = jest.fn();
        return {compressed, compress, findMissing, onError, hash: () => opusId};
    };

    test('a large new sound is stored as Opus everywhere it is used, and the open project is left alone', async () => {
        const options = setup([song]);
        const files = makeFiles();
        const before = files['project.json'];
        const saved = await compressSounds(files, options);
        const entry = {assetId: opusId, dataFormat: 'ogg', md5ext: `${opusId}.ogg`, rate: 48000, sampleCount: 96000};

        expect(options.findMissing).toHaveBeenCalledWith([song]);
        expect(Object.keys(saved).sort()).toEqual([`${opusId}.ogg`, pop, 'project.json'].sort());
        expect(projectIn(saved).targets[0]?.sounds[0]).toMatchObject({name: 'song', ...entry});
        expect(projectIn(saved).targets[1]?.sounds).toEqual([
            soundEntry('pop', pop), {name: 'tune', format: '', ...entry}
        ]);
        expect(Object.keys(files).sort()).toEqual([song, pop, 'project.json'].sort());
        expect(files['project.json']).toBe(before);
    });

    test('later saves and history reuse the same file without asking again', async () => {
        const options = setup([song]);
        const first = await compressSounds(makeFiles(), options);
        const second = await compressSounds(makeFiles(), options);
        expect(second).toEqual(first);
        expect(withCompressedSounds(makeFiles(), options.compressed)).toEqual(first);
        expect(options.compress).toHaveBeenCalledTimes(1);
        expect(options.findMissing).toHaveBeenCalledTimes(1);
    });

    test('a sound the server already holds stays as it is', async () => {
        const options = setup([]);
        const files = makeFiles();
        await expect(compressSounds(files, options)).resolves.toBe(files);
        expect(options.compress).not.toHaveBeenCalled();
    });

    test('a sound that cannot be compressed is saved as WAV and not tried again', async () => {
        const options = setup([song]);
        options.compress.mockRejectedValue(new Error('broken'));
        const files = makeFiles();
        await expect(compressSounds(files, options)).resolves.toBe(files);
        await expect(compressSounds(files, options)).resolves.toBe(files);
        expect(options.compress).toHaveBeenCalledTimes(1);
        expect(options.onError).toHaveBeenCalledTimes(1);
    });

    test('a WAV that something else in the project names is kept beside the Opus file', async () => {
        const saved = await compressSounds(makeFiles({customAssets: [{md5ext: song}]}), setup([song]));
        expect(saved[song]).toBeDefined();
        expect(saved[`${opusId}.ogg`]).toBe(opus);
    });

    test('a large WAV that is not a sound is left alone', async () => {
        const options = setup([song]);
        const files = {'project.json': new TextEncoder().encode('{"targets":[]}'), [song]: makeWav(2)};
        await expect(compressSounds(files, options)).resolves.toBe(files);
        expect(options.findMissing).not.toHaveBeenCalled();
    });
});

describe('exporting a project file', () => {
    const hash = (bytes: Uint8Array) => String(bytes.byteLength).padStart(32, '0');
    const makeProject = async (sounds: object[], files: Record<string, Uint8Array>) => {
        const zip = new JSZip();
        zip.file('project.json', JSON.stringify({targets: [{name: 'Stage'}, {sounds}, {sounds}], meta: {semver: '3.0.0'}}));
        for (const [name, data] of Object.entries(files)) zip.file(name, data);
        return zip.generateAsync({type: 'blob', mimeType: 'application/x.scratch.sb3'});
    };

    const opusFile = () => encodeOggOpus([ramp(100)], makeLibrary().loadLibrary);

    test('turns Opus sounds into WAV and keeps everything else', async () => {
        const project = await makeProject([
            {name: 'music', assetId: 'aa', dataFormat: 'ogg', md5ext: 'aa.ogg', rate: 44100, sampleCount: 1},
            {name: 'pop', assetId: 'bb', dataFormat: 'mp3', md5ext: 'bb.mp3', rate: 48000, sampleCount: 5}
        ], {'aa.ogg': await opusFile(), 'bb.mp3': Uint8Array.of(2)});
        const decode = jest.fn(() => Promise.resolve({channels: [new Float32Array(100)], sampleRate: 48000}));
        const zip = await JSZip.loadAsync(await turnOpusIntoWav(project, {hash, decode}));
        const id = hash(new Uint8Array(244));
        const saved = JSON.parse(await zip.file('project.json')?.async('string') ?? '') as {
            targets: {sounds?: object[]}[];
        };

        expect(decode).toHaveBeenCalledTimes(1);
        expect(Object.keys(zip.files).sort()).toEqual([`${id}.wav`, 'bb.mp3', 'project.json']);
        expect(saved.targets[1]?.sounds).toEqual([
            {name: 'music', assetId: id, dataFormat: 'wav', md5ext: `${id}.wav`, rate: 48000, sampleCount: 100},
            {name: 'pop', assetId: 'bb', dataFormat: 'mp3', md5ext: 'bb.mp3', rate: 48000, sampleCount: 5}
        ]);
        expect(saved.targets[2]).toEqual(saved.targets[1]);
    });

    test('leaves Ogg Vorbis sounds alone', async () => {
        const project = await makeProject([{name: 'music', assetId: 'aa', dataFormat: 'ogg'}], {
            'aa.ogg': new TextEncoder().encode('OggS and then something that is not Opus')
        });
        await expect(turnOpusIntoWav(project, {hash})).resolves.toBe(project);
    });

    test('Opus sounds are found among the assets of a project', async () => {
        expect(hasOpusSounds([null, {data: null}, {data: makeWav(0.1)}])).toBe(false);
        expect(hasOpusSounds([{data: makeWav(0.1)}, {data: await opusFile()}])).toBe(true);
    });

    test('returns a project without Ogg sounds untouched', async () => {
        const project = await makeProject([], {'bb.mp3': Uint8Array.of(2)});
        await expect(turnOpusIntoWav(project, {hash})).resolves.toBe(project);
    });
});
