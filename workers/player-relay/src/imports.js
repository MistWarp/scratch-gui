import {IMPORT_PATH, IMPORT_REFUSALS, isScratchId} from '../../../src/modules/scratch-import/protocol';
import {dayOf} from './ledger.js';

const SCRATCH_API = 'https://api.scratch.mit.edu/projects/';
export const IMPORT_AGENT = 'MistWarpImport/1.0 (+https://mistwarp.org)';
const TIMEOUT_MS = 8000;
const MAX_BYTES = 256 * 1024;
const MAX_TITLE = 200;
const TOKEN = /^\d{10}_[\w-]{1,200}$/;
const CACHE_SECONDS = 60;
const TOKEN_MARGIN_SECONDS = 30;
const LONGEST_WAIT_MS = 5000;
const MAX_WAITING_PER_ADDRESS = 3;
const MAX_UNANSWERED = 5;
const PAUSE_SECONDS = 600;
const LONGEST_PAUSE_SECONDS = 24 * 60 * 60;
const REFUSED_BY_SCRATCH = new Set([401, 403, 429]);

export class ImportAllowance {
    constructor (store, limits) {
        this.store = store;
        this.limits = limits;
        this.day = null;
        this.total = 0;
        this.addresses = new Map();
        this.nextSlot = 0;
    }

    open (day) {
        if (this.day === day) return;
        this.day = day;
        this.total = this.store.read(day);
        this.addresses.clear();
    }

    isPaused (now) {
        return this.store.pausedUntil() > now;
    }

    take ({now, address}) {
        this.open(dayOf(now));
        if (this.isPaused(now)) return {refusal: 'scratch'};
        if (this.total >= this.limits.perDay) return {refusal: 'spent'};
        const used = this.addresses.get(address) || 0;
        const wait = Math.max(0, this.nextSlot - now);
        if (used >= this.limits.perAddress || wait > LONGEST_WAIT_MS) return {refusal: 'busy'};
        this.nextSlot = now + wait + Math.ceil(1000 / this.limits.perSecond);
        this.addresses.set(address, used + 1);
        this.total++;
        this.store.write(this.day, this.total);
        return {wait};
    }

    pause ({now, seconds}) {
        this.store.pauseUntil(Math.max(this.store.pausedUntil(), now + (seconds * 1000)));
    }
}

const pauseSeconds = response => {
    const asked = Number(response.headers.get('retry-after'));
    return Math.min(LONGEST_PAUSE_SECONDS, Math.max(PAUSE_SECONDS, Number.isFinite(asked) ? asked : 0));
};

const readLimited = async response => {
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
            await reader.cancel();
            throw new Error('too large');
        }
        chunks.push(value);
    }
    return new Blob(chunks).text();
};

export const askScratch = async (id, onRefused) => {
    const response = await fetch(`${SCRATCH_API}${id}`, {
        headers: {'accept': 'application/json', 'user-agent': IMPORT_AGENT},
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (response.status !== 200) {
        await response.body?.cancel();
        if (response.status === 404) return {refusal: 'missing'};
        if (REFUSED_BY_SCRATCH.has(response.status)) onRefused(pauseSeconds(response));
        return {refusal: 'scratch'};
    }
    const project = JSON.parse(await readLimited(response));
    if (!project || !TOKEN.test(project.project_token)) return {refusal: 'missing'};
    const title = typeof project.title === 'string' ? project.title.slice(0, MAX_TITLE) : '';
    return {title, token: project.project_token};
};

const secondsToKeep = (found, now) => {
    if (found.refusal) return found.refusal === 'missing' ? CACHE_SECONDS : 0;
    const left = Number(found.token.split('_')[0]) - Math.floor(now / 1000) - TOKEN_MARGIN_SECONDS;
    return Math.min(CACHE_SECONDS, left);
};

const allowsOrigin = (origin, allowed) => allowed.split(',').some(entry => (
    entry.startsWith('*.') ?
        /^https:\/\/[a-z0-9-]+\./.test(origin) && origin.replace(/^https:\/\/[a-z0-9-]+\./, '') === entry.slice(2) :
        origin === entry
));

const pause = milliseconds => new Promise(resolve => {
    setTimeout(resolve, milliseconds);
});

export class ImportDesk {
    constructor (allowance, {wait = pause, clock = Date.now} = {}) {
        this.allowance = allowance;
        this.wait = wait;
        this.clock = clock;
        this.asked = new Map();
        this.waiting = new Map();
        this.unanswered = 0;
    }

    find ({id, address}) {
        if (!this.asked.has(id)) {
            this.asked.set(id, this.ask(id, address).finally(() => this.asked.delete(id)));
        }
        return this.asked.get(id);
    }

    async askInTurn (id) {
        this.unanswered++;
        try {
            return await askScratch(id, seconds => this.allowance.pause({now: this.clock(), seconds}));
        } finally {
            this.unanswered--;
        }
    }

    async ask (id, address) {
        const waiting = this.waiting.get(address) || 0;
        if (waiting >= MAX_WAITING_PER_ADDRESS) return {refusal: 'busy'};
        const {refusal, wait} = this.allowance.take({now: this.clock(), address});
        if (refusal) return {refusal};
        this.waiting.set(address, waiting + 1);
        try {
            if (wait) await this.wait(wait);
            if (this.allowance.isPaused(this.clock())) return {refusal: 'scratch'};
            if (this.unanswered >= MAX_UNANSWERED) return {refusal: 'busy'};
            return await this.askInTurn(id);
        } catch (error) {
            return {refusal: 'scratch'};
        } finally {
            const left = this.waiting.get(address) - 1;
            if (left) this.waiting.set(address, left);
            else this.waiting.delete(address);
        }
    }
}

export const importProject = async (request, url, env, {desk, address}) => {
    const origin = request.headers.get('origin') || '';
    if (!allowsOrigin(origin, env.IMPORT_ORIGINS)) {
        return new Response('origin', {status: IMPORT_REFUSALS.origin, headers: {'cache-control': 'no-store'}});
    }
    const headers = {'access-control-allow-origin': origin, 'cache-control': 'no-store', 'vary': 'origin'};
    const refuse = reason => new Response(reason, {
        status: IMPORT_REFUSALS[reason], headers: {...headers, 'content-type': 'text/plain'}
    });
    if (env.SCRATCH_IMPORTS !== 'true') return refuse('off');
    const id = url.pathname.slice(IMPORT_PATH.length);
    if (!isScratchId(id)) return refuse('target');
    const answer = found => (found.refusal ? refuse(found.refusal) : Response.json(found, {headers}));
    const cacheKey = `${url.origin}${IMPORT_PATH}${id}`;
    try {
        const kept = await globalThis.caches.default.match(cacheKey);
        if (kept) return answer(await kept.json());
        if (!(await env.IMPORTS_PER_ADDRESS.limit({key: address})).success) return refuse('busy');
        const found = await desk.findImport({id, address});
        const seconds = secondsToKeep(found, Date.now());
        if (seconds > 0) {
            await globalThis.caches.default.put(cacheKey, Response.json(found, {
                headers: {'cache-control': `public, max-age=${seconds}`}
            }));
        }
        return answer(found);
    } catch (error) {
        return refuse('scratch');
    }
};
