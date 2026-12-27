import {
    EMBED_MARK,
    IMPORT_PATH,
    IMPORT_REFUSALS,
    isScratchId,
    readText,
    readUsername
} from '../../../src/modules/scratch-import/protocol';
import {dayOf} from './ledger.js';

const SCRATCH_API = 'https://api.scratch.mit.edu/projects/';
export const IMPORT_AGENT = 'MistWarpImport/1.0 (+https://mistwarp.org)';
const TIMEOUT_MS = 8000;
const MAX_BYTES = 256 * 1024;
const MAX_TITLE = 200;
const TOKEN = /^\d{10}_[\w-]{1,200}$/;
const MISSING_SECONDS = 60;
const LONGEST_KEPT_SECONDS = 270;
const TOKEN_MARGIN_SECONDS = 30;
const LONGEST_WAIT_MS = {import: 5000, embed: 2500};
const MAX_WAITING_PER_ADDRESS = 5;
const MAX_UNANSWERED = {import: 5, embed: 3};
const PAUSE_SECONDS = 600;
const LONGEST_PAUSE_SECONDS = 24 * 60 * 60;
const REFUSED_BY_SCRATCH = new Set([401, 403, 429]);

export class ImportAllowance {
    constructor (store, limits) {
        this.store = store;
        this.limits = limits;
        this.day = null;
        this.total = 0;
        this.embeds = 0;
        this.addresses = new Map();
        this.nextSlot = 0;
    }

    open (day) {
        if (this.day === day) return;
        this.day = day;
        this.total = this.store.read(day);
        this.embeds = this.store.readEmbeds(day);
        this.addresses.clear();
    }

    isPaused (now) {
        return this.store.pausedUntil() > now;
    }

    take ({now, address, kind = 'import'}) {
        this.open(dayOf(now));
        if (this.isPaused(now)) return {refusal: 'scratch'};
        const forEmbed = kind === 'embed';
        if (this.total >= this.limits.perDay) return {refusal: 'spent'};
        if (forEmbed && this.embeds >= this.limits.embedsPerDay) return {refusal: 'spent'};
        const holder = `${kind}:${address}`;
        const used = this.addresses.get(holder) || 0;
        const wait = Math.max(0, this.nextSlot - now);
        if (used >= this.limits.perAddress || wait > LONGEST_WAIT_MS[kind]) return {refusal: 'busy'};
        this.nextSlot = now + wait + Math.ceil(1000 / this.limits.perSecond);
        this.addresses.set(holder, used + 1);
        this.total++;
        this.store.write(this.day, this.total);
        if (forEmbed) this.store.writeEmbeds(this.day, ++this.embeds);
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
    return {
        title: readText(project.title, MAX_TITLE),
        token: project.project_token,
        author: readUsername(project.author?.username),
        instructions: readText(project.instructions),
        credits: readText(project.description)
    };
};

const keptUntil = (found, now) => {
    if (found.refusal) return found.refusal === 'missing' ? now + (MISSING_SECONDS * 1000) : 0;
    const expiry = Number(found.token.split('_')[0]) - TOKEN_MARGIN_SECONDS;
    return Math.min(now + (LONGEST_KEPT_SECONDS * 1000), expiry * 1000);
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
        this.answers = new Map();
        this.asked = new Map();
        this.waiting = new Map();
        this.unanswered = 0;
    }

    recall (id) {
        const answer = this.answers.get(id);
        return answer && answer.until > this.clock() ? answer : null;
    }

    forgetOld (now) {
        for (const [id, {until}] of this.answers) {
            if (until <= now) this.answers.delete(id);
        }
    }

    remember (id, found) {
        const now = this.clock();
        const answer = {...found, until: keptUntil(found, now)};
        if (answer.until > now) this.answers.set(id, answer);
        return answer;
    }

    find ({id, address, kind = 'import'}) {
        this.forgetOld(this.clock());
        const kept = this.recall(id);
        if (kept) return Promise.resolve(kept);
        const question = `${kind}:${id}`;
        if (!this.asked.has(question)) {
            this.asked.set(question, this.ask(id, address, kind).finally(() => this.asked.delete(question)));
        }
        return this.asked.get(question);
    }

    async askInTurn (id) {
        this.unanswered++;
        try {
            return this.remember(id, await askScratch(id, seconds => (
                this.allowance.pause({now: this.clock(), seconds})
            )));
        } finally {
            this.unanswered--;
        }
    }

    async ask (id, address, kind) {
        const holder = `${kind}:${address}`;
        const waiting = this.waiting.get(holder) || 0;
        if (waiting >= MAX_WAITING_PER_ADDRESS) return {refusal: 'busy'};
        const {refusal, wait} = this.allowance.take({now: this.clock(), address, kind});
        if (refusal) return {refusal};
        this.waiting.set(holder, waiting + 1);
        try {
            if (wait) await this.wait(wait);
            const kept = this.recall(id);
            if (kept) return kept;
            if (this.allowance.isPaused(this.clock())) return {refusal: 'scratch'};
            if (this.unanswered >= MAX_UNANSWERED[kind]) return {refusal: 'busy'};
            return await this.askInTurn(id);
        } catch (error) {
            return {refusal: 'scratch'};
        } finally {
            const left = this.waiting.get(holder) - 1;
            if (left) this.waiting.set(holder, left);
            else this.waiting.delete(holder);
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
    const kind = url.searchParams.get(EMBED_MARK[0]) === EMBED_MARK[1] ? 'embed' : 'import';
    const answer = ({refusal, title, token, author, instructions, credits}) => (
        refusal ? refuse(refusal) : Response.json({title, token, author, instructions, credits}, {headers})
    );
    const cacheKey = `${url.origin}${IMPORT_PATH}${id}`;
    try {
        const cached = await globalThis.caches.default.match(cacheKey);
        const kept = cached && await cached.json();
        if (kept && kept.until > Date.now()) return answer(kept);
        if (!(await env.IMPORTS_PER_ADDRESS.limit({key: `${kind}:${address}`})).success) return refuse('busy');
        const found = await desk.findImport({id, address, kind});
        const seconds = Math.floor((found.until - Date.now()) / 1000);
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
