import {DurableObject} from 'cloudflare:workers';
import {PASS_PATH, REFUSALS, REFUSAL_HEADER, RELAY_PATH, relayUrl} from '../../../src/modules/player-relay/protocol';
import {IMPORT_PATH} from '../../../src/modules/scratch-import/protocol';
import {Refused, forward, forwardPreflight} from './forward.js';
import {ImportAllowance, ImportDesk, importProject} from './imports.js';
import {Leases, Ledger, dayOf} from './ledger.js';
import {addressTag, importKey, importTag, issuePass, newSecret, readPass} from './pass.js';
import {forwardSocket} from './socket.js';

const MEGABYTE = 1024 * 1024;
const MAX_URL = 8192;
const PAGE_DESTINATIONS = new Set(['document', 'embed', 'fencedframe', 'frame', 'iframe', 'object',
    'serviceworker', 'sharedworker', 'worker']);
const OPEN = {'access-control-allow-origin': '*', 'cache-control': 'no-store'};

export class RelayLedger extends DurableObject {
    constructor (state, env) {
        super(state, env);
        this.sql = state.storage.sql;
        this.sql.exec('CREATE TABLE IF NOT EXISTS days (day INTEGER PRIMARY KEY, requests INTEGER NOT NULL)');
        this.sql.exec('CREATE TABLE IF NOT EXISTS secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
        this.sql.exec('INSERT OR IGNORE INTO secrets VALUES (?, ?)', 'signing', newSecret());
        this.ledger = new Ledger({
            read: day => this.requestsOn(day),
            write: (day, requests) => this.recordRequests(day, requests)
        }, {
            requests: Number(env.DAILY_REQUESTS),
            essentialRequests: Number(env.DAILY_EXTENSION_REQUESTS),
            perProject: Number(env.DAILY_PER_PROJECT),
            perPlay: Number(env.DAILY_PER_PLAY),
            playsPerAddress: Number(env.PLAYS_PER_ADDRESS),
            perAddress: Number(env.DAILY_PER_ADDRESS)
        });
        this.sql.exec('CREATE TABLE IF NOT EXISTS pauses (name TEXT PRIMARY KEY, until INTEGER NOT NULL)');
        this.sql.exec('CREATE TABLE IF NOT EXISTS embed_days (day INTEGER PRIMARY KEY, requests INTEGER NOT NULL)');
        this.imports = new ImportDesk(new ImportAllowance({
            read: day => this.requestsOn(day),
            write: (day, requests) => this.recordRequests(day, requests),
            readEmbeds: day => this.embedsOn(day),
            writeEmbeds: (day, requests) => this.recordEmbeds(day, requests),
            pausedUntil: () => this.sql.exec('SELECT until FROM pauses').toArray()[0]?.until || 0,
            pauseUntil: until => this.sql.exec('INSERT OR REPLACE INTO pauses VALUES (?, ?)', 'scratch', until)
        }, {
            perDay: Number(env.DAILY_IMPORTS) || 0,
            embedsPerDay: Number(env.DAILY_EMBED_IMPORTS) || 0,
            perAddress: Number(env.DAILY_IMPORTS_PER_ADDRESS) || 0,
            perSecond: Number(env.IMPORTS_PER_SECOND) || 0
        }));
    }

    requestsOn (day) {
        const [row] = this.sql.exec('SELECT requests FROM days WHERE day = ?', day).toArray();
        return row ? row.requests : 0;
    }

    recordRequests (day, requests) {
        this.sql.exec('INSERT OR REPLACE INTO days VALUES (?, ?)', day, requests);
    }

    embedsOn (day) {
        const [row] = this.sql.exec('SELECT requests FROM embed_days WHERE day = ?', day).toArray();
        return row ? row.requests : 0;
    }

    recordEmbeds (day, requests) {
        this.sql.exec('INSERT OR REPLACE INTO embed_days VALUES (?, ?)', day, requests);
    }

    secret () {
        return this.sql.exec('SELECT value FROM secrets WHERE name = ?', 'signing').one().value;
    }

    take (request) {
        return this.ledger.take({...request, now: Date.now()});
    }

    trouble (request) {
        return this.ledger.trouble({...request, now: Date.now()});
    }

    findImport (request) {
        return this.imports.find(request);
    }
}

const leases = new Leases();
let signingKey = null;

const ledgerOf = env => env.LEDGER.get(env.LEDGER.idFromName('ledger'));

const importLedgerOf = env => env.LEDGER.get(env.LEDGER.idFromName('scratch-imports'));

const rememberKey = key => {
    signingKey = key;
    return key;
};

const keyFor = async env => signingKey || rememberKey(await importKey(await ledgerOf(env).secret()));

const refuse = reason => new Response(reason, {
    status: REFUSALS[reason],
    headers: {
        ...OPEN,
        'access-control-expose-headers': REFUSAL_HEADER,
        'content-type': 'text/plain',
        [REFUSAL_HEADER]: reason
    }
});

const within = async (limiter, key) => (await limiter.limit({key})).success;

const askForPass = async (request, url, env, key, address) => {
    if (!env.ALLOWED_ORIGINS.split(',').includes(request.headers.get('origin'))) return refuse('pass');
    if (!await within(env.PASSES_PER_ADDRESS, address)) return refuse('busy');
    const project = url.searchParams.get('project') || 'none';
    const now = Date.now();
    const holder = await readPass(key, url.searchParams.get('pass') || '', now);
    const play = holder && holder.project === project ? holder.id : null;
    const issued = await issuePass(key, project, now, play);
    if (!issued) return refuse('pass');
    const trouble = url.searchParams.has('check') ? await ledgerOf(env).trouble({project, address, play}) : null;
    return Response.json({...issued, trouble}, {headers: OPEN});
};

const relay = async (request, url, env, key, address) => {
    const [, pass, scheme, target] = url.href.slice(url.origin.length + RELAY_PATH.length - 1)
        .match(/^\/([^/]+)\/(https|wss)\/(.+)$/) || [];
    const holder = pass && await readPass(key, pass, Date.now());
    if (!holder) return refuse('pass');
    const isSocket = (request.headers.get('upgrade') || '').toLowerCase() === 'websocket';
    if (isSocket !== (scheme === 'wss')) return refuse('target');
    const checks = await Promise.all([
        within(env.PER_PASS, holder.id),
        within(env.PER_ADDRESS, address),
        isSocket ? within(env.SOCKETS_PER_ADDRESS, address) : true
    ]);
    if (checks.includes(false)) return refuse('busy');

    const essential = request.method === 'GET' &&
        env.EXTENSION_HOSTS.split(',').includes(target.split('/')[0]) && /\.js(?:\?|$)/.test(target);
    const now = Date.now();
    const refusal = await leases.use(
        {kind: essential ? 'extension' : 'request', holder: `${holder.id}:${address}`, now},
        wanted => ledgerOf(env).take({project: holder.project, address, play: holder.id, wanted, essential})
    );
    if (refusal) return refuse(refusal);

    const options = {
        ownHost: url.hostname,
        relayed: next => relayUrl(url.origin, pass, next),
        maxDownload: Number(env.MAX_DOWNLOAD_MB) * MEGABYTE,
        maxUpload: Number(env.MAX_UPLOAD_MB) * MEGABYTE,
        maxSocketBytes: Number(env.MAX_SOCKET_MB) * MEGABYTE,
        maxSocketMinutes: Number(env.MAX_SOCKET_MINUTES),
        now
    };
    const destination = `https://${target}`;
    if (isSocket) return forwardSocket(request, destination, options);
    if (request.method === 'OPTIONS') return forwardPreflight(request, destination, options);
    return forward(request, destination, options);
};

export default {
    async fetch (request, env) {
        const url = new URL(request.url);
        if (env.ENABLED !== 'true') return refuse('off');
        if (request.url.length > MAX_URL) return refuse('target');
        if (PAGE_DESTINATIONS.has(request.headers.get('sec-fetch-dest'))) return refuse('target');
        try {
            const key = await keyFor(env);
            const caller = request.headers.get('cf-connecting-ip') || 'unknown';
            const address = await addressTag(key, caller, dayOf(Date.now()));
            if (url.pathname === PASS_PATH && request.method === 'GET') {
                return await askForPass(request, url, env, key, address);
            }
            if (url.pathname.startsWith(IMPORT_PATH) && request.method === 'GET') {
                const network = await importTag(key, caller, dayOf(Date.now()));
                return await importProject(request, url, env, {desk: importLedgerOf(env), address: network});
            }
            if (url.pathname.startsWith(RELAY_PATH)) return await relay(request, url, env, key, address);
            return new Response('Not found', {status: 404});
        } catch (error) {
            return refuse(error instanceof Refused ? error.reason : 'unreachable');
        }
    }
};
