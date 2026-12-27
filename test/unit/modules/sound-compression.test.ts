import {describe, expect, jest, test} from '@jest/globals';
import JSZip from '@turbowarp/jszip';
import {
    addOpusSupport,
    compressSounds,
    compressWav,
    decodeOggOpus,
    encodeOggOpus,
    hasOpusSounds,
    isOggOpus,
    isWorthCompressing,
    readOggOpus,
    openWav,
    opusToWav,
    readKeptOpus,
    readSourceId,
    rememberOpus,
    toOpusRate,
    turnOpusIntoWav,
    withCompressedSounds,
    type CompressedSounds,
    type ProjectFiles,
    type SampleSource
} from '../../../src/modules/sound-compression';
import {encodeWav} from '../../helpers/wav';

const LOOKAHEAD = 312;
const FRAME = 960;
const SOURCE = 'd'.repeat(32);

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

const from = (...channels: Float32Array[]): SampleSource => ({
    channels: channels.length,
    frames: channels[0]?.length ?? 0,
    read: (channel, start, output) => {
        for (let i = 0; i < output.length; i++) output[i] = channels[channel]?.[start + i] ?? 0;
    }
});

const readAll = (source: SampleSource, channel = 0, step = FRAME) => {
    const samples = new Float32Array(source.frames);
    for (let start = 0; start < source.frames; start += step) {
        source.read(channel, start, samples.subarray(start, start + step));
    }
    return samples;
};

const tone = (frequency: number, sampleRate: number, length: number) => Float32Array.from(
    {length}, (_, index) => 0.5 * Math.sin(2 * Math.PI * frequency * index / sampleRate)
);

const makeWav = (seconds: number, channels = 1) => encodeWav(
    Array.from({length: channels}, () => new Float32Array(Math.round(seconds * 48000))), 48000
);

describe('WAV files', () => {
    test.each([
        {bits: 8, float: false, tolerance: 1 / 128},
        {bits: 16, float: false, tolerance: 1 / 32768},
        {bits: 24, float: false, tolerance: 1e-6},
        {bits: 32, float: false, tolerance: 1e-7},
        {bits: 32, float: true, tolerance: 0},
        {bits: 64, float: true, tolerance: 0}
    ] as const)('$bits bit samples are read (float: $float)', ({bits, float, tolerance}) => {
        const left = tone(440, 48000, 500);
        const right = left.map(sample => -sample);
        const wav = openWav(encodeWav([left, right], 48000, {bits, float}));
        expect(wav).toMatchObject({channels: 2, sampleRate: 48000, frames: 500});
        if (!wav) return;
        [left, right].forEach((expected, channel) => {
            const errors = readAll(wav, channel).map((sample, index) => Math.abs(sample - (expected[index] ?? 0)));
            expect(Math.max(...errors)).toBeLessThanOrEqual(tolerance);
        });
    });

    test('reading outside the sound gives silence', () => {
        const output = new Float32Array(4).fill(9);
        openWav(encodeWav([Float32Array.of(0.5, 0.25)], 48000))?.read(0, -1, output);
        expect(Array.from(output)).toEqual([0, 0.5, 0.25, 0]);
    });

    test('ADPCM and other files are not uncompressed WAV', () => {
        const adpcm = makeWav(0.1);
        new DataView(adpcm.buffer).setUint16(20, 17, true);
        expect(openWav(adpcm)).toBeNull();
        expect(openWav(new Uint8Array(200))).toBeNull();
        expect(openWav(new Uint8Array(4))).toBeNull();
    });

    test('a header that claims no sound, or far less than the file holds, is not trusted', () => {
        for (const length of [0, 1000]) {
            const wav = makeWav(2);
            new DataView(wav.buffer).setUint32(40, length, true);
            expect(isWorthCompressing(wav)).toBe(false);
        }
        expect(openWav(encodeWav([new Float32Array(0)], 48000))).toBeNull();
    });

    test('a data chunk that claims more than the file holds uses what is there', () => {
        const wav = makeWav(0.5);
        new DataView(wav.buffer).setUint32(40, 0xffffffff, true);
        expect(openWav(wav)?.frames).toBe(24000);
    });
});

