import WavEncoder from 'wav-encoder';
import {
    encodeClip,
    computeRMS,
    computeChunkedRMS,
    encodeAndAddSoundToVM,
    downsampleIfNeeded,
    dropEveryOtherSample
} from '../../../src/lib/audio/audio-util';

describe('encodeAndAddSoundToVM', () => {
    test('returns the add promise and preserves the requested target', async () => {
        const callback = jest.fn();
        const vm = {
            addSound: jest.fn(() => Promise.resolve()),
            runtime: {
                storage: {
                    AssetType: {Sound: 'sound'},
                    DataFormat: {WAV: 'wav'},
                    createAsset: () => ({assetId: 'encoded'})
                }
            }
        };

        const result = await encodeAndAddSoundToVM(
            vm,
            new Float32Array([0]),
            44100,
            'Copy',
            callback,
            'sprite-a'
        );

        expect(vm.addSound).toHaveBeenCalledWith(expect.objectContaining({name: 'Copy'}), 'sprite-a');
        expect(callback).toHaveBeenCalledTimes(1);
        expect(result.name).toBe('Copy');
    });
});

describe('computeRMS', () => {
    test('returns 0 when given no samples', () => {
        expect(computeRMS([])).toEqual(0);
    });
    test('returns the RMS scaled by the given unity value and square rooted', () => {
        const unity = 0.5;
        const samples = [3, 2, 1];
        expect(computeRMS(samples, unity)).toEqual(
            Math.sqrt(Math.sqrt(((3 * 3) + (2 * 2) + (1 * 1)) / 3) / 0.5)
        );
    });
    test('uses a default unity value of 0.55', () => {
        const samples = [1, 1, 1];
        // raw rms is 1, scaled to (1 / 0.55) and square rooted
        expect(computeRMS(samples)).toEqual(Math.sqrt(1 / 0.55));
    });
});


describe('computeChunkedRMS', () => {
    test('computes the rms for each chunk based on chunk size', () => {
        const samples = [2, 1, 3, 2, 5];
        const chunkedLevels = computeChunkedRMS(samples, 2);
        // chunked to [2, 0], [3, 0], [5]
        // rms scaled with default unity of 0.55
        expect(chunkedLevels.length).toEqual(3);
        expect(chunkedLevels).toEqual([
            Math.sqrt(Math.sqrt(((2 * 2) + (1 * 1)) / 2) / 0.55),
            Math.sqrt(Math.sqrt(((3 * 3) + (2 * 2)) / 2) / 0.55),
            Math.sqrt(Math.sqrt((5 * 5) / 1) / 0.55)
        ]);
    });
    test('chunk size larger than sample size creates single chunk', () => {
        const samples = [1, 1, 1];
        const chunkedLevels = computeChunkedRMS(samples, 7);
        // chunked to [1, 1, 1]
        // rms scaled with default unity of 0.55
        expect(chunkedLevels.length).toEqual(1);
        expect(chunkedLevels).toEqual([Math.sqrt(1 / 0.55)]);
    });
    test('chunk size as multiple is handled correctly', () => {
        const samples = [1, 1, 1, 1, 1, 1];
        const chunkedLevels = computeChunkedRMS(samples, 3);
        // chunked to [1, 1, 1], [1, 1, 1]
        // rms scaled with default unity of 0.55
        expect(chunkedLevels.length).toEqual(2);
        expect(chunkedLevels).toEqual([Math.sqrt(1 / 0.55), Math.sqrt(1 / 0.55)]);
    });
});

describe('downsampleIfNeeded', () => {
    const samples = {length: 1};
    const sampleRate = 44100;
    test('returns given data when no downsampling needed', async () => {
        samples.length = 1;
        const res = await downsampleIfNeeded({samples, sampleRate}, null);
        expect(res.samples).toEqual(samples);
        expect(res.sampleRate).toEqual(sampleRate);
    });
    test('downsamples to 22050 if that puts it under the limit', async () => {
        samples.length = 44100 * 3 * 60;
        const resampler = jest.fn(() => 'TEST');
        const res = await downsampleIfNeeded({samples, sampleRate}, resampler);
        expect(resampler).toHaveBeenCalledWith({samples, sampleRate}, 22050);
        expect(res).toEqual('TEST');
    });
});

describe('dropEveryOtherSample', () => {
    const buffer = {
        samples: [1, 0, 2, 0, 3, 0],
        sampleRate: 2
    };
    test('result is half the length', () => {
        const {samples} = dropEveryOtherSample(buffer);
        expect(samples.length).toEqual(Math.floor(buffer.samples.length / 2));
    });
    test('result contains only even-index items', () => {
        const {samples} = dropEveryOtherSample(buffer);
        expect(samples).toEqual(new Float32Array([1, 2, 3]));
    });
    test('result sampleRate is given sampleRate / 2', () => {
        const {sampleRate} = dropEveryOtherSample(buffer);
        expect(sampleRate).toEqual(buffer.sampleRate / 2);
    });
});

describe('encodeClip', () => {
    const awkward = [0, -0, 1, -1, 1.5, -1.5, NaN, Infinity, -Infinity, 0.5 / 32767, -0.5 / 32768, 1e-9];
    const channel = seed => Float32Array.from({length: 2000}, (_, i) => (
        i < awkward.length ? awkward[i] : Math.sin((i + seed) * 0.37) * 1.2
    ));

    test.each([
        [1, 44100],
        [2, 22050],
        [2, 11025.5]
    ])('writes the same bytes as wav-encoder for %i channels at %d Hz', async (count, sampleRate) => {
        const channels = Array.from({length: count}, (_, c) => channel(c * 100));
        const expected = await WavEncoder.encode({sampleRate, channelData: channels});
        const actual = await encodeClip({sampleRate, channels});
        expect(Buffer.from(actual).equals(Buffer.from(new Uint8Array(expected)))).toBe(true);
    });
});
