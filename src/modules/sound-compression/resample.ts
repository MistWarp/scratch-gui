import {OPUS_SAMPLE_RATE} from './ogg-opus';
import type {SampleSource, WavFile} from './wav';

const ZERO_CROSSINGS = 32;
const PASSBAND = 0.96;
const KAISER_BETA = 9;
const MOST_PHASES = 1000;

const greatestCommonDivisor = (a: number, b: number): number => (b ? greatestCommonDivisor(b, a % b) : a);

const sineOfHalfTurns = (halfTurns: number): number => {
    let turns = halfTurns - (2 * Math.round(halfTurns / 2));
    if (turns > 0.5) turns = 1 - turns;
    if (turns < -0.5) turns = -1 - turns;
    const angle = turns * Math.PI;
    let term = angle;
    let sum = angle;
    for (let n = 1; n < 12; n++) {
        term *= -(angle * angle) / ((2 * n) * ((2 * n) + 1));
        sum += term;
    }
    return sum;
};

const besselI0 = (value: number): number => {
    let term = 1;
    let sum = 1;
    for (let n = 1; term > sum * 1e-14; n++) {
        term *= (value / (2 * n)) * (value / (2 * n));
        sum += term;
    }
    return sum;
};

const makeFilter = (phases: number, half: number, cutoff: number): Float64Array[] => {
    const scale = besselI0(KAISER_BETA);
    return Array.from({length: phases}, (_, phase) => {
        const taps = new Float64Array(half * 2);
        let total = 0;
        for (let tap = 0; tap < taps.length; tap++) {
            const distance = (phase / phases) - (tap - half + 1);
            const edge = distance / half;
            const position = 2 * cutoff * distance;
            const sinc = position === 0 ? 1 : sineOfHalfTurns(position) / (Math.PI * position);
            const gain = sinc * besselI0(KAISER_BETA * Math.sqrt(Math.max(0, 1 - (edge * edge)))) / scale;
            taps[tap] = gain;
            total += gain;
        }
        return taps.map(gain => gain / total);
    });
};

const ratio = (sampleRate: number): {up: number; down: number} => {
    const shared = greatestCommonDivisor(OPUS_SAMPLE_RATE, sampleRate);
    return {up: OPUS_SAMPLE_RATE / shared, down: sampleRate / shared};
};

export const canResample = (sampleRate: number): boolean => ratio(sampleRate).up <= MOST_PHASES;

export const toOpusRate = (wav: WavFile): SampleSource => {
    if (wav.sampleRate === OPUS_SAMPLE_RATE) return wav;
    const {up, down} = ratio(wav.sampleRate);
    const slowdown = Math.max(1, down / up);
    const half = Math.ceil(ZERO_CROSSINGS * slowdown);
    const filter = makeFilter(up, half, PASSBAND / (2 * slowdown));
    const frames = Math.round(wav.frames * up / down);
    return {
        channels: wav.channels,
        frames,
        read: (channel, start, output) => {
            const first = Math.floor(start * down / up) - half + 1;
            const input = new Float32Array(Math.ceil(output.length * down / up) + (half * 2) + 1);
            wav.read(channel, first, input);
            for (let i = 0; i < output.length; i++) {
                const position = (start + i) * down;
                const frame = Math.floor(position / up);
                const taps = filter[position - (frame * up)];
                let sum = 0;
                if (taps && start + i >= 0 && start + i < frames) {
                    const offset = frame - half + 1 - first;
                    for (let tap = 0; tap < taps.length; tap++) sum += (taps[tap] ?? 0) * (input[offset + tap] ?? 0);
                }
                output[i] = sum;
            }
        }
    };
};