describe('resampling to the rate of Opus', () => {
    const resample = (samples: Float32Array, sampleRate: number) => {
        const wav = openWav(encodeWav([samples], sampleRate, {bits: 32, float: true}));
        if (!wav) throw new Error('unreadable');
        return toOpusRate(wav);
    };

    const rates = [8000, 11025, 16000, 22050, 32000, 44100, 88200, 96000];
    test.each(rates)('a %i Hz tone keeps its pitch, level and length', rate => {
        const source = resample(tone(1000, rate, rate / 5), rate);
        const samples = readAll(source);
        const expected = tone(1000, 48000, 9600);
        expect(source.frames).toBe(9600);
        const errors = Array.from(samples, (sample, index) => Math.abs(sample - (expected[index] ?? 0)));
        expect(Math.max(...errors.slice(480, -480))).toBeLessThan(0.0005);
    });

    test('sounds too high for the new rate are removed instead of folded back', () => {
        const samples = readAll(resample(tone(30000, 96000, 19200), 96000)).subarray(480, -480);
        expect(Math.max(...samples.map(Math.abs))).toBeLessThan(0.0005);
    });

    test('the result does not depend on how it is read', () => {
        const source = resample(ramp(4410), 44100);
        expect(readAll(source, 0, 7)).toEqual(readAll(source, 0, FRAME));
    });
});

