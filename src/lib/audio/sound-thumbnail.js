import {computePeaks} from './sound-data.js';

const WIDTH = 52;
const HEIGHT = 32;
const COLUMNS = 26;

const cache = new WeakMap();

const absolutePeak = (samples, {min, max}) => {
    let peak = Math.abs(samples[samples.length - 1]) || 0;
    for (let x = 0; x < COLUMNS; x++) {
        peak = Math.max(peak, Math.abs(min[x]), Math.abs(max[x]));
    }
    return peak;
};

const lanePath = ({min, max}, top, height, scale) => {
    const middle = top + (height / 2);
    const half = (height / 2) - 1;
    const step = WIDTH / COLUMNS;
    let path = '';
    for (let x = 0; x < COLUMNS; x++) {
        const hi = Math.min(1, max[x] * scale);
        const lo = Math.max(-1, min[x] * scale);
        const y = middle - (hi * half);
        const barHeight = Math.max(1, (hi - lo) * half);
        path += `M${(x * step).toFixed(1)} ${y.toFixed(1)}h${(step - 0.6).toFixed(1)}v${barHeight.toFixed(1)}` +
            `h-${(step - 0.6).toFixed(1)}z`;
    }
    return path;
};

const buildThumbnail = (buffer, color) => {
    const channelCount = Math.min(2, buffer.numberOfChannels);
    const lanes = [];
    let peak = 0;
    for (let c = 0; c < channelCount; c++) {
        const samples = buffer.getChannelData(c);
        const lane = computePeaks(samples, 0, samples.length, COLUMNS);
        lanes.push(lane);
        peak = Math.max(peak, absolutePeak(samples, lane));
    }
    const scale = peak > 0 ? 1 / peak : 1;
    const laneHeight = HEIGHT / channelCount;
    const path = lanes.map((lane, c) => lanePath(lane, c * laneHeight, laneHeight, scale)).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" ` +
        `viewBox="0 0 ${WIDTH} ${HEIGHT}"><path fill="${color}" d="${path}"/></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const soundThumbnail = (key, buffer, color) => {
    if (!buffer || !buffer.numberOfChannels || typeof buffer.getChannelData !== 'function') return null;
    const cacheKey = `${key}:${color}`;
    let urls = cache.get(buffer);
    if (!urls) {
        urls = new Map();
        cache.set(buffer, urls);
    }
    let url = urls.get(cacheKey);
    if (!url) {
        url = buildThumbnail(buffer, color);
        urls.set(cacheKey, url);
    }
    return url;
};

export default soundThumbnail;