describe('Ogg Opus files', () => {
    test('a length longer than the sound is not believed', async () => {
        const {loadLibrary} = makeLibrary();
        const file = await encodeOggOpus(from(ramp(960)), SOURCE, loadLibrary);
        const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
        let last = 0;
        for (let offset = 0; offset + 4 < file.byteLength; offset++) {
            if (view.getUint32(offset) === 0x4f676753) last = offset;
        }
        view.setBigInt64(last + 6, 10000000000n, true);
        const {samples, packets} = readOggOpus(file);
        expect(samples).toBe(packets.length * 5760);
    });

    test('empty packets do not count as sound', async () => {
        const {loadLibrary} = makeLibrary();
        const file = await encodeOggOpus(from(ramp(960)), SOURCE, loadLibrary);
        const empty = new Uint8Array(27 + 255);
        empty.set([0x4f, 0x67, 0x67, 0x53]);
        new DataView(empty.buffer).setBigInt64(6, 10000000000n, true);
        empty[26] = 255;
        const joined = new Uint8Array(file.byteLength + empty.byteLength);
        joined.set(file);
        joined.set(empty, file.byteLength);
        expect(readOggOpus(joined).packets).toHaveLength(readOggOpus(file).packets.length);
    });

    test.each([1, 648, 649, 960, 48000, 100001])('%i samples need no trimming at the end', async length => {
        const {frames, free, loadLibrary} = makeLibrary();
        const samples = ramp(length);
        const [head, , ...audio] = readPages(await encodeOggOpus(from(samples), SOURCE, loadLibrary));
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
            const [, , ...audio] = readPages(await encodeOggOpus(from(ramp(200000)), SOURCE, loadLibrary));
            const packets = audio.flatMap(page => page.packets);
            expect(packets).toEqual(frames.map(() => packetBytes));
        }
    });

    test('stereo samples are interleaved', async () => {
        const {frames, loadLibrary} = makeLibrary();
        const left = ramp(648);
        const right = left.map(sample => -sample);
        await encodeOggOpus(from(left, right), SOURCE, loadLibrary);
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
        await expect(encodeOggOpus(from(ramp(960)), SOURCE, failing)).rejects.toThrow('broken');
        expect(free).toHaveBeenCalledTimes(1);
    });

    test('a written file reads back with its packets and length', async () => {
        for (const packetBytes of [100, 255, 1275]) {
            const {frames, loadLibrary} = makeLibrary(packetBytes);
            const file = await encodeOggOpus(from(ramp(100001), ramp(100001)), SOURCE, loadLibrary);
            const {channels, packets, samples} = readOggOpus(file);
            expect(isOggOpus(file)).toBe(true);
            expect({channels, samples}).toEqual({channels: 2, samples: 100001});
            expect(packets.map(packet => packet.byteLength)).toEqual(frames.map(() => packetBytes));
        }
        const tagged = await encodeOggOpus(from(ramp(10)), SOURCE, makeLibrary().loadLibrary);
        expect(readSourceId(tagged)).toBe(SOURCE);
        expect(readSourceId(makeWav(0.1))).toBeNull();
        expect(isOggOpus(makeWav(0.1))).toBe(false);
        expect(isOggOpus(new Uint8Array(3))).toBe(false);
    });

    test('decoding without the browser skips the padding at the start', async () => {
        const {free, loadLibrary} = makeLibrary();
        const file = await encodeOggOpus(from(ramp(1500)), SOURCE, loadLibrary);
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
    const opusFile = async () => {
        const file = await encodeOggOpus(from(ramp(960)), SOURCE, makeLibrary().loadLibrary);
        return file.slice().buffer;
    };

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

    test('callers that pass callbacks are told too', async () => {
        const context = makeContext(() => Promise.reject(new Error('unsupported')));
        addOpusSupport(context, decode);
        const decoded = jest.fn();
        const failed = jest.fn();
        const buffer = await context.decodeAudioData(await opusFile(), decoded, failed);
        expect(decoded).toHaveBeenCalledWith(buffer);
        await expect(context.decodeAudioData(new ArrayBuffer(8), decoded, failed)).rejects.toThrow('unsupported');
        expect(failed).toHaveBeenCalledTimes(1);
        expect(decoded).toHaveBeenCalledTimes(1);
    });
});

describe('compressing', () => {
    test('returns a smaller file that plays for the same time and names its source', async () => {
        const {loadLibrary} = makeLibrary();
        const wav = encodeWav([new Float32Array(44100)], 44100);
        const {data, rate, sampleCount} = await compressWav(wav, SOURCE, loadLibrary);
        expect(data.byteLength).toBeLessThan(wav.byteLength);
        expect({rate, sampleCount}).toEqual({rate: 48000, sampleCount: 48000});
        expect(readOggOpus(data).samples).toBe(48000);
        expect(readSourceId(data)).toBe(SOURCE);
    });

    test('refuses a file that is not smaller, and one that is not WAV', async () => {
        const {loadLibrary} = makeLibrary(1900);
        await expect(compressWav(makeWav(0.5), SOURCE, loadLibrary)).rejects.toThrow('not smaller');
        await expect(compressWav(new Uint8Array(500), SOURCE, loadLibrary)).rejects.toThrow('not an uncompressed WAV');
    });

    test('only large PCM sounds that shrink a lot are worth it', () => {
        expect(isWorthCompressing(makeWav(2))).toBe(true);
        expect(isWorthCompressing(makeWav(2, 2))).toBe(true);
        expect(isWorthCompressing(makeWav(1))).toBe(false);
        expect(isWorthCompressing(makeWav(2, 3))).toBe(false);
        expect(isWorthCompressing(encodeWav([new Float32Array(80000)], 8000))).toBe(false);
        expect(isWorthCompressing(encodeWav([new Float32Array(96000)], 47999))).toBe(false);
        expect(isWorthCompressing(new Uint8Array(200000))).toBe(false);
    });
});

describe('turning Opus back into WAV', () => {
    const convert = async (samples: Float32Array[]) => {
        const {loadLibrary} = makeLibrary();
        const opus = await encodeOggOpus(from(...samples), SOURCE, loadLibrary);
        const {data} = await opusToWav(opus, loadLibrary);
        return {opus, wav: data};
    };

    test('the WAV has the same length and brings the Opus file back unchanged', async () => {
        for (const length of [1500, 1501]) {
            const {opus, wav} = await convert([ramp(length)]);
            expect(openWav(wav)).toMatchObject({channels: 1, sampleRate: 48000, frames: length});
            expect(new DataView(wav.buffer).getUint32(4, true)).toBe(wav.byteLength - 8);
            expect(readKeptOpus(wav)).toEqual(opus);
        }
    });

    test('an edited WAV no longer counts as the Opus file', async () => {
        const {wav} = await convert([ramp(1500)]);
        wav[50] = (wav[50] ?? 0) ^ 1;
        expect(readKeptOpus(wav)).toBeNull();
        expect(readKeptOpus(makeWav(0.1))).toBeNull();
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

    test('a failed check keeps the sounds that are already compressed', async () => {
        const options = setup([song]);
        const first = await compressSounds(makeFiles(), options);
        const other = `${'e'.repeat(32)}.wav`;
        options.findMissing.mockRejectedValue(new Error('offline'));
        const files = makeFiles();
        files['project.json'] = new TextEncoder().encode(JSON.stringify({
            targets: [{sounds: [soundEntry('song', song), soundEntry('other', other)]}]
        }));
        const second = await compressSounds({...files, [other]: makeWav(2)}, options);
        expect(Object.keys(second)).toEqual(expect.arrayContaining([other, `${opusId}.ogg`]));
        expect(second[song]).toBeUndefined();
        expect(second[`${opusId}.ogg`]).toBe(first[`${opusId}.ogg`]);
        expect(options.onError).toHaveBeenCalledTimes(1);
        expect(options.compressed.has(other)).toBe(false);
    });

    test('an Opus file from before is used without asking or compressing', async () => {
        const options = setup([song]);
        const known = await encodeOggOpus(from(ramp(1500)), SOURCE, makeLibrary().loadLibrary);
        rememberOpus(options.compressed, song, known, () => opusId);
        const saved = await compressSounds(makeFiles(), options);
        expect(saved[`${opusId}.ogg`]).toBe(known);
        expect(projectIn(saved).targets[0]?.sounds[0]).toMatchObject({rate: 48000, sampleCount: 1500});
        expect(options.compress).not.toHaveBeenCalled();
        expect(options.findMissing).not.toHaveBeenCalled();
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

    const opusFile = () => encodeOggOpus(from(ramp(100)), SOURCE, makeLibrary().loadLibrary);

    test('turns Opus sounds into WAV and keeps everything else', async () => {
        const project = await makeProject([
            {name: 'music', assetId: 'aa', dataFormat: 'ogg', md5ext: 'aa.ogg', rate: 44100, sampleCount: 1},
            {name: 'pop', assetId: 'bb', dataFormat: 'mp3', md5ext: 'bb.mp3', rate: 48000, sampleCount: 5}
        ], {'aa.ogg': await opusFile(), 'bb.mp3': Uint8Array.of(2)});
        const convert = jest.fn(() => Promise.resolve({data: new Uint8Array(244), rate: 48000, sampleCount: 100}));
        const zip = await JSZip.loadAsync(await turnOpusIntoWav(project, {hash, convert}));
        const id = hash(new Uint8Array(244));
        const saved = JSON.parse(await zip.file('project.json')?.async('string') ?? '') as {
            targets: {sounds?: object[]}[];
        };

        expect(convert).toHaveBeenCalledTimes(1);
        expect(Object.keys(zip.files).sort()).toEqual([`${id}.wav`, 'bb.mp3', 'project.json']);
        expect(saved.targets[1]?.sounds).toEqual([
            {name: 'music', assetId: id, dataFormat: 'wav', md5ext: `${id}.wav`, rate: 48000, sampleCount: 100},
            {name: 'pop', assetId: 'bb', dataFormat: 'mp3', md5ext: 'bb.mp3', rate: 48000, sampleCount: 5}
        ]);
        expect(saved.targets[2]).toEqual(saved.targets[1]);
    });

    test('a sprite file is converted as well', async () => {
        const zip = new JSZip();
        zip.file('sprite.json', JSON.stringify({name: 'Cat', sounds: [{name: 'm', assetId: 'aa', dataFormat: 'ogg'}]}));
        zip.file('aa.ogg', await opusFile());
        const sprite = await zip.generateAsync({type: 'blob', mimeType: 'application/x.scratch.sprite3'});
        const convert = () => Promise.resolve({data: new Uint8Array(244), rate: 48000, sampleCount: 100});
        const portable = await turnOpusIntoWav(sprite, {hash, convert});
        const saved = await JSZip.loadAsync(portable);
        expect(portable.type).toBe('application/x.scratch.sprite3');
        expect(Object.keys(saved.files).sort()).toEqual([`${hash(new Uint8Array(244))}.wav`, 'sprite.json']);
    });

    test('a sound too large for a WAV stays as it is and the others are converted', async () => {
        const pages = Array.from({length: 460}, () => {
            const page = new Uint8Array(27 + 255 + 255);
            page.set([0x4f, 0x67, 0x67, 0x53]);
            new DataView(page.buffer).setBigInt64(6, 10000000000n, true);
            page[26] = 255;
            return page.fill(1, 27);
        });
        const small = await opusFile();
        const huge = Uint8Array.from([small, ...pages, ...pages].flatMap(part => Array.from(part)));
        const project = await makeProject([
            {name: 'huge', assetId: 'aa', dataFormat: 'ogg'}, {name: 'small', assetId: 'bb', dataFormat: 'ogg'}
        ], {'aa.ogg': huge, 'bb.ogg': small});
        const convert = jest.fn(() => Promise.resolve({data: new Uint8Array(244), rate: 48000, sampleCount: 100}));
        const onSkipped = jest.fn();
        const zip = await JSZip.loadAsync(await turnOpusIntoWav(project, {hash, convert, onSkipped}));
        expect(convert).toHaveBeenCalledTimes(1);
        expect(onSkipped).toHaveBeenCalledTimes(1);
        expect(Object.keys(zip.files)).toContain('aa.ogg');
        expect(Object.keys(zip.files)).not.toContain('bb.ogg');
    });

    test('a sound longer than an hour can still be read', async () => {
        const {loadLibrary} = makeLibrary();
        const file = await encodeOggOpus({...from(ramp(100))}, SOURCE, loadLibrary);
        const page = new Uint8Array(27 + 255 + 255);
        page.set([0x4f, 0x67, 0x67, 0x53]);
        new DataView(page.buffer).setBigInt64(6, 10000000000n, true);
        page[26] = 255;
        page.fill(1, 27);
        const bytes = new Uint8Array(file.byteLength + (page.byteLength * 130));
        bytes.set(file);
        for (let index = 0; index < 130; index++) bytes.set(page, file.byteLength + (index * page.byteLength));
        expect(readOggOpus(bytes).samples).toBeGreaterThan(48000 * 3600);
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
